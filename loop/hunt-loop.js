#!/usr/bin/env node
/**
 * Autonomous Hunting Loop — Level 2 "Keep Going" Engine
 *
 * The outer loop that drives continuous hunting. When one surface is exhausted,
 * it pivots to the next. State survives crashes and context compaction.
 *
 * Architecture:
 *   State (disk) → Surface Selection → Hunt → Validate → Record → Repeat
 *
 * Win conditions (any one ends the loop):
 *   1. Critical finding (RCE, ATO, Mass PII)
 *   2. All surfaces exhausted at depth
 *   3. Time budget exceeded
 *   4. Manual stop signal
 *
 * Commands:
 *   node loop/hunt-loop.js start <target>       — begin/resume autonomous hunt
 *   node loop/hunt-loop.js status               — show current state
 *   node loop/hunt-loop.js stop                 — signal stop after current surface
 *
 * State file: ~/.bugbounty/loop/state.json
 * Surface list: targets/<target>/SURFACE.md (or generated from notes/)
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const LOOP_DIR = join(BUGBOUNTY_DIR, 'loop');
const STATE_PATH = join(LOOP_DIR, 'state.json');
// Canonical targets tree — the same one the CLI, recon pipeline, and KB use
// (~/.bugbounty/targets). Overridable via BB_TARGETS_DIR. Previously pointed at
// ~/targets, which split the loop off from recon output and the sibling predictor.
const TARGETS_DIR = process.env.BB_TARGETS_DIR || join(BUGBOUNTY_DIR, 'targets');

// ─── State Machine ────────────────────────────────────────────────────────────

const PHASES = ['init', 'recon', 'surface-select', 'hunt', 'focused-weirdness', 'validate', 'record', 'complete'];

const DEFAULT_CONFIG = {
  // Time limits
  timeFloorPerSurface: 20,    // minutes minimum before moving on
  timeBudgetTotal: 480,       // minutes (8 hours) total budget
  maxDepth: 3,                // how many times to revisit a surface with new angles

  // Anti-convergence
  maxAttemptsPerAngle: 3,     // max tries on one approach before pivot
  requireNovelApproach: true, // must try a new approach each revisit
  forcePivotAfterFailures: 3, // pivot after N consecutive failures

  // Win conditions
  stopOnCritical: true,       // stop loop on Critical finding
  stopOnHigh: false,          // stop loop on High finding (continue otherwise)

  // Model routing — matches the master protocol: DeepSeek (volume/recon) →
  // Codex (primary hunting) → Claude (validation). The Conductor's runner reads
  // these fields to route each stage to the right harness.
  reconModel: 'deepseek',
  huntModel: 'codex',
  validateModel: 'claude',
};

async function loadState() {
  try {
    const raw = await readFile(STATE_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function saveState(state) {
  await mkdir(LOOP_DIR, { recursive: true });
  state._updated = new Date().toISOString();
  await writeFile(STATE_PATH, JSON.stringify(state, null, 2));
}

function createInitialState(target, config = {}) {
  return {
    target,
    phase: 'init',
    started: new Date().toISOString(),
    config: { ...DEFAULT_CONFIG, ...config },
    surfaces: [],           // { name, attempts, findings, exhausted, lastAttempt, approaches }
    currentSurface: null,
    currentApproach: null,
    findings: [],
    failures: [],
    consecutiveFailures: 0,
    totalTimeSpent: 0,      // minutes
    sessions: 0,
    stopped: false,
    complete: false,
  };
}

// ─── Surface Management ───────────────────────────────────────────────────────

/**
 * Load or generate surface list for a target.
 * Looks for targets/<target>/SURFACE.md or generates from notes/.
 */
async function loadSurfaces(target) {
  const targetDir = join(TARGETS_DIR, target);
  const surfacePath = join(targetDir, 'SURFACE.md');

  // Try to load existing surface list
  try {
    const raw = await readFile(surfacePath, 'utf-8');
    return parseSurfaceMarkdown(raw);
  } catch {
    // Generate from notes directory
    const notesDir = join(targetDir, 'notes');
    try {
      const { readdir } = await import('node:fs/promises');
      const files = await readdir(notesDir);
      if (files.length > 0) {
        return [{ name: 'recon-derived', source: 'notes/', exhausted: false, attempts: 0, approaches: [] }];
      }
    } catch {}
  }

  // Fallback: generic surface list
  return [
    { name: 'web-app', exhausted: false, attempts: 0, approaches: [] },
    { name: 'api-endpoints', exhausted: false, attempts: 0, approaches: [] },
    { name: 'authentication', exhausted: false, attempts: 0, approaches: [] },
    { name: 'authorization', exhausted: false, attempts: 0, approaches: [] },
    { name: 'cloud-infra', exhausted: false, attempts: 0, approaches: [] },
  ];
}

function parseSurfaceMarkdown(md) {
  const surfaces = [];
  const lines = md.split('\n');
  for (const line of lines) {
    // Parse bullet points: "- Surface name (priority: high/medium/low)"
    const match = line.match(/^[-*]\s+(.+?)(?:\s+\(priority:\s*(high|medium|low)\))?$/i);
    if (match) {
      surfaces.push({
        name: match[1].trim(),
        priority: (match[2] || 'medium').toLowerCase(),
        exhausted: false,
        attempts: 0,
        approaches: [],
      });
    }
  }
  return surfaces.length > 0 ? surfaces : [
    { name: 'default', exhausted: false, attempts: 0, approaches: [] }
  ];
}

// ─── KB Hint (critical-report corpus) ─────────────────────────────────────────

const KB_CLASS_PATH = join(homedir(), '.bugbounty', 'targets/_shared/knowledge/critical-reports/patterns.json');

/**
 * Match a surface name to the KB class that pays for it (992 critical reports).
 * Returns null when the KB is absent or no class matches — never blocks the loop.
 */
async function kbClassHint(surfaceName) {
  try {
    const kb = JSON.parse(await readFile(KB_CLASS_PATH, 'utf-8'));
    const s = surfaceName.toLowerCase();
    const map = [
      [/auth|login|sso|saml|oauth|reset|password|otp|mfa|session|token|identity/, 'Account Takeover'],
      [/graphql/, 'GraphQL'],
      [/api|endpoint|rest|rpc/, 'IDOR / Access Control'],
      [/injection|query|search|sql|nosql/, 'SQL Injection'],
      [/upload|file|attachment/, 'File Upload'],
      [/render|template|mail|email|report/, 'SSTI'],
      [/xss|markup|html/, 'XSS'],
      [/ssrf|fetch|proxy|callback|webhook|url/, 'SSRF'],
      [/idor|access|permission|role|tenant|isolation/, 'IDOR / Access Control'],
      [/deser|serial|rce|exec|command|build|ci|cd/, 'RCE'],
      [/xml|xxe/, 'XXE'],
      [/csrf/, 'CSRF'],
      [/logic|payment|price|order|checkout|refund/, 'Business Logic'],
      [/race|concurren|toctou/, 'Race Condition'],
    ];
    const match = map.find(([re]) => re.test(s));
    if (!match) return null;
    const cls = kb.classes[match[1]];
    if (!cls) return null;
    // Filter non-commercial noise teams (DoD, CTF, npm-ecosystem) — they skew "pays at"
    const NOISE = /deptofdefense|dod|ctf|npm-ecosystem|nibble/i;
    const teams = (cls.topTeams || [])
      .filter(([t]) => !NOISE.test(t))
      .slice(0, 3).map(([t, c]) => `${t}:${c}`).join(' ');
    return `KB: ${match[1]} — ${cls.count} criticals in corpus${teams ? ` (pays at ${teams})` : ''}`;
  } catch {
    return null; // KB not built yet — hint is optional
  }
}

// ─── Surface Selection (Anti-Convergence) ─────────────────────────────────────

/**
 * Pick the next surface to hunt. Anti-convergence rules:
 * 1. Prefer unvisited surfaces first
 * 2. Rotate through priorities within each tier
 * 3. Force novel approach on revisit
 * 4. Don't revisit exhausted surfaces (unless maxDepth not reached)
 */
function selectNextSurface(state) {
  const { surfaces, config } = state;

  // Filter: not exhausted (or depth remaining)
  const candidates = surfaces.filter(s => {
    if (!s.exhausted) return true;
    return s.attempts < config.maxDepth;
  });

  if (candidates.length === 0) return null;

  // Sort: unvisited first, then by priority, then by fewest attempts
  const priorityWeight = { high: 0, medium: 1, low: 2 };
  candidates.sort((a, b) => {
    // Unvisited surfaces first
    if (a.attempts === 0 && b.attempts > 0) return -1;
    if (b.attempts === 0 && a.attempts > 0) return 1;
    // Then by priority
    const pa = priorityWeight[a.priority] || 1;
    const pb = priorityWeight[b.priority] || 1;
    if (pa !== pb) return pa - pb;
    // Then fewest attempts (anti-convergence)
    return a.attempts - b.attempts;
  });

  return candidates[0];
}

/**
 * Generate a novel approach prompt for a surface.
 * Forces the hunter to try something different each time.
 */
function generateApproach(state, surface) {
  const previousApproaches = surface.approaches || [];
  const antiPatterns = state.failures
    .filter(f => f.surface === surface.name)
    .map(f => f.approach);

  const forcedAngles = [
    'parameter fuzzing (type confusion, null, array, object)',
    'HTTP method switching (GET→POST→PUT→PATCH→OPTIONS)',
    'content-type manipulation (JSON→XML→form-data→multipart)',
    'auth boundary testing (unauthenticated, low-privilege, cross-tenant)',
    'race condition / TOCTOU on state-changing operations',
    'IDOR via bulk operations and batch endpoints',
    'SSRF via webhook callbacks and URL parameters',
    'injection in non-standard parameters (headers, cookies, file names)',
    'API version downgrade (v3→v2→v1)',
    'misconfigured CORS with credential exposure',
  ];

  // Pick an angle not yet tried
  const novel = forcedAngles.find(a => !previousApproaches.includes(a) && !antiPatterns.includes(a));
  return novel || forcedAngles[previousApproaches.length % forcedAngles.length];
}

// ─── Win Condition Check ──────────────────────────────────────────────────────

function checkWinCondition(state) {
  const { config, findings, surfaces, totalTimeSpent } = state;

  // 1. Critical finding found
  if (config.stopOnCritical && findings.some(f => f.severity === 'CRITICAL')) {
    return { done: true, reason: 'Critical finding confirmed' };
  }

  // 2. All surfaces exhausted at max depth
  const allExhausted = surfaces.every(s => s.exhausted && s.attempts >= config.maxDepth);
  if (allExhausted && surfaces.length > 0) {
    return { done: true, reason: 'All surfaces exhausted at max depth' };
  }

  // 3. Time budget exceeded
  if (totalTimeSpent >= config.timeBudgetTotal) {
    return { done: true, reason: `Time budget (${config.timeBudgetTotal}min) exceeded` };
  }

  // 4. Manual stop
  if (state.stopped) {
    return { done: true, reason: 'Manual stop signal received' };
  }

  return { done: false, reason: null };
}

// ─── Loop Engine ──────────────────────────────────────────────────────────────

/**
 * Main loop tick. Call this repeatedly.
 * Each tick progresses the state machine by one step.
 *
 * This is designed to be called by an AI agent (Claude) at each step,
 * with the agent performing the actual hunting work between ticks.
 */
async function tick(state) {
  const now = Date.now();

  // ── Real time accounting ──────────────────────────────────────────────────
  // The loop is driven by an agent calling tick() between hunt steps. Accumulate
  // wall-clock time since the previous tick into the total budget and into the
  // surface currently being worked. Without this, totalTimeSpent stays 0 and the
  // time-budget / time-floor win conditions can never fire.
  if (state._lastTickAt) {
    const deltaMin = (now - new Date(state._lastTickAt).getTime()) / 60000;
    // Ignore gaps > 24h (session resumed a day later — not real hunt time).
    if (deltaMin > 0 && deltaMin < 24 * 60) {
      state.totalTimeSpent = Math.round(((state.totalTimeSpent || 0) + deltaMin) * 10) / 10;
      if (state.currentSurface) {
        const surf = state.surfaces.find(s => s.name === state.currentSurface);
        if (surf) surf.timeSpent = Math.round(((surf.timeSpent || 0) + deltaMin) * 10) / 10;
      }
    }
  }
  state._lastTickAt = new Date(now).toISOString();

  switch (state.phase) {
    case 'init': {
      console.log(`\n🎯 Starting autonomous hunt: ${state.target}`);
      console.log(`   Budget: ${state.config.timeBudgetTotal}min | Time floor: ${state.config.timeFloorPerSurface}min`);
      state.surfaces = await loadSurfaces(state.target);
      console.log(`   Surfaces loaded: ${state.surfaces.length}`);
      state.phase = 'surface-select';
      break;
    }

    case 'surface-select': {
      const surface = selectNextSurface(state);
      if (!surface) {
        state.phase = 'complete';
        break;
      }

      state.currentSurface = surface.name;
      state.currentApproach = generateApproach(state, surface);
      surface.approaches = surface.approaches || [];
      surface.approaches.push(state.currentApproach);
      surface.attempts++;
      surface.lastAttempt = new Date().toISOString();

      console.log(`\n🔍 Selected surface: ${surface.name}`);
      console.log(`   Approach: ${state.currentApproach}`);
      console.log(`   Attempt #${surface.attempts}`);
      const kbHint = await kbClassHint(surface.name);
      if (kbHint) console.log(`   📊 ${kbHint}`);

      state.phase = 'hunt';
      break;
    }

    case 'hunt': {
      // The actual hunting is done by the AI agent between ticks.
      // This phase is set by the agent when it completes a hunt step.
      // The agent should:
      //   1. Execute the approach on the current surface
      //   2. Call recordFinding() or recordFailure()
      //   3. Set state.phase = 'validate' if finding found, or 'focused-weirdness' if broad scan complete
      console.log(`⏳ Hunt in progress on "${state.currentSurface}"...`);
      break;
    }

    case 'focused-weirdness': {
      // After broad linear testing is complete, revisit every anomaly, edge case,
      // and "weird" behavior. This is where 83% of real findings originate (mdp_sec).
      //
      // The agent should:
      //   1. Re-examine every operation that returned unexpected results during broad hunt
      //   2. Follow strange behavior until the root cause is understood
      //   3. Escalate every anomalous behavior to its maximum safe impact
      //   4. Record: trigger, root cause, prerequisites, impact, and whether it's security or intended
      //   5. Spawn adversarial sub-checks for any uncertain finding
      //   6. Set phase = 'validate' when weirdness is confirmed as a finding
      //   7. Set phase = 'record' when all anomalies are documented
      //
      // Prompt for the agent:
      //   "Re-examine every anomalous or incomplete behavior from the broad phase.
      //    Follow anything that looks strange, inconsistent, or only partially explained.
      //    For each: reproduce from attacker position → determine exact root cause →
      //    escalate along every safe path → record outcome (confirmed/FP/needs-human).
      //    Prefer depth on the strangest behaviors over breadth."
      console.log(`🔍 Focused weirdness on "${state.currentSurface}" — revisiting anomalies...`);
      state.focusedWeirdnessActive = true;
      break;
    }

    case 'validate': {
      // Findings should be validated (P8→P9→P10) before moving on.
      // The agent sets this phase back to 'record' after validation.
      console.log(`🔬 Validating findings on "${state.currentSurface}"...`);
      break;
    }

    case 'record': {
      const surface = state.surfaces.find(s => s.name === state.currentSurface);

      // Mark surface exhausted if no finding after the per-surface time floor.
      // Use the surface's own accumulated time, not the global total.
      const timeOnSurface = surface?.timeSpent || 0;
      if (state.findings.filter(f => f.surface === state.currentSurface).length === 0
          && timeOnSurface >= state.config.timeFloorPerSurface) {
        if (surface) surface.exhausted = true;
        console.log(`✅ Surface "${state.currentSurface}" exhausted (${timeOnSurface}min spent)`);
      }

      // Check win condition
      const { done, reason } = checkWinCondition(state);
      if (done) {
        console.log(`\n🏁 Hunt complete: ${reason}`);
        state.phase = 'complete';
        state.complete = true;
        state.completedAt = new Date().toISOString();
        break;
      }

      // Auto-transition to Focused Weirdness after all surfaces have been broadly tested
      const allBroadlyTested = state.surfaces.length > 0 &&
        state.surfaces.every(s => s.attempts >= 1);
      if (allBroadlyTested && !state.focusedWeirdnessActive) {
        console.log('🔍 All surfaces broadly tested — entering Focused Weirdness phase...');
        state.phase = 'focused-weirdness';
        state.focusedWeirdnessActive = true;
        state.focusedWeirdnessStarted = new Date().toISOString();
        break;
      }

      // Reset for next surface
      state.currentSurface = null;
      state.currentApproach = null;
      state.phase = 'surface-select';
      state.sessions++;
      break;
    }

    case 'complete': {
      console.log(`\n📊 Hunt summary for ${state.target}:`);
      console.log(`   Findings: ${state.findings.length}`);
      console.log(`   Surfaces: ${state.surfaces.filter(s => s.exhausted).length}/${state.surfaces.length} exhausted`);
      console.log(`   Time: ${state.totalTimeSpent}min`);
      console.log(`   Sessions: ${state.sessions}`);
      break;
    }
  }

  await saveState(state);
  return state;
}

// ─── Action Helpers (called by the AI agent between ticks) ─────────────────────

async function recordFinding(finding) {
  const state = await loadState();
  if (!state) throw new Error('No active hunt loop. Start one with: node loop/hunt-loop.js start <target>');

  state.findings.push({
    ...finding,
    surface: state.currentSurface,
    approach: state.currentApproach,
    timestamp: new Date().toISOString(),
  });
  state.consecutiveFailures = 0;
  state.phase = 'validate';

  await saveState(state);
  return state;
}

async function recordFailure(reason) {
  const state = await loadState();
  if (!state) throw new Error('No active hunt loop.');

  state.failures.push({
    surface: state.currentSurface,
    approach: state.currentApproach,
    reason,
    timestamp: new Date().toISOString(),
  });
  state.consecutiveFailures++;

  // Force pivot after N consecutive failures
  if (state.consecutiveFailures >= state.config.forcePivotAfterFailures) {
    console.log(`⚠️  ${state.consecutiveFailures} consecutive failures — forcing pivot`);
    const surface = state.surfaces.find(s => s.name === state.currentSurface);
    if (surface) surface.exhausted = true;
    state.currentSurface = null;
    state.currentApproach = null;
    state.phase = 'surface-select';
  } else {
    state.phase = 'record';
  }

  await saveState(state);
  return state;
}

/**
 * Enter the Focused Weirdness phase — revisit anomalies after broad testing is complete.
 * This is where 83% of real findings originate (mdp_sec pattern).
 * Called when all surfaces have been covered at least once in broad testing.
 */
async function enterFocusedWeirdness() {
  const state = await loadState();
  if (!state) throw new Error('No active hunt loop.');

  state.phase = 'focused-weirdness';
  state.focusedWeirdnessActive = true;
  state.focusedWeirdnessStarted = new Date().toISOString();
  console.log('🔍 Entering Focused Weirdness phase — revisiting all anomalies from broad testing...');
  console.log('   Prompt: "Re-examine every anomalous behavior. Follow anything strange.');
  console.log('   Reproduce → find root cause → escalate → record outcome."');

  await saveState(state);
  return state;
}

// ─── CLI ──────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  switch (cmd) {
    case 'start': {
      const target = args[1];
      if (!target) {
        console.error('Usage: node loop/hunt-loop.js start <target>');
        console.error('Example: node loop/hunt-loop.js start google-cloud-vrp');
        process.exit(1);
      }
      const existing = await loadState();
      if (existing && !existing.complete) {
        console.log(`Resuming existing hunt on "${existing.target}" (phase: ${existing.phase})`);
        const next = await tick(existing);
        console.log(JSON.stringify(next, null, 2));
      } else {
        const state = createInitialState(target);
        const next = await tick(state);
        console.log(JSON.stringify(next, null, 2));
      }
      break;
    }

    case 'status': {
      const state = await loadState();
      if (!state) {
        console.log('No active hunt loop.');
        console.log('Start one with: node loop/hunt-loop.js start <target>');
      } else {
        console.log(`\n🔍 Hunt Status: ${state.target}`);
        console.log(`   Phase: ${state.phase}`);
        console.log(`   Current surface: ${state.currentSurface || 'none'}`);
        console.log(`   Approach: ${state.currentApproach || 'none'}`);
        if (state.currentSurface) {
          const kbHint = await kbClassHint(state.currentSurface);
          if (kbHint) console.log(`   📊 ${kbHint}`);
        }
        console.log(`   Findings: ${state.findings.length}`);
        console.log(`   Failures: ${state.failures.length} (${state.consecutiveFailures} consecutive)`);
        console.log(`   Surfaces exhausted: ${state.surfaces.filter(s => s.exhausted).length}/${state.surfaces.length}`);
        console.log(`   Started: ${state.started}`);
        if (state.complete) console.log(`   ✅ Complete: ${state.completedAt}`);
      }
      break;
    }

    case 'stop': {
      const state = await loadState();
      if (!state) {
        console.log('No active hunt loop.');
      } else {
        state.stopped = true;
        await saveState(state);
        console.log(`🛑 Stop signal sent. Hunt will complete after current surface.`);
        console.log(`   Current phase: ${state.phase}`);
      }
      break;
    }

    case 'next': {
      // Advance one tick — called by AI agent between hunt steps
      const state = await loadState();
      if (!state) {
        console.error('No active hunt loop.');
        process.exit(1);
      }
      const next = await tick(state);
      console.log(JSON.stringify({
        phase: next.phase,
        currentSurface: next.currentSurface,
        currentApproach: next.currentApproach,
        findings: next.findings.length,
        failures: next.failures.length,
        complete: next.complete,
      }));
      break;
    }

    default:
      console.log(`
Autonomous Hunting Loop — Level 2 "Keep Going" Engine

Commands:
  node loop/hunt-loop.js start <target>   Begin or resume autonomous hunt
  node loop/hunt-loop.js status           Show current state
  node loop/hunt-loop.js stop             Signal graceful stop
  node loop/hunt-loop.js next             Advance loop by one tick

State persisted to: ~/.bugbounty/loop/state.json
`);
      break;
  }
}

// Run the CLI only when invoked directly (node hunt-loop.js ...), NOT when the
// Conductor imports this module for its exported functions. Without this guard,
// `import` would trigger main() and print the help text as a side-effect.
const invokedDirectly = process.argv[1] &&
  fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  main().catch(err => {
    console.error('Fatal:', err.message);
    process.exit(1);
  });
}

export {
  tick, recordFinding, recordFailure, enterFocusedWeirdness,
  loadState, saveState, createInitialState,
  loadSurfaces, selectNextSurface, generateApproach, kbClassHint,
  checkWinCondition, DEFAULT_CONFIG,
};
