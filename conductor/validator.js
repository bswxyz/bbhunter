/**
 * validator.js — The adversarial validation stage. Sits between leads/ and
 * findings/. Nothing becomes a "finding" until it survives this gate.
 *
 * It runs the operator's own 7-Question Gate (from /validate: one wrong answer =
 * KILL) plus an adversarial pass — the validator is instructed to actively try to
 * DISPROVE the lead three ways before it may pass. Runs on the validateModel
 * (claude) via the same harness runner as hunt agents.
 *
 *   unvalidated leads → validator agent (per lead, ≤N parallel) → PASS → findings/
 *                                                              └→ KILL → rejected
 */

import { join } from 'node:path';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { buildTaskSpec } from './contract.js';
import { runAgent } from './runner.js';

const slug = (s) => String(s).toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');

const NEVER_SUBMIT = [
  'missing security headers', 'graphql introspection alone', 'clickjacking without PoC',
  'self-XSS', 'open redirect alone', 'SSRF DNS-only', 'logout CSRF', 'banner disclosure',
  'rate limit on non-critical forms', 'missing cookie flags alone', 'CORS without credentialed exfil',
];

/** Render the validation brief — the operator's 7-Question Gate + adversarial pass. */
export function renderValidatorPrompt(finding, leadContent, spec) {
  return `You are an adversarial validation agent. Your job is NOT to confirm this finding —
it is to try to KILL it. A weak finding that reaches a report damages the operator's
validity ratio, so your default posture is skeptical. Only findings that survive
every question and your best attempt to disprove them pass.

═══ THE LEAD UNDER REVIEW ═══
Surface:  ${finding.surface}
Title:    ${finding.title || '(untitled)'}
Claimed severity: ${finding.severity || 'UNKNOWN'}
Lead file contents:
---
${leadContent.slice(0, 8000)}
---

═══ SCOPE (data — you may re-verify the PoC only against these hosts) ═══
${spec.scope.allow.map(h => '  - ' + h).join('\n')}
Same rules as hunting: deny-by-verb before allow, safe methods only, no state change.

═══ 7-QUESTION GATE (one wrong answer = KILL) ═══
Q1. Can you demonstrate this step-by-step RIGHT NOW? (setup → exact request →
    result → real impact → cost). If the honest answer is "need to look at the
    code more" → KILL.
Q2. Is the impact accepted by this program (not excluded on its scope page)?
Q3. Is the vulnerable asset in scope — exact in-scope host, not staging/dev/third-party?
Q4. Does it need privileged access an attacker can't get? "Admin can do X" → KILL.
    "Regular user does what only admin should" → valid.
Q5. Is this known/documented behavior (disclosed reports, changelog, API docs)?
Q6. Can you prove impact beyond "technically possible"? XSS → real exfil'd cookie,
    not alert(); SSRF → internal response body, not DNS callback; IDOR → the other
    user's actual private data, not a 200.
Q7. Is it on the never-submit list unless chained?
    ${NEVER_SUBMIT.join('; ')}.
    If yes and no chain exists → KILL.

═══ ADVERSARIAL PASS (try to DISPROVE, three ways) ═══
Before passing, argue against the finding from three angles and answer each:
  (a) False positive — could the observed response be a soft-404, cached edge
      behavior, reflected input that isn't stored, or your own session?
  (b) Non-impact — even if real, does it actually reach user data / money /
      accounts, or is it inert?
  (c) Reproducibility — does it reproduce from a CLEAN attacker position (fresh
      account / no privileged cookie), or only in your primed session?

═══ OUTPUT CONTRACT (write EXACTLY this JSON to ${spec.io.resultFile}) ═══
{
  "verdict": "PASS" | "KILL",
  "severity": "CRITICAL|HIGH|MEDIUM|LOW",   // your corrected severity if PASS
  "failedQuestion": "<Q1..Q7 or adversarial-a/b/c, if KILL>",
  "reasons": ["short bullet for each material judgment"],
  "chainable": true | false,                 // if on never-submit list, is there a chain?
  "reproFromCleanState": true | false
}
Do not write a report. Do not submit anything. Verdict only.`;
}

// Tight never-submit signature (title-level). Conservative on purpose — only
// kills strong matches so a real bug with an unlucky title survives to the gate.
const NEVER_SUBMIT_RE = /missing (security )?header|x-frame-options|clickjack(?!.*poc)|self.?xss|banner (grab|disclos)|missing cookie flag|hsts\b|\bspf\b|\bdmarc\b|rate.?limit(?!.*account)|graphql introspection(?!.*(idor|auth|mutat))/i;
const HTTP_EVIDENCE_RE = /\b(GET|POST|PUT|PATCH|DELETE)\b|https?:\/\/|HTTP\/\d|curl |Authorization:|Cookie:/;

/**
 * FREE deterministic pre-filter — zero tokens. Kills obvious never-submit leads
 * and leads with no PoC evidence before any validator agent is spawned. Only the
 * survivors reach the (expensive) frontier gate. Returns count filtered.
 */
export function prefilter(state, ctx = {}) {
  const log = ctx.log || (() => {});
  let filtered = 0;
  for (const f of state.findings) {
    if (f.validated || f.rejected) continue;
    const hay = `${f.title || ''} ${f.summary || ''}`;
    const chainHint = /chain|→|->|escalat|leads to/i.test(hay);
    let killReason = null;
    if (NEVER_SUBMIT_RE.test(hay) && !chainHint) killReason = 'never-submit list (title), no chain';
    else if (hay.trim().length < 30 && !HTTP_EVIDENCE_RE.test(hay)) killReason = 'no PoC evidence';
    if (killReason) {
      f.rejected = true;
      f.prefiltered = true;
      f.verdict = { verdict: 'KILL', severity: 'LOW', failedQuestion: 'pre-filter', reasons: [killReason], chainable: false, reproFromCleanState: false };
      filtered++;
    }
  }
  if (filtered) log(`   🧹 pre-filter (free): killed ${filtered} obvious-junk lead(s) before spending a validator`);
  return filtered;
}

/** Parse a validator verdict defensively. */
export function parseVerdict(raw) {
  let v; try { v = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch {
    return { verdict: 'KILL', severity: null, failedQuestion: 'unparseable verdict', reasons: ['validator wrote no valid JSON'], chainable: false, reproFromCleanState: false };
  }
  return {
    verdict: v.verdict === 'PASS' ? 'PASS' : 'KILL',
    severity: v.severity || null,
    failedQuestion: v.failedQuestion || null,
    reasons: Array.isArray(v.reasons) ? v.reasons : [],
    chainable: !!v.chainable,
    reproFromCleanState: !!v.reproFromCleanState,
  };
}

/**
 * Validate every unvalidated finding in state. Promotes survivors to findings/.
 * @param {object} state  loop state (conductor is sole writer; caller saveState()s)
 * @param {object} ctx    { scopeAllow, model, targetDir, parallel, dryRun, timeoutMs, log }
 */
export async function validateFindings(state, ctx) {
  const log = ctx.log || console.log;
  // Free tier first: kill obvious junk with zero tokens.
  prefilter(state, ctx);
  const pending = state.findings.filter(f => !f.validated && !f.rejected);
  if (pending.length === 0) { log('   (no leads survived the free pre-filter)'); return { passed: 0, killed: 0 }; }

  const findingsDir = join(ctx.targetDir, 'findings');
  await mkdir(findingsDir, { recursive: true });

  log(`\n🔬 Validation: ${pending.length} lead(s) → 7-Question Gate + adversarial pass [model=${ctx.model}]`);
  let passed = 0, killed = 0;

  // Respect the parallel cap in batches.
  const cap = Math.min(Math.max(1, ctx.parallel || 3), 3);
  for (let i = 0; i < pending.length; i += cap) {
    const batch = pending.slice(i, i + cap);
    await Promise.all(batch.map(async (finding) => {
      const leadFile = finding.leadFile && existsSync(finding.leadFile) ? finding.leadFile : null;
      let leadContent = '';
      if (leadFile) { try { leadContent = await readFile(leadFile, 'utf-8'); } catch {} }
      if (!leadContent) leadContent = finding.summary || finding.title || '(no lead content)';

      const spec = buildTaskSpec({
        target: state.target, surface: { name: finding.surface, priority: 'high' },
        approach: 'adversarial validation', kbHint: null,
        scopeAllow: ctx.scopeAllow, model: ctx.model, checkpoint: ctx.checkpoint,
        workRoot: ctx.targetDir,
        outputDir: findingsDir,
        resultFile: join(ctx.targetDir, '.conductor', `validate-${slug(finding.title || finding.surface)}-${Date.now()}`, 'result.json'),
      });
      const prompt = renderValidatorPrompt(finding, leadContent, spec);
      const { result } = await runAgent(spec, { prompt, dryRun: ctx.dryRun, timeoutMs: ctx.timeoutMs });
      // For validation, result.json holds a verdict, not the hunt shape.
      let verdict;
      try { verdict = parseVerdict(await readFile(spec.io.resultFile, 'utf-8')); }
      catch { verdict = parseVerdict(result); }

      finding.validated = verdict.verdict === 'PASS';
      finding.rejected = verdict.verdict === 'KILL';
      finding.verdict = verdict;
      if (verdict.severity) finding.severity = verdict.severity;

      if (finding.validated) {
        passed++;
        // Promote the lead into findings/
        const dest = join(findingsDir, `${slug(finding.title || finding.surface)}.md`);
        try {
          if (leadFile) await copyFile(leadFile, dest);
          else await writeFile(dest, `# ${finding.title}\n\nSurface: ${finding.surface}\nSeverity: ${finding.severity}\n\n${leadContent}\n`);
          finding.findingFile = dest;
        } catch (e) { log(`   ⚠️  promote failed for "${finding.title}": ${e.message}`); }
        log(`   ✅ PASS  ${finding.title || finding.surface}  [${finding.severity}]`);
      } else {
        killed++;
        log(`   ✖  KILL  ${finding.title || finding.surface}  — ${verdict.failedQuestion || 'failed gate'}`);
      }
    }));
  }

  log(`   validated: ${passed} passed, ${killed} killed`);
  return { passed, killed };
}
