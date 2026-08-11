/**
 * report.js — Back of the pipeline. Drafts a report per VALIDATED finding using
 * the operator's report format (Title/Severity/Endpoint/Summary/Steps/Impact/PoC).
 * Reports are DRAFTS presented for review — never auto-submitted. That gate is
 * absolute (CLAUDE.md + /autopilot).
 */

import { join } from 'node:path';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const slug = (s) => String(s).toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');

/** Fill the report template from a finding + its promoted lead content. */
export function draftReport(finding, leadContent) {
  const sev = finding.severity || 'UNKNOWN';
  const reasons = (finding.verdict?.reasons || []).map(r => `- ${r}`).join('\n') || '- (validator recorded no notes)';
  return `**Title:** ${finding.title || finding.surface}

**Severity:** ${sev}

**Surface:** ${finding.surface}

**Summary:**
${finding.summary || '(fill: 1–2 sentences — what the bug is and what an attacker can do with it.)'}

**Steps to Reproduce:**
${leadContent.trim() || '(fill: exact HTTP requests from the lead file.)'}

**Impact:**
${finding.impact || '(fill: concrete, specific impact — who/what is affected, at what scale.)'}

**Validation:**
Survived the 7-Question Gate + adversarial pass. Reproduces from clean state: ${finding.verdict?.reproFromCleanState ? 'yes' : 'unconfirmed'}.
${reasons}

---
_DRAFT — not submitted. Review, tighten the PoC, and submit manually via /report._
`;
}

/**
 * Write one report file per validated finding into targets/<t>/reports/.
 * Returns a summary for the operator. Never submits anything.
 */
export async function draftReports(state, ctx) {
  const log = ctx.log || console.log;
  const validated = state.findings.filter(f => f.validated);
  const reportsDir = join(ctx.targetDir, 'reports');
  await mkdir(reportsDir, { recursive: true });

  if (validated.length === 0) {
    log('\n📝 Reports: no validated findings — nothing drafted.');
    return { drafted: 0, files: [] };
  }

  log(`\n📝 Reports: drafting ${validated.length} (DRAFT only — never auto-submitted)`);
  const files = [];
  for (const f of validated) {
    let leadContent = '';
    const src = f.findingFile || f.leadFile;
    if (src && existsSync(src)) { try { leadContent = await readFile(src, 'utf-8'); } catch {} }
    const path = join(reportsDir, `${slug(f.title || f.surface)}.md`);
    await writeFile(path, draftReport(f, leadContent));
    files.push(path);
    log(`   • ${f.severity.padEnd(8)} ${f.title || f.surface}  →  ${path.replace(ctx.targetDir, 'reports')}`);
  }
  log(`   ${validated.length} draft(s) ready for your review. Submit manually — the Conductor never does.`);
  return { drafted: validated.length, files };
}
