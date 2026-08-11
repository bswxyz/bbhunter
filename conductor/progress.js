/**
 * progress.js — "How much % are we in." A weighted completion estimate the
 * conductor prints after every wave and at the end.
 *
 * Completion is the planned work done: explore each surface to maxDepth, validate
 * every lead, draft a report per survivor. A met win condition (critical found /
 * all surfaces exhausted / budget spent) forces 100%. Separately surfaces whether
 * the GOAL — a validated High/Critical, i.e. a real payable bug — has been hit.
 */

const clamp = (n) => Math.max(0, Math.min(1, n));

export function computeProgress(state) {
  const cfg = state.config || {};
  const surfaces = state.surfaces || [];
  const maxDepth = cfg.maxDepth || 3;
  const N = surfaces.length || 1;

  // Hunt coverage: average depth reached across surfaces (a found/exhausted
  // surface counts as fully covered).
  const hunt = clamp(
    surfaces.reduce((a, s) => {
      const depth = s.exhausted ? 1 : clamp((s.attempts || 0) / maxDepth);
      return a + depth;
    }, 0) / N
  );

  const leads = state.findings || [];
  const decided = leads.filter(f => f.validated || f.rejected).length;
  const validation = leads.length ? clamp(decided / leads.length) : 1;

  const validated = leads.filter(f => f.validated).length;
  const drafted = leads.filter(f => f.validated && f.findingFile).length;
  const report = validated ? clamp(drafted / validated) : 1;

  const budgetPct = cfg.timeBudgetTotal ? clamp((state.totalTimeSpent || 0) / cfg.timeBudgetTotal) : 0;

  // Weighted completion. Hunt dominates; validation and report are the tail.
  let pct = Math.round((0.6 * hunt + 0.25 * validation + 0.15 * report) * 100);

  // A met win condition means the run is (about to be) done.
  const allExhausted = surfaces.length > 0 && surfaces.every(s => s.exhausted);
  if (state.complete || allExhausted || budgetPct >= 1) pct = 100;

  const goalHit = leads.some(f => f.validated && /CRIT|HIGH/i.test(f.severity || ''));

  return {
    pct,
    breakdown: { hunt: Math.round(hunt * 100), validation: Math.round(validation * 100), report: Math.round(report * 100), budgetPct: Math.round(budgetPct * 100) },
    surfacesExhausted: surfaces.filter(s => s.exhausted).length,
    surfaceCount: surfaces.length,
    leads: leads.length, validated, killed: leads.filter(f => f.rejected).length,
    anomalies: surfaces.reduce((a, s) => a + ((s.anomalies || []).length), 0),
    goalHit,
  };
}

export function bar(pct, width = 24) {
  const filled = Math.round((pct / 100) * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

/** One-line progress readout for after each wave. */
export function logProgress(state, log = console.log) {
  const p = computeProgress(state);
  log(`   📊 ${String(p.pct).padStart(3)}% [${bar(p.pct)}]  surfaces ${p.surfacesExhausted}/${p.surfaceCount} · leads ${p.leads} · validated ${p.validated} · killed ${p.killed} · budget ${p.breakdown.budgetPct}%${p.goalHit ? '  🎯 GOAL: validated High+' : ''}`);
  return p;
}

/** Fuller block for the end of a run. */
export function renderFinalProgress(state) {
  const p = computeProgress(state);
  return [
    ``,
    `╔══ PROGRESS ══════════════════════════════════════════════╗`,
    `   ${p.pct}% complete   [${bar(p.pct, 30)}]`,
    `   hunt ${p.breakdown.hunt}% · validation ${p.breakdown.validation}% · report ${p.breakdown.report}% · budget ${p.breakdown.budgetPct}%`,
    `   surfaces ${p.surfacesExhausted}/${p.surfaceCount} exhausted · ${p.leads} leads · ${p.validated} validated · ${p.killed} killed · ${p.anomalies} anomalies pending`,
    `   goal (validated High/Critical): ${p.goalHit ? 'HIT 🎯' : 'not yet'}`,
    `╚══════════════════════════════════════════════════════════╝`,
  ].join('\n');
}
