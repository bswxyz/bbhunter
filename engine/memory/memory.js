#!/usr/bin/env node
/**
 * Private Memory System for Bug Bounty Hunting
 *
 * Append-only knowledge base that tracks findings, sessions, and patterns
 * across all targets. Grows with every hunt.
 *
 * Architecture:
 *   ~/.bugbounty/memory/
 *   ├── findings.jsonl    — one JSON line per confirmed finding (all targets)
 *   ├── sessions.jsonl    — one JSON line per hunting session
 *   ├── patterns.jsonl    — learned patterns that transcend individual targets
 *   └── INDEX.md          — human-readable summary (regenerated on each write)
 *
 * Commands:
 *   node memory/memory.js log-finding     — record a confirmed finding
 *   node memory/memory.js log-session     — record a hunting session
 *   node memory/memory.js log-pattern     — record a learned pattern
 *   node memory/memory.js inject <target> — dump all relevant context for a target
 *   node memory/memory.js search <query>  — search across all memory
 *   node memory/memory.js stats           — summary statistics
 *   node memory/memory.js rebuild-index   — regenerate INDEX.md
 */

import { readFile, writeFile, appendFile, mkdir, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const MEMORY_DIR = join(BUGBOUNTY_DIR, 'memory');
const FINDINGS_PATH = join(MEMORY_DIR, 'findings.jsonl');
const SESSIONS_PATH = join(MEMORY_DIR, 'sessions.jsonl');
const PATTERNS_PATH = join(MEMORY_DIR, 'patterns.jsonl');
const INDEX_PATH = join(MEMORY_DIR, 'INDEX.md');

async function ensureDir() {
  await mkdir(MEMORY_DIR, { recursive: true });
}

async function appendJSONL(path, obj) {
  await ensureDir();
  const line = JSON.stringify({ ...obj, _timestamp: new Date().toISOString() }) + '\n';
  await appendFile(path, line);
}

async function readJSONL(path) {
  try {
    const raw = await readFile(path, 'utf-8');
    return raw.trim().split('\n').filter(Boolean).map(JSON.parse);
  } catch { return []; }
}

async function logFinding(opts = {}) {
  const { target, title, severity, vulnClass, endpoint, impact, status, bounty, technology, notes } = opts;
  if (!target || !title || !severity) {
    console.error('log-finding requires: target, title, severity');
    return;
  }
  const finding = { type: 'finding', target, title, severity: severity.toUpperCase(),
    vulnClass: vulnClass || 'unknown', endpoint: endpoint || '', impact: impact || '',
    status: status || 'confirmed', bounty: bounty || null, technology: technology || [], notes: notes || '' };
  await appendJSONL(FINDINGS_PATH, finding);
  console.log(`Finding logged: ${title}`);
  await rebuildIndex();
}

async function logSession(opts = {}) {
  const { target, duration, leadsTested, findingsFound, deadEnds, techUsed, notes } = opts;
  if (!target) { console.error('log-session requires: target'); return; }
  const session = { type: 'session', target, duration: duration || 0, leadsTested: leadsTested || 0,
    findingsFound: findingsFound || 0, deadEnds: deadEnds || 0, techUsed: techUsed || [], notes: notes || '' };
  await appendJSONL(SESSIONS_PATH, session);
  console.log(`Session logged for ${target}`);
  await rebuildIndex();
}

async function logPattern(opts = {}) {
  const { name, description, category, technology, sourceTarget, applicableTo, reliability } = opts;
  if (!name || !category) { console.error('log-pattern requires: name, category'); return; }
  const pattern = { type: 'pattern', name, description: description || '', category,
    technology: technology || [], sourceTarget: sourceTarget || '', applicableTo: applicableTo || [],
    reliability: reliability || 'confirmed' };
  await appendJSONL(PATTERNS_PATH, pattern);
  console.log(`Pattern logged: ${name}`);
  await rebuildIndex();
}

async function inject(target) {
  console.log(`\nMemory injection for: ${target}\n`);
  const findings = (await readJSONL(FINDINGS_PATH)).filter(f => f.target === target);
  if (findings.length > 0) {
    console.log('─── Previous Findings ───');
    for (const f of findings) console.log(`  [${f.severity}] ${f.title} (${f.status})`);
    console.log('');
  }
  const sessions = (await readJSONL(SESSIONS_PATH)).filter(s => s.target === target);
  if (sessions.length > 0) {
    console.log('─── Previous Sessions ───');
    for (const s of sessions.slice(-5)) {
      const date = new Date(s._timestamp).toLocaleDateString();
      console.log(`  ${date}: ${s.findingsFound} found, ${s.deadEnds} dead ends`);
    }
    console.log('');
  }
  const patterns = await readJSONL(PATTERNS_PATH);
  const antiPatterns = patterns.filter(p => p.category === 'anti-pattern');
  if (antiPatterns.length > 0) {
    console.log('─── Anti-Patterns (DO NOT RETEST) ───');
    for (const ap of antiPatterns) console.log(`  ${ap.name}`);
    console.log('');
  }
}

async function search(query) {
  const q = query.toLowerCase();
  const results = [];
  for (const path of [FINDINGS_PATH, SESSIONS_PATH, PATTERNS_PATH]) {
    const entries = await readJSONL(path);
    for (const entry of entries) {
      if (JSON.stringify(entry).toLowerCase().includes(q)) {
        results.push({ source: path.replace(MEMORY_DIR + '/', ''), entry });
      }
    }
  }
  console.log(`\n${results.length} results for "${query}":\n`);
  for (const r of results) {
    const e = r.entry;
    const title = e.title || e.name || '';
    console.log(`  [${r.source}] ${title.substring(0, 120)}`);
  }
}

async function stats() {
  const findings = await readJSONL(FINDINGS_PATH);
  const sessions = await readJSONL(SESSIONS_PATH);
  const patterns = await readJSONL(PATTERNS_PATH);
  console.log(`\nPrivate Memory Statistics\n`);
  console.log(`  Total findings:  ${findings.length}`);
  console.log(`  Total sessions:  ${sessions.length}`);
  console.log(`  Total patterns:  ${patterns.length}\n`);
}

async function rebuildIndex() {
  const findings = await readJSONL(FINDINGS_PATH);
  const patterns = await readJSONL(PATTERNS_PATH);
  const sessions = await readJSONL(SESSIONS_PATH);
  const lines = ['# Private Memory Index', '', `_Last updated: ${new Date().toISOString()}_`, '', '---', ''];
  if (findings.length > 0) {
    lines.push('## Findings', '');
    const byTarget = {};
    for (const f of findings) {
      if (!byTarget[f.target]) byTarget[f.target] = [];
      byTarget[f.target].push(f);
    }
    for (const [target, fs] of Object.entries(byTarget).sort()) {
      lines.push(`### ${target}`, '');
      for (const f of fs) {
        const bounty = f.bounty ? ` — $${f.bounty.toLocaleString()}` : '';
        lines.push(`- **[${f.severity}]** ${f.title} (${f.status})${bounty}`);
      }
      lines.push('');
    }
  }
  await writeFile(INDEX_PATH, lines.join('\n'));
}

async function main() {
  const args = process.argv.slice(2);
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) { const key = args[i].replace(/^--/, ''); const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; flags[key] = val; }
    else { positional.push(args[i]); }
  }
  switch (positional[0]) {
    case 'log-finding': await logFinding({ target: flags.target, title: flags.title, severity: flags.severity, vulnClass: flags['vuln-class'], endpoint: flags.endpoint, impact: flags.impact, status: flags.status, bounty: flags.bounty ? parseFloat(flags.bounty) : null, technology: flags.technology ? flags.technology.split(',') : [], notes: flags.notes }); break;
    case 'log-session': await logSession({ target: flags.target, duration: flags.duration ? parseInt(flags.duration) : 0, leadsTested: flags.leads ? parseInt(flags.leads) : 0, findingsFound: flags.found ? parseInt(flags.found) : 0, deadEnds: flags.dead ? parseInt(flags.dead) : 0, notes: flags.notes }); break;
    case 'log-pattern': await logPattern({ name: flags.name, category: flags.category, description: flags.description, technology: flags.technology ? flags.technology.split(',') : [], sourceTarget: flags['source-target'], applicableTo: flags['applicable-to'] ? flags['applicable-to'].split(',') : [], reliability: flags.reliability }); break;
    case 'inject': if (!positional[1]) { console.error('Usage: node memory/memory.js inject <target>'); process.exit(1); } await inject(positional[1]); break;
    case 'search': if (!positional[1]) { console.error('Usage: node memory/memory.js search <query>'); process.exit(1); } await search(positional[1]); break;
    case 'stats': await stats(); break;
    case 'rebuild-index': await rebuildIndex(); console.log('INDEX.md rebuilt'); break;
    default: console.log('Commands: log-finding, log-session, log-pattern, inject, search, stats, rebuild-index'); process.exit(0);
  }
}

main().catch(err => { console.error('Fatal:', err.message); process.exit(1); });

export { logFinding, logSession, logPattern, inject, search, stats, readJSONL };
