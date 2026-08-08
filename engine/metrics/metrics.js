#!/usr/bin/env node
/**
 * Metrics Tracker — Level 4 Submission/Bounty/FP Metrics
 *
 * Tracks every submission through its lifecycle: submitted → triaged → bounty/duplicate/NAB.
 * Generates stats on hit rate, payout efficiency, false-positive rate, and model performance.
 *
 * This is the "proof" layer — without it, you can't know if your system is improving.
 *
 * Commands:
 *   node metrics/metrics.js log     — record a submission
 *   node metrics/metrics.js update  — update submission status
 *   node metrics/metrics.js report  — generate performance report
 *   node metrics/metrics.js model   — record model performance
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const METRICS_DIR = join(BUGBOUNTY_DIR, 'metrics');
const SUBMISSIONS_PATH = join(METRICS_DIR, 'submissions.jsonl');
const MODEL_LOG_PATH = join(METRICS_DIR, 'model-performance.jsonl');

await mkdir(METRICS_DIR, { recursive: true });

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function appendJSONL(path, obj) {
  const line = JSON.stringify({ ...obj, _timestamp: new Date().toISOString() }) + '\n';
  await appendFile(path, line);
}

async function readJSONL(path) {
  try {
    const raw = await readFile(path, 'utf-8');
    return raw.trim().split('\n').filter(Boolean).map(JSON.parse);
  } catch {
    return [];
  }
}

import { appendFile } from 'node:fs/promises';

// ─── Submission Lifecycle ─────────────────────────────────────────────────────

const LIFECYCLE = [
  'draft',          // writing the report
  'submitted',      // sent to program
  'triaged',        // program acknowledged
  'confirmed',      // program confirmed the bug
  'resolved',       // fix deployed
  'bounty-paid',    // 💰 money received
  'duplicate',      // already reported
  'nab',            // not applicable / informational
  'wont-fix',       // accepted risk
  'out-of-scope',   // not in program scope
];

async function logSubmission(opts = {}) {
  const {
    id,              // short ID (e.g. "gcp-001")
    target,          // program name
    title,           // finding title
    severity,        // Critical/High/Medium/Low
    vulnClass,       // e.g. privilege-escalation
    status = 'draft',
    bounty = null,   // USD amount
    reportUrl = '',  // link to H1/Bugcrowd report
    model,           // which model found it
    notes = '',
  } = opts;

  if (!id || !target || !title) {
    console.error('log requires: id, target, title');
    return;
  }

  const sub = {
    id,
    target,
    title,
    severity: severity?.toUpperCase(),
    vulnClass: vulnClass || 'unknown',
    status,
    bounty: bounty ? parseFloat(bounty) : null,
    reportUrl,
    model: model || 'unknown',
    notes,
    timeline: [{ status, at: new Date().toISOString() }],
  };

  await appendJSONL(SUBMISSIONS_PATH, sub);
  console.log(`📋 Submission ${id} logged: ${title}`);
}

async function updateSubmission(id, newStatus, opts = {}) {
  const { bounty = null, notes = '' } = opts;
  const subs = await readJSONL(SUBMISSIONS_PATH);

  // Find and update in-memory (JSONL is append-only, so we rewrite)
  let updated = null;
  for (const sub of subs) {
    if (sub.id === id) {
      sub.status = newStatus;
      sub.timeline.push({ status: newStatus, at: new Date().toISOString(), notes });
      if (bounty) sub.bounty = parseFloat(bounty);
      updated = sub;
      break;
    }
  }

  if (!updated) {
    console.error(`Submission ${id} not found.`);
    return;
  }

  // Rewrite the file
  const lines = subs.map(s => JSON.stringify(s)).join('\n') + '\n';
  await writeFile(SUBMISSIONS_PATH, lines);
  console.log(`📋 ${id}: ${updated.status} → ${newStatus}${bounty ? ` ($${bounty})` : ''}`);
}

// ─── Report Generator ─────────────────────────────────────────────────────────

async function generateReport() {
  const subs = await readJSONL(SUBMISSIONS_PATH);
  const modelLog = await readJSONL(MODEL_LOG_PATH);

  if (subs.length === 0) {
    console.log('No submissions tracked yet.');
    return;
  }

  const byStatus = {};
  const bySeverity = {};
  const byTarget = {};
  const byModel = {};
  let totalBounty = 0;
  let totalFP = 0;

  for (const s of subs) {
    byStatus[s.status] = (byStatus[s.status] || 0) + 1;
    bySeverity[s.severity] = (bySeverity[s.severity] || 0) + 1;
    byTarget[s.target] = (byTarget[s.target] || 0) + 1;
    byModel[s.model] = (byModel[s.model] || 0) + 1;
    if (s.bounty) totalBounty += s.bounty;
    if (['duplicate', 'nab', 'out-of-scope', 'wont-fix'].includes(s.status)) totalFP++;
  }

  const submitted = subs.filter(s => s.status !== 'draft').length;
  const confirmed = subs.filter(s => ['confirmed', 'resolved', 'bounty-paid'].includes(s.status)).length;
  const hitRate = submitted > 0 ? ((confirmed / submitted) * 100).toFixed(1) : 'N/A';
  const fpRate = submitted > 0 ? ((totalFP / submitted) * 100).toFixed(1) : 'N/A';

  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║              Bug Bounty Metrics Report                    ║');
  console.log('╠═══════════════════════════════════════════════════════════╣');

  // Summary
  console.log('║  Summary                                                 ║');
  console.log(`║    Total submissions:  ${String(subs.length).padEnd(34)} ║`);
  console.log(`║    Confirmed bugs:     ${String(confirmed).padEnd(34)} ║`);
  console.log(`║    Hit rate:           ${String(hitRate + '%').padEnd(34)} ║`);
  console.log(`║    FP/Nab rate:        ${String(fpRate + '%').padEnd(34)} ║`);
  console.log(`║    Total bounties:     $${totalBounty.toLocaleString().padEnd(33)} ║`);
  console.log('╠═══════════════════════════════════════════════════════════╣');

  // By severity
  console.log('║  By Severity                                             ║');
  for (const [sev, count] of Object.entries(bySeverity).sort()) {
    const sevBounty = subs.filter(s => s.severity === sev).reduce((sum, s) => sum + (s.bounty || 0), 0);
    const bountyStr = sevBounty ? ` ($${sevBounty.toLocaleString()})` : '';
    console.log(`║    ${sev.padEnd(12)} ${String(count).padEnd(6)} ${bountyStr.padEnd(30)} ║`);
  }

  // By target
  console.log('╠═══════════════════════════════════════════════════════════╣');
  console.log('║  By Target                                               ║');
  for (const [target, count] of Object.entries(byTarget).sort()) {
    console.log(`║    ${target.padEnd(20)} ${String(count).padEnd(30)} ║`);
  }

  // By model
  if (Object.keys(byModel).length > 1) {
    console.log('╠═══════════════════════════════════════════════════════════╣');
    console.log('║  By Model                                                ║');
    for (const [model, count] of Object.entries(byModel).sort()) {
      const modelFinds = subs.filter(s => s.model === model && ['confirmed', 'resolved', 'bounty-paid'].includes(s.status)).length;
      const modelFP = subs.filter(s => s.model === model && ['duplicate', 'nab'].includes(s.status)).length;
      const efficiency = count > 0 ? ((modelFinds / count) * 100).toFixed(0) : 'N/A';
      console.log(`║    ${model.padEnd(20)} ${String(count).padEnd(4)} ${String(efficiency + '% hit').padEnd(18)} ║`);
    }
  }

  // Status breakdown
  console.log('╠═══════════════════════════════════════════════════════════╣');
  console.log('║  By Status                                               ║');
  for (const [status, count] of Object.entries(byStatus).sort()) {
    const icon = status === 'bounty-paid' ? '💰' :
                 status === 'duplicate' ? '🔄' :
                 status === 'nab' ? '❌' :
                 status === 'confirmed' ? '✅' : '📋';
    console.log(`║    ${icon} ${status.padEnd(14)} ${String(count).padEnd(30)} ║`);
  }

  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log('');
}

// ─── Model Performance ────────────────────────────────────────────────────────

async function logModelPerformance(opts = {}) {
  const {
    model,       // claude / deepseek / codex
    target,      // program name
    phase,       // recon / hunt / validate
    findingId,   // submission ID (if found something)
    outcome,     // 'found' / 'missed' / 'false-positive' / 'confirmed'
    notes = '',
  } = opts;

  if (!model || !target || !outcome) {
    console.error('log requires: model, target, outcome');
    return;
  }

  await appendJSONL(MODEL_LOG_PATH, {
    model,
    target,
    phase: phase || 'hunt',
    findingId: findingId || null,
    outcome,
    notes,
  });

  console.log(`🤖 Model log: ${model} → ${outcome} on ${target}`);
}

// ─── CLI ──────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].replace(/^--/, '');
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
      flags[key] = val;
    } else {
      positional.push(args[i]);
    }
  }

  switch (positional[0]) {
    case 'log':
      await logSubmission({
        id: flags.id,
        target: flags.target,
        title: flags.title,
        severity: flags.severity,
        vulnClass: flags['vuln-class'],
        status: flags.status || 'draft',
        bounty: flags.bounty ? parseFloat(flags.bounty) : null,
        model: flags.model,
        notes: flags.notes,
      });
      break;

    case 'update':
      await updateSubmission(flags.id, flags.status, {
        bounty: flags.bounty,
        notes: flags.notes,
      });
      break;

    case 'report':
      await generateReport();
      break;

    case 'model':
      await logModelPerformance({
        model: flags.model,
        target: flags.target,
        phase: flags.phase,
        findingId: flags['finding-id'],
        outcome: flags.outcome,
        notes: flags.notes,
      });
      break;

    default:
      console.log(`
Metrics Tracker — Level 4

Commands:
  node metrics/metrics.js log --id <id> --target <t> --title <t> --severity <s> [--model <m>] [--bounty <n>]
  node metrics/metrics.js update --id <id> --status <status> [--bounty <n>]
  node metrics/metrics.js report
  node metrics/metrics.js model --model <m> --target <t> --outcome <found|missed|fp> [--phase <p>]
`);
      break;
  }
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});

export { logSubmission, updateSubmission, generateReport, logModelPerformance, readJSONL };
