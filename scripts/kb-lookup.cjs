#!/usr/bin/env node
// Pattern KB lookup — grep the distilled knowledge base at session start.
// Usage:
//   node kb-lookup.cjs stats          — corpus summary
//   node kb-lookup.cjs class <name>   — reports/patterns for a vuln class
//   node kb-lookup.cjs team <handle>  — criticals by program
//   node kb-lookup.cjs grep <text>    — find classes/tokens matching text
const fs = require('fs');
const os = require('os');
const path = require('path');

const KB = path.join(os.homedir(), '.bugbounty/targets/_shared/knowledge/critical-reports/patterns.json');
const RAW = path.join(os.homedir(), '.bugbounty/targets/_shared/knowledge/critical-reports/raw-corpus.jsonl');

function load() {
  try { return JSON.parse(fs.readFileSync(KB, 'utf-8')); }
  catch { return null; }
}

const cmd = process.argv[2];
const arg = process.argv[3] || '';

const kb = load();
if (!kb) { console.error('KB not found — run corpus-pull + distill-kb first'); process.exit(1); }

if (cmd === 'stats') {
  console.log(`Corpus: ${kb.totalRaw} raw → ${kb.unique} unique criticals (HackerOne disclosed)`);
  console.log(`Generated: ${kb.generated}`);
  console.log('\nClasses:');
  for (const [cls, v] of Object.entries(kb.classes)) console.log(`  ${cls.padEnd(26)} ${v.count}`);
  console.log('\nTop programs:');
  for (const [t, c] of kb.topTeams.slice(0, 10)) console.log(`  ${t}: ${c}`);
  console.log('\nRecurring title tokens:');
  console.log('  ' + kb.recurringTokens.slice(0, 15).map(([t, c]) => `${t}×${c}`).join('  '));
} else if (cmd === 'class') {
  const v = kb.classes[arg];
  if (!v) { console.error(`No class "${arg}". Classes: ${Object.keys(kb.classes).join(', ')}`); process.exit(1); }
  console.log(`# ${arg} — ${v.count} criticals`);
  console.log(`Top programs: ${v.topTeams.map(t => `${t[0]}(${t[1]})`).join(', ')}`);
  console.log('\nTitle patterns (copy-paste signal):');
  for (const [g, c] of v.titlePatterns) console.log(`  "${g}" ×${c}`);
} else if (cmd === 'team') {
  const hits = (kb.topTeams).filter(([t]) => t.includes(arg.toLowerCase()));
  for (const [t, c] of hits) console.log(`${t}: ${c} criticals in corpus`);
  if (!hits.length) console.log(`No matches for "${arg}"`);
} else if (cmd === 'grep') {
  const q = arg.toLowerCase();
  let any = false;
  for (const [cls, v] of Object.entries(kb.classes)) {
    const match = cls.toLowerCase().includes(q) || v.titlePatterns.some(([g]) => g.includes(q));
    if (match) { console.log(`# ${cls} (${v.count})`); any = true; }
  }
  if (any) console.log('\nFull KB: targets/_shared/knowledge/critical-reports/PATTERNS.md');
  else console.log(`Nothing in KB matches "${arg}"`);
} else {
  console.error('Usage: kb-lookup.cjs stats|class|team|grep <arg>');
  process.exit(1);
}
