#!/usr/bin/env node
/**
 * cli.js — The one command: a domain in, validated findings out.
 *
 *   node conductor/cli.js <domain> [flags]
 *
 * Flags:
 *   --scope a,b,c        explicit in-scope hosts (default: the domain alone)
 *   --parallel N         agents per wave, capped at 3 (default 3)
 *   --model M            hunt harness: codex | claude | deepseek | mock (default: config huntModel)
 *   --validate-model M   validation harness (default: config validateModel = claude)
 *   --checkpoint MODE    paranoid | normal | yolo (default paranoid)
 *   --max-waves N        safety cap on wave count (default 40)
 *   --skip-recon         reuse/none instead of running the recon pipeline
 *   --dry-run            do intake + wiring, but spawn NO real agents (writes blocked results)
 *   --resume             continue the existing state.json for this target
 *
 * Runs: intake (scope → recon → predict → SURFACE.md) → conduct (parallel hunt →
 * validate) → draft reports. Never submits anything.
 */

import { fileURLToPath } from 'node:url';
import { intake } from './intake.js';
import { conduct } from './conductor.js';
import { recordRun, dailyStatus, renderDaily } from './daily.js';
import { preflight, renderPreflight } from './preflight.js';

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--scope') a.scope = (argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean);
    else if (t === '--parallel') a.parallel = parseInt(argv[++i], 10);
    else if (t === '--model') a.model = argv[++i];
    else if (t === '--validate-model') a.validateModel = argv[++i];
    else if (t === '--checkpoint') a.checkpoint = argv[++i];
    else if (t === '--max-waves') a.maxWaves = parseInt(argv[++i], 10);
    else if (t === '--skip-recon') a.skipRecon = true;
    else if (t === '--dry-run') a.dryRun = true;
    else if (t === '--force') a.force = true;
    else if (t === '--resume') a.resume = true;
    else if (!t.startsWith('--')) a._.push(t);
  }
  return a;
}

export async function autopilot(domain, opts = {}) {
  const log = opts.log || console.log;
  log(`\n╔══════════════════════════════════════════════════════════╗`);
  log(`║  CONDUCTOR — autonomous hunt: ${domain}${' '.repeat(Math.max(0, 27 - domain.length))}║`);
  log(`╚══════════════════════════════════════════════════════════╝`);

  // Preflight: verify the fuel lines before hunting. A missing hunt harness would
  // silently produce a 0-finding run — abort instead, unless the operator overrides.
  const pf = await preflight(domain, opts);
  log(renderPreflight(pf));
  if (pf.blocking && !opts.force && !opts.dryRun) {
    log(`\n  Fix: cp conductor/harnesses.json.example conductor/harnesses.json and set your real commands,`);
    log(`  or run with --model mock (wiring test) / --dry-run / --force.`);
    return { aborted: true, reason: 'preflight blocking: hunt harness not runnable' };
  }

  const intel = await intake(domain, {
    scopeAllow: opts.scope, skipRecon: opts.skipRecon, dryRun: opts.dryRun, log,
  });

  const summary = await conduct(domain, {
    scopeAllow: intel.scope.allow,
    reconDir: intel.recon.reconDir,
    parallel: opts.parallel,
    model: opts.model,
    validateModel: opts.validateModel,
    checkpoint: opts.checkpoint,
    maxWaves: opts.maxWaves,
    dryRun: opts.dryRun,
    resume: opts.resume,
    log,
  });

  log(`\n═══ RESULT ═══`);
  log(`  ${summary.winReason}`);
  log(`  waves=${summary.waves}  leads=${summary.leads}  validated=${summary.validated}  reports=${summary.reportsDrafted}`);
  if (summary.validated > 0) log(`  → review drafts in targets/${domain}/reports/ then submit manually`);
  else log(`  → no validated findings this run`);

  // Log validated findings toward the daily goal and show the dashboard.
  await recordRun(domain, summary.findings);
  log(renderDaily(await dailyStatus()));
  return summary;
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  const a = parseArgs(process.argv.slice(2));
  const domain = a._[0];
  if (!domain) {
    console.error('Usage: node conductor/cli.js <domain> [--scope a,b] [--parallel N] [--model M] [--checkpoint MODE] [--skip-recon] [--dry-run] [--resume]');
    process.exit(1);
  }
  autopilot(domain, a).catch(e => { console.error('Fatal:', e.stack || e.message); process.exit(1); });
}
