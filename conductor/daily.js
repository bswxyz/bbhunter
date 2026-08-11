#!/usr/bin/env node
/**
 * daily.js — Daily-goal tracker. Logs every validated finding and reports
 * progress toward the daily target (default: 10 valid criticals + others).
 *
 *   node conductor/daily.js            → today's dashboard
 *   node conductor/daily.js 2026-08-11 → a specific day
 *   (autopilot appends automatically at the end of each run)
 */

import { join } from 'node:path';
import { homedir } from 'node:os';
import { appendFile, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BB_DIR = process.env.BB_DIR || join(homedir(), '.bugbounty');
const METRICS = join(BB_DIR, 'metrics');
const GOAL_CRITICALS = parseInt(process.env.BB_DAILY_CRIT_GOAL || '10', 10);

const today = () => new Date().toISOString().slice(0, 10);
const logPath = (day) => join(METRICS, `daily-${day}.jsonl`);

/** Append each validated finding from a run to today's log. */
export async function recordRun(target, findings) {
  await mkdir(METRICS, { recursive: true });
  const validated = (findings || []).filter(f => f.validated);
  if (!validated.length) return 0;
  const day = today();
  const lines = validated.map(f => JSON.stringify({
    ts: new Date().toISOString(), target,
    severity: (f.severity || 'UNKNOWN').toUpperCase(),
    title: f.title || f.surface, surface: f.surface,
    file: f.findingFile || null,
  })).join('\n') + '\n';
  await appendFile(logPath(day), lines);
  return validated.length;
}

/** Read a day's log and tally by severity. */
export async function dailyStatus(day = today()) {
  const p = logPath(day);
  const rows = [];
  if (existsSync(p)) {
    for (const line of (await readFile(p, 'utf-8')).trim().split('\n').filter(Boolean)) {
      try { rows.push(JSON.parse(line)); } catch {}
    }
  }
  const by = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  const targets = new Set();
  for (const r of rows) { by[r.severity] = (by[r.severity] || 0) + 1; targets.add(r.target); }
  return {
    day, total: rows.length, by, targets: targets.size,
    goalCriticals: GOAL_CRITICALS,
    pctToGoal: Math.min(100, Math.round((by.CRITICAL / GOAL_CRITICALS) * 100)),
    rows,
  };
}

const bar = (pct, w = 24) => '█'.repeat(Math.round(pct / 100 * w)) + '░'.repeat(w - Math.round(pct / 100 * w));

export function renderDaily(s) {
  return [
    ``,
    `╔══ DAILY GOAL — ${s.day} ═══════════════════════════════════╗`,
    `   Criticals: ${s.by.CRITICAL}/${s.goalCriticals}   [${bar(s.pctToGoal)}] ${s.pctToGoal}%`,
    `   High: ${s.by.HIGH}   Medium: ${s.by.MEDIUM}   Low: ${s.by.LOW}   (across ${s.targets} target${s.targets === 1 ? '' : 's'})`,
    `   Total valid findings today: ${s.total}`,
    s.by.CRITICAL >= s.goalCriticals ? `   🎯 DAILY CRITICAL GOAL MET` : `   → ${s.goalCriticals - s.by.CRITICAL} more criticals to hit today's goal`,
    `╚══════════════════════════════════════════════════════════╝`,
  ].join('\n');
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  const day = process.argv[2] || today();
  dailyStatus(day).then(s => console.log(renderDaily(s)));
}
