/**
 * preflight.js — Readiness check before a real hunt. Answers the question
 * "will it actually handle everything after I give it a target?" by verifying the
 * fuel lines are connected BEFORE any agent spawns. Its whole reason to exist:
 * stop a run that would silently produce zero findings because the hunt model
 * never actually ran.
 */

import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { loadRegistry } from './runner.js';
import { DEFAULT_CONFIG } from '../loop/hunt-loop.js';

const BB_DIR = process.env.BB_DIR || join(homedir(), '.bugbounty');

/** Mirror the runner's resolution: bare name → on PATH; a path → must exist. */
function commandRunnable(cmd) {
  if (!cmd) return false;
  if (cmd.includes('/')) return existsSync(cmd);
  const r = spawnSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' });
  return r.status === 0 && (r.stdout || '').trim().length > 0;
}

/**
 * @returns {Promise<{checks, blocking, readyPct}>}
 *   blocking = true when the run would produce nothing (hunt harness missing).
 */
export async function preflight(domain, opts = {}) {
  const registry = await loadRegistry();
  const cfg = { ...DEFAULT_CONFIG };
  const huntModel = opts.model || cfg.huntModel;
  const vModel = opts.validateModel || cfg.validateModel;

  const checks = [];
  const add = (label, level, detail) => checks.push({ label, level, detail }); // level: ok | warn | fail

  // 1. Hunt harness — the make-or-break line.
  if (huntModel === 'mock') {
    add('hunt harness', 'warn', 'model=mock — no real hunting (wiring test only)');
  } else {
    const cmd = registry[huntModel]?.command;
    commandRunnable(cmd)
      ? add('hunt harness', 'ok', `${huntModel} → ${cmd}`)
      : add('hunt harness', 'fail', `${huntModel} → "${cmd}" not runnable — every hunt agent would block (0 findings). Fix conductor/harnesses.json.`);
  }

  // 2. Validation harness.
  if (vModel === 'mock') add('validate harness', 'warn', 'validate-model=mock');
  else {
    const cmd = registry[vModel]?.command;
    commandRunnable(cmd)
      ? add('validate harness', 'ok', `${vModel} → ${cmd}`)
      : add('validate harness', 'warn', `${vModel} → "${cmd}" not runnable — leads would fail validation (runner falls back to claude if that resolves)`);
  }

  // 3. Recon tooling (unless skipping).
  if (opts.skipRecon || opts.dryRun) {
    add('recon', 'warn', 'skipped — surfaces from SURFACE.md / generic defaults only');
  } else {
    const tools = ['subfinder', 'httpx', 'katana'].filter(commandRunnable);
    tools.length >= 2
      ? add('recon', 'ok', `tools present: ${tools.join(', ')}`)
      : add('recon', 'warn', `few recon tools found (${tools.join(', ') || 'none'}) — recon may be thin; consider --skip-recon or bbhunter install`);
  }

  // 4. KB corpus for prompt crafting.
  const kbPath = join(BB_DIR, 'targets', '_shared', 'knowledge', 'all-reports', 'patterns-v2.json');
  existsSync(kbPath)
    ? add('KB corpus', 'ok', 'patterns-v2.json present — prompts will be corpus-crafted')
    : add('KB corpus', 'warn', 'missing — prompts fall back to generic (run the H1 pull/mine scripts)');

  // 5. Scope.
  const scope = (opts.scope && opts.scope.length) ? opts.scope : [domain];
  add('scope', opts.scope && opts.scope.length ? 'ok' : 'warn',
    opts.scope && opts.scope.length ? `explicit: ${scope.join(', ')}` : `defaulted to [${domain}] — pass --scope for a real program's asset list`);

  const blocking = checks.some(c => c.level === 'fail');
  const okCount = checks.filter(c => c.level === 'ok').length;
  const readyPct = Math.round((okCount / checks.length) * 100);
  return { checks, blocking, readyPct };
}

export function renderPreflight(pf) {
  const icon = { ok: '✅', warn: '⚠️ ', fail: '❌' };
  const lines = [`\n── PREFLIGHT (${pf.readyPct}% green) ─────────────────────────────`];
  for (const c of pf.checks) lines.push(`  ${icon[c.level]} ${c.label.padEnd(18)} ${c.detail}`);
  if (pf.blocking) lines.push(`  ⛔ BLOCKING: the hunt model can't run — this would be a 0-finding run. Aborting (use --force to override).`);
  return lines.join('\n');
}
