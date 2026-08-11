/**
 * conductor.js — The autonomous driver. Closes the loop the hunt phase left open.
 *
 * It reuses the loop's own primitives (surface selection, anti-convergence angle
 * generation, win conditions) but dispatches surfaces to a WAVE of up to N agents
 * in parallel instead of one at a time. The conductor is the single writer of
 * state.json — it mutates its in-memory state and saveState()s, rather than calling
 * the loop's disk-reloading recordFinding()/recordFailure() (those stay for the CLI).
 *
 *   loadState/createInitialState → [ pickWave → runWave (≤N parallel) → record →
 *   accrue time → checkWinCondition ] repeat → focused-weirdness → hand to report
 */

import { join } from 'node:path';
import { homedir } from 'node:os';
import {
  createInitialState, loadState, saveState, loadSurfaces,
  generateApproach, DEFAULT_CONFIG,
} from '../loop/hunt-loop.js';
import { buildTaskSpec } from './contract.js';
import { enrichSurface, renderKBBlock } from './kb.js';
import { runAgent } from './runner.js';
import { validateFindings } from './validator.js';
import { draftReports } from './report.js';
import { logProgress, renderFinalProgress } from './progress.js';

const BB_DIR = process.env.BB_DIR || join(homedir(), '.bugbounty');
const TARGETS_DIR = process.env.BB_TARGETS_DIR || join(BB_DIR, 'targets');

const PRIORITY_WEIGHT = { high: 0, medium: 1, low: 2 };
const slug = (s) => s.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');

// ── Goal + chain intelligence ────────────────────────────────────────────────
// The goal: a validated High or Critical finding — a real payable bug.
function goalMet(state) {
  return (state.findings || []).some(f => f.validated && /CRIT|HIGH/i.test(f.severity || ''));
}

// A→B chain table (condensed from /chain). Given a validated finding, what to
// try next to escalate it toward the goal.
const CHAIN_TABLE = [
  [/idor|access|authoriz|object/i, 'You confirmed an access-control/IDOR issue. Chain UP: replay the same id on PUT/DELETE and on every sibling endpoint in this controller; then check whether it exposes another user\'s session/token (→ account takeover).'],
  [/auth|login|bypass|takeover|\bato\b|password|otp|mfa|session/i, 'You confirmed an auth weakness. Chain UP: test every sibling endpoint in the same controller and the previous API version (/v1) for the un-fixed variant; attempt full account takeover.'],
  [/xss|script|markup|\bhtml\b|\bdom\b/i, 'You confirmed XSS. Chain UP: does an ADMIN view this stored value (privilege escalation)? Is it rendered in email/PDF/export? Escalate to session theft with a real exfil payload — not alert().'],
  [/ssrf|request|proxy|webhook|\burl\b|fetch|callback/i, 'You confirmed SSRF. Chain UP: reach cloud metadata (169.254.169.254) and internal services; prove a response-body read, not just a DNS callback.'],
  [/redirect/i, 'You confirmed an open redirect. Chain UP: OAuth code/token theft via redirect_uri — it is only valuable as this chain.'],
  [/upload|file|attachment/i, 'You confirmed a file-upload primitive. Chain UP: SVG/HTML (stored XSS) and polyglot/double-extension tricks toward RCE; check where the file is served and with what content-type.'],
  [/sql|nosql|inject|query/i, 'You confirmed injection. Chain UP: every other parameter on this endpoint and the same parameter on sibling endpoints; move toward data extraction.'],
  [/ssti|template/i, 'You confirmed template injection. Chain UP: escalate sandbox → code execution / file read; prove impact beyond {{7*7}}.'],
];
function chainApproachFor(finding) {
  const hay = `${finding.title || ''} ${finding.surface || ''}`;
  const m = CHAIN_TABLE.find(([re]) => re.test(hay));
  return m ? m[1] : null;
}

// ── Wave selection (parallel analogue of selectNextSurface) ──────────────────
function pickWave(state, n) {
  const { config } = state;
  // Broad coverage terminates once a surface is exhausted or has hit maxDepth —
  // findings on it are then pursued via chains, anomalies via focused-weirdness.
  const candidates = state.surfaces.filter(s => !s.exhausted && (s.attempts || 0) < config.maxDepth);
  candidates.sort((a, b) => {
    if (a.attempts === 0 && b.attempts > 0) return -1;
    if (b.attempts === 0 && a.attempts > 0) return 1;
    const pa = PRIORITY_WEIGHT[a.priority] ?? 1, pb = PRIORITY_WEIGHT[b.priority] ?? 1;
    if (pa !== pb) return pa - pb;
    return a.attempts - b.attempts;
  });
  const wave = candidates.slice(0, n);
  for (const s of wave) {
    s.approaches = s.approaches || [];
    const approach = generateApproach(state, s);
    s.approaches.push(approach);
    s._pendingApproach = approach;
    s.attempts++;
    s.lastAttempt = new Date().toISOString();
  }
  return wave;
}

// ── Fold one agent result into state (conductor is the sole writer) ──────────
function recordResult(state, surface, result) {
  surface.anomalies = surface.anomalies || [];
  for (const a of result.anomalies || []) surface.anomalies.push({ note: a, at: new Date().toISOString() });

  if (result.status === 'finding' && result.findings.length) {
    // Dedup by (surface + title): identical leads across waves would otherwise
    // each spawn a frontier validator — the single biggest token waste observed.
    const sig = (surf, title) => `${surf}::${String(title || '').toLowerCase().trim()}`;
    const seen = new Set(state.findings.map(f => sig(f.surface, f.title)));
    for (const f of result.findings) {
      const s = sig(surface.name, f.title);
      if (seen.has(s)) continue;   // duplicate lead — skip, don't re-validate
      seen.add(s);
      state.findings.push({
        ...f, surface: surface.name, approach: surface._pendingApproach,
        validated: false, timestamp: new Date().toISOString(),
      });
    }
    state.consecutiveFailures = 0;
  } else {
    state.failures.push({
      surface: surface.name, approach: surface._pendingApproach,
      reason: result.failureReason || result.status, timestamp: new Date().toISOString(),
    });
    state.consecutiveFailures++;
  }
  delete surface._pendingApproach;
}

// ── Mark surfaces exhausted after a wave (time floor OR depth) ────────────────
function markExhaustion(state, wave) {
  for (const s of wave) {
    const hasFinding = state.findings.some(f => f.surface === s.name);
    const overFloor = (s.timeSpent || 0) >= state.config.timeFloorPerSurface;
    const overDepth = s.attempts >= state.config.maxDepth;
    if (!hasFinding && (overFloor || overDepth)) s.exhausted = true;
  }
}

// ── Run one wave: build specs, dispatch in parallel, record ───────────────────
async function runWave(state, wave, ctx) {
  const t0 = Date.now();
  const specs = wave.map(s => buildTaskSpec({
    target: state.target,
    surface: s,
    approach: s._pendingApproach,
    kbHint: ctx.kbHints[s.name] || null,
    scopeAllow: ctx.scopeAllow,
    model: ctx.model,
    checkpoint: ctx.checkpoint,
    workRoot: ctx.targetDir,
    outputDir: join(ctx.targetDir, 'leads'),
    resultFile: join(ctx.targetDir, '.conductor', `${slug(s.name)}-a${s.attempts}`, 'result.json'),
    reconDir: ctx.reconDir,
    limits: ctx.limits,
  }));

  ctx.log(`\n🌊 Wave: ${wave.length} agent(s) [model=${ctx.model}]`);
  for (const s of wave) ctx.log(`   • ${s.name}  →  ${s._pendingApproach}`);

  const settled = await Promise.all(
    specs.map(sp => runAgent(sp, { dryRun: ctx.dryRun, timeoutMs: ctx.timeoutMs }))
  );

  // accrue real wall-clock time to total + each surface in the wave
  const elapsedMin = Math.max(0, (Date.now() - t0) / 60000);
  state.totalTimeSpent = Math.round(((state.totalTimeSpent || 0) + elapsedMin) * 10) / 10;

  settled.forEach((r, i) => {
    const s = wave[i];
    s.timeSpent = Math.round(((s.timeSpent || 0) + elapsedMin) * 10) / 10;
    recordResult(state, s, r.result);
    const n = r.result.findings.length;
    ctx.log(`   ↳ ${s.name}: ${r.result.status}${n ? ` (${n} lead${n>1?'s':''})` : ''}${r.error ? ` [${r.error}]` : ''}`);
  });

  markExhaustion(state, wave);
  state.sessions++;
  await saveState(state);
  return settled;
}

// ── Focused-Weirdness wave: re-hunt recorded anomalies on covered surfaces ────
function pickFWWave(state, n) {
  const cands = state.surfaces.filter(s => (s.anomalies && s.anomalies.length) && !s.fwDone);
  const wave = cands.slice(0, n);
  for (const s of wave) {
    const list = s.anomalies.map((a, i) => `${i + 1}) ${a.note}`).join('  ');
    s._pendingApproach = `FOCUSED WEIRDNESS — do NOT broaden. Reproduce, root-cause, and escalate ONLY these observed anomalies from the broad pass: ${list}. Follow each until you understand it or prove it inert.`;
    s.fwDone = true;
    s.attempts++;
    s.lastAttempt = new Date().toISOString();
  }
  return wave;
}

// ── Chain-pursuit wave: escalate each validated (sub-goal) finding ────────────
function pickChainWave(state, n) {
  const wave = [], used = new Set();
  for (const f of state.findings) {
    if (!f.validated || f.chainsPursued) continue;
    const appr = chainApproachFor(f);
    if (!appr) { f.chainsPursued = true; continue; }
    const surf = state.surfaces.find(s => s.name === f.surface);
    if (!surf || used.has(surf.name)) { f.chainsPursued = true; continue; }
    surf._pendingApproach = appr;
    surf.attempts++;
    surf.lastAttempt = new Date().toISOString();
    f.chainsPursued = true;
    used.add(surf.name);
    wave.push(surf);
    if (wave.length >= n) break;
  }
  return wave;
}

// ── Next work: broad coverage → chain pursuit → focused-weirdness → done ──────
function nextWork(state, ctx) {
  const broad = pickWave(state, ctx.parallel);
  if (broad.length) return { kind: 'broad', wave: broad };
  const chain = pickChainWave(state, ctx.parallel);
  if (chain.length) return { kind: 'chain', wave: chain };
  const fw = pickFWWave(state, ctx.parallel);
  if (fw.length) return { kind: 'fw', wave: fw };
  return null;
}

/**
 * conduct — the autonomous driver.
 * @param {string} target  program handle / domain
 * @param {object} opts    { scopeAllow[], parallel, checkpoint, model, reconDir,
 *                           dryRun, timeoutMs, maxWaves, resume, log }
 */
export async function conduct(target, opts = {}) {
  const log = opts.log || ((...a) => console.log(...a));
  const targetDir = join(TARGETS_DIR, target);

  // Load or start state
  let state = opts.resume ? await loadState() : null;
  if (!state || state.target !== target || state.complete) {
    state = createInitialState(target);
    state.surfaces = await loadSurfaces(target);
    state.surfaces.forEach(s => { s.timeSpent = s.timeSpent || 0; });
  }

  const config = state.config = { ...DEFAULT_CONFIG, ...state.config };
  const ctx = {
    scopeAllow: opts.scopeAllow && opts.scopeAllow.length ? opts.scopeAllow : [target],
    model: opts.model || config.huntModel,
    checkpoint: opts.checkpoint || 'paranoid',
    parallel: Math.min(Math.max(1, opts.parallel || 3), 3), // hard cap 3 (CLAUDE.md)
    targetDir, reconDir: opts.reconDir || null,
    dryRun: !!opts.dryRun, timeoutMs: opts.timeoutMs,
    limits: opts.limits, kbHints: {}, log,
  };

  // Precompute corpus-crafted KB briefs per surface (cheap, one-time).
  for (const s of state.surfaces) {
    const enrich = await enrichSurface(s.name);
    ctx.kbHints[s.name] = enrich ? renderKBBlock(enrich) : null;
  }

  log(`\n🎯 Conductor engaged: ${target}`);
  log(`   surfaces=${state.surfaces.length}  parallel=${ctx.parallel}  model=${ctx.model}  scope=[${ctx.scopeAllow.join(', ')}]`);
  if (ctx.dryRun) log(`   ⚠️  DRY RUN — no real agents spawned`);

  state.phase = 'hunt';
  await saveState(state);

  const maxWaves = opts.maxWaves || 40;          // hard safety valve
  const vModel = opts.validateModel || config.validateModel || 'claude';
  let waves = 0, win = { done: false, reason: null };

  // Goal-driven loop: hunt until a validated High+ (goal) OR budget spent OR wave
  // cap OR every avenue (broad → chain → focused-weirdness) is exhausted. Leads
  // are validated each wave so the goal can stop the run the moment it's reached.
  while (waves < maxWaves) {
    if ((state.totalTimeSpent || 0) >= config.timeBudgetTotal) {
      win = { done: true, reason: `time budget (${config.timeBudgetTotal}min) spent` };
      break;
    }
    const work = nextWork(state, ctx);
    if (!work) {
      win = { done: true, reason: goalMet(state) ? 'goal met' : 'all avenues exhausted (broad + chain + focused-weirdness), goal not reached' };
      break;
    }
    if (work.kind !== 'broad') log(`   ↪ ${work.kind === 'fw' ? 'Focused-Weirdness' : 'Chain-pursuit'} wave (broad coverage complete, goal not yet met)`);
    await runWave(state, work.wave, ctx);
    waves++;

    // Validate any new leads immediately so the goal can trigger an early stop.
    if (state.findings.some(f => !f.validated && !f.rejected)) {
      await validateFindings(state, { ...ctx, model: vModel });
      await saveState(state);
    }
    logProgress(state, log);

    if (goalMet(state)) { win = { done: true, reason: '🎯 goal met: validated High/Critical finding' }; break; }
  }

  // ── Catch-up validation: last wave may have added leads before a budget break ─
  state.phase = 'validate';
  await saveState(state);
  if (state.findings.some(f => !f.validated && !f.rejected)) {
    await validateFindings(state, { ...ctx, model: vModel });
    await saveState(state);
  }

  // ── Report stage: draft (never submit) one report per validated finding ─────
  state.phase = 'report';
  await saveState(state);
  const reportSummary = await draftReports(state, ctx);

  state.phase = 'complete';
  state.complete = true;
  state.completedAt = new Date().toISOString();
  state.winReason = win.reason || `wave cap (${maxWaves}) reached`;
  await saveState(state);

  const validated = state.findings.filter(f => f.validated).length;
  log(`\n🏁 Conductor done: ${state.winReason}`);
  log(`   waves=${waves}  leads=${state.findings.length}  validated=${validated}  time=${state.totalTimeSpent}min`);
  log(renderFinalProgress(state));

  return {
    target, winReason: state.winReason, waves,
    leads: state.findings.length, validated, reportsDrafted: reportSummary.drafted,
    surfaces: state.surfaces.map(s => ({ name: s.name, attempts: s.attempts, exhausted: !!s.exhausted, timeSpent: s.timeSpent, anomalies: (s.anomalies||[]).length })),
    findings: state.findings,
  };
}
