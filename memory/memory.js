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
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const MEMORY_DIR = join(BUGBOUNTY_DIR, 'memory');
const FINDINGS_PATH = join(MEMORY_DIR, 'findings.jsonl');
const SESSIONS_PATH = join(MEMORY_DIR, 'sessions.jsonl');
const PATTERNS_PATH = join(MEMORY_DIR, 'patterns.jsonl');
const INDEX_PATH = join(MEMORY_DIR, 'INDEX.md');

// ─── Helpers ──────────────────────────────────────────────────────────────────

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
  } catch {
    return [];
  }
}

async function fileExists(path) {
  try { await access(path, constants.R_OK); return true; } catch { return false; }
}

// ─── Finding Logger ───────────────────────────────────────────────────────────

async function logFinding(opts = {}) {
  const {
    target,        // program name (e.g. 'google-cloud-vrp')
    title,         // finding title
    severity,      // Critical / High / Medium / Low
    vulnClass,     // e.g. 'privilege-escalation', 'sql-injection'
    endpoint,      // affected endpoint
    impact,        // 1-2 sentence impact statement
    status,        // submitted / confirmed / duplicate / rejected / won't-fix
    bounty,        // payout amount (if known)
    reportUrl,     // link to report (if submitted)
    technology,    // tech stack involved (e.g. ['gcp', 'vertex-ai', 'iam'])
    notes,         // free-form notes
  } = opts;

  if (!target || !title || !severity) {
    console.error('log-finding requires: target, title, severity');
    return;
  }

  const finding = {
    type: 'finding',
    target,
    title,
    severity: severity.toUpperCase(),
    vulnClass: vulnClass || 'unknown',
    endpoint: endpoint || '',
    impact: impact || '',
    status: status || 'confirmed',
    bounty: bounty || null,
    reportUrl: reportUrl || '',
    technology: technology || [],
    notes: notes || '',
  };

  await appendJSONL(FINDINGS_PATH, finding);
  console.log(`📝 Finding logged: ${title}`);
  await rebuildIndex();
}

// ─── Session Logger ───────────────────────────────────────────────────────────

async function logSession(opts = {}) {
  const {
    target,         // program name
    duration,       // minutes spent
    leadsTested,    // number of leads tested
    findingsFound,  // number confirmed
    deadEnds,       // number killed
    techUsed,       // tools/models used
    notes,          // summary of what was done
  } = opts;

  if (!target) {
    console.error('log-session requires: target');
    return;
  }

  const session = {
    type: 'session',
    target,
    duration: duration || 0,
    leadsTested: leadsTested || 0,
    findingsFound: findingsFound || 0,
    deadEnds: deadEnds || 0,
    techUsed: techUsed || [],
    notes: notes || '',
  };

  await appendJSONL(SESSIONS_PATH, session);
  console.log(`📊 Session logged for ${target}`);
  await rebuildIndex();
}

// ─── Pattern Logger ───────────────────────────────────────────────────────────

async function logPattern(opts = {}) {
  const {
    name,           // short name for the pattern
    description,    // what it is
    category,       // 'gadget', 'anti-pattern', 'technique', 'indicator'
    technology,     // tech stack this applies to
    sourceTarget,   // which target this was discovered on
    applicableTo,   // targets/tech stacks this might apply to
    reliability,    // 'confirmed', 'likely', 'speculative'
  } = opts;

  if (!name || !category) {
    console.error('log-pattern requires: name, category');
    return;
  }

  const pattern = {
    type: 'pattern',
    name,
    description: description || '',
    category,
    technology: technology || [],
    sourceTarget: sourceTarget || '',
    applicableTo: applicableTo || [],
    reliability: reliability || 'confirmed',
  };

  await appendJSONL(PATTERNS_PATH, pattern);
  console.log(`🧠 Pattern logged: ${name}`);
  await rebuildIndex();
}

// ─── Context Injector ─────────────────────────────────────────────────────────

async function inject(target) {
  console.log(`\n🔍 Memory injection for: ${target}\n`);

  // 1. Findings for this target
  const findings = (await readJSONL(FINDINGS_PATH))
    .filter(f => f.target === target);
  if (findings.length > 0) {
    console.log('─── Previous Findings ───');
    for (const f of findings) {
      console.log(`  [${f.severity}] ${f.title} (${f.status})`);
    }
    console.log('');
  }

  // 2. Sessions for this target
  const sessions = (await readJSONL(SESSIONS_PATH))
    .filter(s => s.target === target);
  if (sessions.length > 0) {
    console.log('─── Previous Sessions ───');
    for (const s of sessions.slice(-5)) { // last 5
      const date = new Date(s._timestamp).toLocaleDateString();
      console.log(`  ${date}: ${s.findingsFound} found, ${s.deadEnds} dead ends, ${s.leadsTested} leads tested`);
    }
    console.log('');
  }

  // 3. All patterns (not target-specific — cross-target intelligence)
  const patterns = await readJSONL(PATTERNS_PATH);
  if (patterns.length > 0) {
    console.log('─── Known Patterns ───');
    const categories = {};
    for (const p of patterns) {
      if (!categories[p.category]) categories[p.category] = [];
      categories[p.category].push(p);
    }
    for (const [cat, ps] of Object.entries(categories)) {
      console.log(`  ${cat}:`);
      for (const p of ps) {
        const src = p.sourceTarget ? ` (from ${p.sourceTarget})` : '';
        console.log(`    - ${p.name}${src}`);
      }
    }
    console.log('');
  }

  // 4. Anti-patterns (don't retest these)
  const antiPatterns = patterns.filter(p => p.category === 'anti-pattern');
  if (antiPatterns.length > 0) {
    console.log('─── ⛔ Anti-Patterns (DO NOT RETEST) ───');
    for (const ap of antiPatterns) {
      console.log(`  ❌ ${ap.name}`);
      if (ap.description) console.log(`     ${ap.description}`);
    }
    console.log('');
  }

  // 5. Gadgets that might apply
  const applicableGadgets = patterns.filter(p =>
    p.category === 'gadget' && (!p.applicableTo || p.applicableTo.length === 0)
  );
  if (applicableGadgets.length > 0) {
    console.log('─── 🧰 Universal Gadgets ───');
    for (const g of applicableGadgets) {
      console.log(`  🔧 ${g.name}: ${g.description}`);
    }
    console.log('');
  }

  // 6. Summary stats
  const totalFindings = findings.length;
  const totalSessions = sessions.length;
  const totalHours = sessions.reduce((sum, s) => sum + (s.duration || 0), 0) / 60;
  console.log('─── Stats ───');
  console.log(`  Findings: ${totalFindings} | Sessions: ${totalSessions} | Hours: ${totalHours.toFixed(1)}`);
  console.log('');
}

// ─── Search ───────────────────────────────────────────────────────────────────

async function search(query) {
  const q = query.toLowerCase();
  const results = [];

  for (const path of [FINDINGS_PATH, SESSIONS_PATH, PATTERNS_PATH]) {
    const entries = await readJSONL(path);
    for (const entry of entries) {
      const haystack = JSON.stringify(entry).toLowerCase();
      if (haystack.includes(q)) {
        results.push({ source: path.replace(MEMORY_DIR + '/', ''), entry });
      }
    }
  }

  if (results.length === 0) {
    console.log(`No results for "${query}"`);
    return;
  }

  console.log(`\n${results.length} results for "${query}":\n`);
  for (const r of results) {
    const e = r.entry;
    const title = e.title || e.name || e.notes || '';
    const date = e._timestamp ? new Date(e._timestamp).toLocaleDateString() : '';
    console.log(`  [${r.source}] ${date} — ${title.substring(0, 120)}`);
  }
}

// ─── Stats ────────────────────────────────────────────────────────────────────

async function stats() {
  const findings = await readJSONL(FINDINGS_PATH);
  const sessions = await readJSONL(SESSIONS_PATH);
  const patterns = await readJSONL(PATTERNS_PATH);

  console.log('\n📊 Private Memory Statistics\n');
  console.log(`  Total findings:  ${findings.length}`);
  console.log(`  Total sessions:  ${sessions.length}`);
  console.log(`  Total patterns:  ${patterns.length}`);

  // Per-target breakdown
  const targetStats = {};
  for (const f of findings) {
    if (!targetStats[f.target]) targetStats[f.target] = { findings: 0, sessions: 0, bounty: 0 };
    targetStats[f.target].findings++;
    targetStats[f.target].bounty += f.bounty || 0;
  }
  for (const s of sessions) {
    if (!targetStats[s.target]) targetStats[s.target] = { findings: 0, sessions: 0, bounty: 0 };
    targetStats[s.target].sessions++;
  }

  if (Object.keys(targetStats).length > 0) {
    console.log('\n  ┌─────────────────────────┬──────────┬──────────┬──────────┐');
    console.log(  '  │ Target                  │ Findings │ Sessions │ Bounty   │');
    console.log(  '  ├─────────────────────────┼──────────┼──────────┼──────────┤');
    for (const [target, ts] of Object.entries(targetStats).sort()) {
      const t = target.padEnd(23);
      const f = String(ts.findings).padEnd(8);
      const s = String(ts.sessions).padEnd(8);
      const b = ts.bounty ? `$${ts.bounty.toLocaleString()}`.padEnd(8) : '$0'.padEnd(8);
      console.log(`  │ ${t} │ ${f} │ ${s} │ ${b} │`);
    }
    console.log(  '  └─────────────────────────┴──────────┴──────────┴──────────┘');
  }

  // Severity breakdown
  const sevCount = {};
  for (const f of findings) {
    sevCount[f.severity] = (sevCount[f.severity] || 0) + 1;
  }
  if (Object.keys(sevCount).length > 0) {
    console.log('\n  By severity:', sevCount);
  }

  console.log('');
}

// ─── Index Rebuilder ──────────────────────────────────────────────────────────

async function rebuildIndex() {
  const findings = await readJSONL(FINDINGS_PATH);
  const sessions = await readJSONL(SESSIONS_PATH);
  const patterns = await readJSONL(PATTERNS_PATH);

  const lines = [
    '# Private Memory Index',
    '',
    `_Last updated: ${new Date().toISOString()}_`,
    '',
    '---',
    '',
  ];

  // Findings
  if (findings.length > 0) {
    lines.push('## Findings');
    lines.push('');
    const byTarget = {};
    for (const f of findings) {
      if (!byTarget[f.target]) byTarget[f.target] = [];
      byTarget[f.target].push(f);
    }
    for (const [target, fs] of Object.entries(byTarget).sort()) {
      lines.push(`### ${target}`);
      lines.push('');
      for (const f of fs) {
        const date = f._timestamp ? new Date(f._timestamp).toLocaleDateString() : '';
        const bounty = f.bounty ? ` — **$${f.bounty.toLocaleString()}**` : '';
        lines.push(`- **[${f.severity}]** ${f.title} (${f.status}, ${date})${bounty}`);
      }
      lines.push('');
    }
  }

  // Patterns
  if (patterns.length > 0) {
    lines.push('## Patterns');
    lines.push('');
    const byCat = {};
    for (const p of patterns) {
      if (!byCat[p.category]) byCat[p.category] = [];
      byCat[p.category].push(p);
    }
    for (const [cat, ps] of Object.entries(byCat)) {
      lines.push(`### ${cat}`);
      for (const p of ps) {
        lines.push(`- **${p.name}**: ${p.description}`);
      }
      lines.push('');
    }
  }

  // Sessions
  if (sessions.length > 0) {
    lines.push('## Recent Sessions');
    lines.push('');
    for (const s of sessions.slice(-20).reverse()) {
      const date = s._timestamp ? new Date(s._timestamp).toLocaleDateString() : '';
      const hours = ((s.duration || 0) / 60).toFixed(1);
      lines.push(`- **${date}** — ${s.target} (${hours}h, ${s.findingsFound} found, ${s.deadEnds} killed)`);
    }
    lines.push('');
  }

  await writeFile(INDEX_PATH, lines.join('\n'));
}

// ─── CLI Router ───────────────────────────────────────────────────────────────

const USAGE = `
Private Memory — Bug Bounty Knowledge Base

Commands:
  node memory/memory.js log-finding --target <t> --title <t> --severity <s> [--vuln-class <c>] [--status <s>] [--bounty <n>]
  node memory/memory.js log-session --target <t> [--duration <min>] [--leads <n>] [--found <n>] [--dead <n>]
  node memory/memory.js log-pattern --name <n> --category <c> [--description <d>] [--source-target <t>]
  node memory/memory.js inject <target>
  node memory/memory.js search <query>
  node memory/memory.js stats
  node memory/memory.js rebuild-index
`;

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  // Parse --flags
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
    case 'log-finding':
      await logFinding({
        target: flags.target,
        title: flags.title,
        severity: flags.severity,
        vulnClass: flags['vuln-class'],
        endpoint: flags.endpoint,
        impact: flags.impact,
        status: flags.status,
        bounty: flags.bounty ? parseFloat(flags.bounty) : null,
        technology: flags.technology ? flags.technology.split(',') : [],
        notes: flags.notes,
      });
      break;

    case 'log-session':
      await logSession({
        target: flags.target,
        duration: flags.duration ? parseInt(flags.duration) : 0,
        leadsTested: flags.leads ? parseInt(flags.leads) : 0,
        findingsFound: flags.found ? parseInt(flags.found) : 0,
        deadEnds: flags.dead ? parseInt(flags.dead) : 0,
        notes: flags.notes,
      });
      break;

    case 'log-pattern':
      await logPattern({
        name: flags.name,
        category: flags.category,
        description: flags.description,
        technology: flags.technology ? flags.technology.split(',') : [],
        sourceTarget: flags['source-target'],
        applicableTo: flags['applicable-to'] ? flags['applicable-to'].split(',') : [],
        reliability: flags.reliability,
      });
      break;

    case 'inject':
      if (!positional[1]) {
        console.error('Usage: node memory/memory.js inject <target>');
        process.exit(1);
      }
      await inject(positional[1]);
      break;

    case 'search':
      if (!positional[1]) {
        console.error('Usage: node memory/memory.js search <query>');
        process.exit(1);
      }
      await search(positional[1]);
      break;

    case 'stats':
      await stats();
      break;

    case 'rebuild-index':
      await rebuildIndex();
      console.log('✅ INDEX.md rebuilt');
      break;

    default:
      console.log(USAGE);
      process.exit(0);
  }
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});

// ─── Exports (for programmatic use) ───────────────────────────────────────────

export { logFinding, logSession, logPattern, inject, search, stats, readJSONL };
