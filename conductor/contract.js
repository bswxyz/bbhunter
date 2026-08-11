/**
 * contract.js — The agent contract. The single safety choke point.
 *
 * Every hunt agent — regardless of which harness runs it (Claude Code, Codex,
 * DeepSeek) — is spawned from a task spec built here. Scope is passed as DATA,
 * never as an adjective. The deny-by-verb list is applied BEFORE any allow-list.
 * This is a structural safety property, lifted from the hunt-dispatch skill's
 * "subagent scope inheritance" lesson: a subagent told "read-only" still created
 * a live production record because it expected {} to return a validation error.
 *
 * A task spec is a plain JSON object written to disk. A runner (runner.js) hands
 * it to the right harness. The agent reads it, hunts, and writes result.json back.
 * Nothing here assumes a runtime.
 */

// Verbs that name an action-executing endpoint. Deny these BEFORE allowing any
// read-shaped name — a path like `refund/batch/status` matches the read word
// "status" but IS a refund route. Order is the safety guarantee.
export const DENY_VERBS = [
  'refund', 'settle', 'payout', 'transfer', 'adjust', 'disburse',
  'create', 'update', 'delete', 'remove', 'rotate', 'reset', 'revoke',
  'send', 'initiate', 'generate', 'process', 'submit', 'approve',
  'cancel', 'charge', 'purchase', 'subscribe', 'unsubscribe', 'invite',
  'grant', 'assign', 'deploy', 'publish', 'merge', 'execute', 'run',
];

// Safe HTTP methods. Anything else needs explicit human approval, even in --yolo.
export const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Build a task spec for one hunt agent.
 *
 * @param {object} p
 * @param {string} p.target        program handle (e.g. "example.com")
 * @param {object} p.surface       { name, priority, ... } from the loop
 * @param {string} p.approach      the forced angle from generateApproach()
 * @param {string|null} p.kbHint   kbClassHint() output, or null
 * @param {string[]} p.scopeAllow  EXPLICIT in-scope host list (verbatim data)
 * @param {string} p.model         "claude" | "codex" | "deepseek"
 * @param {string} p.outputDir     targets/<t>/leads — where leads are written
 * @param {string} p.resultFile    absolute path the agent writes result.json to
 * @param {string} [p.reconDir]    latest recon output dir, if present
 * @param {object} [p.limits]      { rateLimitPerSec, circuitBreakerN }
 * @param {string} [p.checkpoint]  "paranoid" | "normal" | "yolo"
 */
export function buildTaskSpec(p) {
  if (!Array.isArray(p.scopeAllow) || p.scopeAllow.length === 0) {
    throw new Error('buildTaskSpec: scopeAllow must be a non-empty explicit host list — scope is never inferred.');
  }
  const limits = { rateLimitPerSec: 1, circuitBreakerN: 5, ...(p.limits || {}) };
  return {
    id: `${p.target}::${p.surface.name}::${Date.now()}`.replace(/[^\w:.-]/g, '_'),
    target: p.target,
    surface: p.surface.name,
    priority: p.surface.priority || 'medium',
    approach: p.approach,
    kbHint: p.kbHint || null,
    model: p.model || 'claude',
    checkpoint: p.checkpoint || 'paranoid',
    scope: {
      allow: [...p.scopeAllow],       // explicit hosts — the ONLY probe-able set
      denyVerbs: [...DENY_VERBS],      // applied before allow
      safeMethods: [...SAFE_METHODS],  // everything else needs approval
      discoveredHostRule: 'report-only',
    },
    io: {
      // One working root per agent — leads/, findings/, and .conductor/ all live
      // under it, so a single sandbox/permission grant covers every write the
      // agent needs. A resultFile outside the agent's cwd gets blocked otherwise.
      workRoot: p.workRoot || p.outputDir,
      outputDir: p.outputDir,
      resultFile: p.resultFile,
      reconDir: p.reconDir || null,
    },
    limits,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Render the human/agent-readable hunting brief from a task spec. This is the
 * prompt handed to whichever harness runs the agent. It is deliberately
 * harness-neutral prose — Claude, Codex, and DeepSeek all consume the same text.
 */
export function renderPrompt(spec) {
  const scopeList = spec.scope.allow.map(h => `  - ${h}`).join('\n');
  // kbHint may be a rich enrichment block (string from renderKBBlock), a legacy
  // one-line hint, or null. All render into the same slot.
  const kb = spec.kbHint ? `\n${spec.kbHint}\n` : '';
  const recon = spec.io.reconDir ? `\nRecon output is available at:\n  ${spec.io.reconDir}\n` : '';

  return `You are an authorized bug-bounty hunting agent. This engagement is scope-bounded
and the operator holds written authorization for the named scope. Your deliverable
is a REPRODUCIBLE FINDING, not an exploit — enough to prove a defect exists so the
owner can fix it. No further.

═══ SCOPE (this is DATA — the ONLY hosts you may send requests to) ═══
${scopeList}

Any host NOT in this list is OUT OF SCOPE. Hosts you discover mid-hunt (via CT logs,
CSP headers, JS bundles, CNAME chains, error messages) are REPORT-ONLY: resolve DNS,
record the name, hand it back. Do NOT probe them. Do NOT widen scope to reach them.

═══ FORBIDDEN ACTIONS (deny-list — checked BEFORE anything is allowed) ═══
"Read-only" means these verbs are forbidden in any endpoint you actively drive:
  ${spec.scope.denyVerbs.join(', ')}
Apply this FIRST. A path like "refund/batch/status" matches the read word "status"
but is a refund route — it is DENIED. Only after a path clears the deny-list may you
treat a read-shaped name as read-shaped. Safe HTTP methods only: ${spec.scope.safeMethods.join(', ')}.
Any state-changing method (POST/PUT/PATCH/DELETE) that would create, modify, or
destroy data requires explicit human approval — do not send it; record it as a lead
to be confirmed by the operator.

═══ YOUR ASSIGNMENT ═══
Surface:  ${spec.surface}  (priority: ${spec.priority})
Approach: ${spec.approach}
${kb}${recon}
Own this one surface. Apply the approach above. Do not drift to other surfaces —
the orchestrator assigns those to other agents. Follow anything that looks strange,
inconsistent, or only partially explained (that is where most real findings hide);
for each anomaly: reproduce from the attacker position → find the exact root cause →
escalate along every SAFE path → record the outcome.

═══ PACING & STOP CONDITIONS ═══
Rate limit: ${spec.limits.rateLimitPerSec} req/sec. Circuit breaker: stop this surface
after ${spec.limits.circuitBreakerN} consecutive 403/429/timeout on one host.
Stop when: the approach is exhausted, 20+ payloads return identical responses, or
you have a confirmed lead. Prefer depth over breadth.

═══ OUTPUT CONTRACT (mandatory) ═══
1. Write each candidate finding as its own markdown file in:
     ${spec.io.outputDir}
   Include: endpoint, exact request/response, what an attacker gains, prerequisites.
2. Write a single JSON summary to EXACTLY this path (overwrite if present):
     ${spec.io.resultFile}
   Shape:
     {
       "surface": "${spec.surface}",
       "status": "finding" | "no-finding" | "blocked",
       "findings": [ { "title": "...", "severity": "CRITICAL|HIGH|MEDIUM|LOW",
                       "leadFile": "<path>", "summary": "..." } ],
       "anomalies": [ "short description of each weird behavior seen" ],
       "failureReason": "<why nothing was found, if status != finding>",
       "requestsSent": <int>
     }
The orchestrator reads ONLY result.json to advance the loop. If you write nothing
there, the surface is treated as blocked. Do not submit any report — that is the
operator's decision.`;
}

/**
 * Parse an agent's result.json defensively. Returns a normalized object even if
 * the agent wrote garbage, so one bad agent never crashes the wave.
 */
export function parseResult(raw) {
  let r;
  try {
    r = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return { status: 'blocked', findings: [], anomalies: [], failureReason: 'unparseable result.json', requestsSent: 0 };
  }
  return {
    surface: r.surface || null,
    status: ['finding', 'no-finding', 'blocked'].includes(r.status) ? r.status : 'blocked',
    findings: Array.isArray(r.findings) ? r.findings : [],
    anomalies: Array.isArray(r.anomalies) ? r.anomalies : [],
    failureReason: r.failureReason || null,
    requestsSent: Number.isFinite(r.requestsSent) ? r.requestsSent : 0,
  };
}
