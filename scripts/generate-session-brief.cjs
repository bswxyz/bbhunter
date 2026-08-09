#!/usr/bin/env node
/**
 * generate-session-brief.cjs — Generate the session-injection MEMORY.md
 * from the H1 disclosed report corpus.
 *
 * Reads patterns-v2.json + raw corpus, writes targets/_shared/MEMORY.md
 * with fresh hunting intelligence for session-start injection.
 *
 * Usage: node scripts/generate-session-brief.cjs [--inject]
 *   --inject: also copy to ~/.bugbounty/targets/_shared/MEMORY.md
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const KB_BASE = path.join(os.homedir(), '.bugbounty', 'targets', '_shared', 'knowledge');
const OUT = path.join(os.homedir(), '.bugbounty', 'targets', '_shared', 'MEMORY.md');
const ALL_DIR = path.join(KB_BASE, 'all-reports');
const CRIT_DIR = path.join(KB_BASE, 'critical-reports');

// ─── Load data ──────────────────────────────────────────────────────────────

function loadCorpus() {
  const paths = [
    path.join(ALL_DIR, 'raw-corpus.jsonl'),
    path.join(CRIT_DIR, 'raw-corpus.jsonl'),
  ];
  for (const p of paths) {
    if (fs.existsSync(p)) {
      const lines = fs.readFileSync(p, 'utf-8').trim().split('\n').filter(Boolean).map(JSON.parse);
      return { path: p, reports: lines };
    }
  }
  return null;
}

function loadPatterns() {
  const paths = [
    path.join(ALL_DIR, 'patterns-v2.json'),
    path.join(CRIT_DIR, 'patterns.json'),
  ];
  for (const p of paths) {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
  }
  return null;
}

// ─── Quick classifier ───────────────────────────────────────────────────────

const CRIT_RE = /remote\s*code\s*execution|rce\b|command\s*injection|account\s*takeover|ato\b|ssrf|server.side\s*request|sql\s*injection|sqli\b|authentication\s*bypass|privilege\s*escalation|mass\s*pii|ssti\b|xxe\b/i;

function isInterestingForHunting(r) {
  const t = (r.title || '').toLowerCase();
  return CRIT_RE.test(t) || (r.severity || '').toLowerCase() === 'critical' || (r.bounty || 0) >= 5000;
}

// ─── Noise filter ───────────────────────────────────────────────────────────

const NOISE = new Set(['h1-ctf', 'deptofdefense', 'nodejs-ecosystem']);

// ─── Generate ───────────────────────────────────────────────────────────────

function generate() {
  const corpus = loadCorpus();
  const patterns = loadPatterns();

  if (!corpus) {
    console.error('No corpus found. Run pull-all-hacktivity.cjs first.');
    return null;
  }

  const { reports } = corpus;

  // ─── Fresh disclosures (last 90 days) ────────────────────────────────────

  const cutoff90 = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const cutoff30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const fresh90 = reports
    .filter(r => r.disclosed && r.disclosed >= cutoff90 && !NOISE.has(r.team))
    .sort((a, b) => (b.bounty || 0) - (a.bounty || 0));

  const fresh30 = fresh90.filter(r => r.disclosed >= cutoff30);

  // ─── Top programs ─────────────────────────────────────────────────────────

  const teamAgg = {};
  for (const r of reports) {
    if (!r.team || NOISE.has(r.team)) continue;
    if (!teamAgg[r.team]) teamAgg[r.team] = { name: r.teamName || r.team, count: 0, totalBounty: 0, highestBounty: 0, crits: 0, recent: 0 };
    teamAgg[r.team].count++;
    teamAgg[r.team].totalBounty += (r.bounty || 0);
    if ((r.bounty || 0) > teamAgg[r.team].highestBounty) teamAgg[r.team].highestBounty = r.bounty;
    if ((r.severity || '').toLowerCase() === 'critical') teamAgg[r.team].crits++;
    if (r.disclosed && r.disclosed >= cutoff90) teamAgg[r.team].recent++;
  }

  const topByBounty = Object.entries(teamAgg)
    .filter(([, v]) => v.totalBounty > 0)
    .sort((a, b) => b[1].totalBounty - a[1].totalBounty)
    .slice(0, 15);

  const topByVolume = Object.entries(teamAgg)
    .sort((a, b) => b[1].recent - a[1].recent)
    .slice(0, 10);

  // ─── Severity distribution ────────────────────────────────────────────────

  const sevDist = {};
  for (const r of reports) {
    const s = r.severity || 'unknown';
    sevDist[s] = (sevDist[s] || 0) + 1;
  }

  // ─── Top titles from last 30 days ─────────────────────────────────────────

  const hotTitles = fresh30.slice(0, 12);

  // ─── Pattern of the week (most common title ngram in recent) ──────────────

  function ngrams(title) {
    if (!title) return [];
    const words = title.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3);
    const out = [];
    for (let n = 3; n <= 5; n++) {
      for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(' '));
    }
    return out;
  }

  const ngramCounts = {};
  for (const r of fresh30) {
    for (const g of ngrams(r.title)) {
      ngramCounts[g] = (ngramCounts[g] || 0) + 1;
    }
  }
  const topNgrams = Object.entries(ngramCounts)
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  // ─── Tech alerts ──────────────────────────────────────────────────────────

  const TECH_SIGNALS = {
    'GraphQL': /graphql/i,
    'AI/LLM': /\bllm\b|gpt|chatgpt|openai|claude|bard|gemini|ai\s*model|prompt\s*injection/i,
    'Kubernetes': /kubernetes|k8s/i,
    'OAuth/OIDC': /oauth|oidc|openid/i,
    'JWT': /\bjwt\b/i,
    'WebSocket': /websocket/i,
    'gRPC': /grpc/i,
    'Spring': /spring|actuator/i,
  };

  const techAlerts = [];
  for (const r of fresh30) {
    for (const [tech, re] of Object.entries(TECH_SIGNALS)) {
      if (re.test(r.title || '') && !techAlerts.find(t => t.tech === tech && t.title === r.title)) {
        techAlerts.push({ tech, title: r.title, team: r.teamName || r.team, bounty: r.bounty, url: r.url });
      }
    }
  }

  // ─── Build MEMORY.md ─────────────────────────────────────────────────────

  const lines = [];
  lines.push('# H1 Hacktivity Live Intelligence');
  lines.push('');
  lines.push(`> Auto-generated: ${new Date().toISOString().slice(0, 19)}Z | Corpus: ${reports.length.toLocaleString()} disclosed reports | Fresh (90d): ${fresh90.length} | Fresh (30d): ${fresh30.length}`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 🔥 Hot Right Now (Last 30 Days — Highest Bounty Disclosures)');
  lines.push('');

  for (const r of hotTitles) {
    const bountyStr = r.bounty ? `**$${r.bounty.toLocaleString()}**` : 'no-bounty';
    lines.push(`- ${bountyStr} — ${r.title} — ${r.teamName || r.team} — [H1 #${r.reportNum || '?'}](${r.url}) _${(r.disclosed || '').slice(0, 10)}_`);
  }

  lines.push('');
  lines.push('## 📊 Corpus Stats');
  lines.push('');
  lines.push(`| Severity | Count |`);
  lines.push(`|---|---|`);
  for (const [s, c] of Object.entries(sevDist).sort()) {
    lines.push(`| ${s} | ${c} |`);
  }

  lines.push('');
  lines.push('## 🎯 Top-Paying Programs (All Time Disclosed Bounties)');
  lines.push('');
  lines.push('| Program | Reports | Total Bounty | Highest | Recent (90d) |');
  lines.push('|---|---|---|---|---|');
  for (const [, v] of topByBounty) {
    lines.push(`| ${v.name} | ${v.count} | $${v.totalBounty.toLocaleString()} | $${v.highestBounty.toLocaleString()} | ${v.recent} |`);
  }

  if (topNgrams.length > 0) {
    lines.push('');
    lines.push('## 🔁 Recurring Patterns (Last 30 Days)');
    lines.push('');
    for (const [ngram, count] of topNgrams) {
      lines.push(`- \`${ngram}\` ×${count}`);
    }
  }

  if (techAlerts.length > 0) {
    lines.push('');
    lines.push('## ⚡ Technology-Specific Alerts');
    lines.push('');
    const byTech = {};
    for (const a of techAlerts) {
      (byTech[a.tech] = byTech[a.tech] || []).push(a);
    }
    for (const [tech, alerts] of Object.entries(byTech)) {
      lines.push(`### ${tech} (${alerts.length} recent disclosures)`);
      for (const a of alerts.slice(0, 5)) {
        const b = a.bounty ? `$${a.bounty.toLocaleString()}` : '';
        lines.push(`- ${b} ${a.title} — ${a.team}`);
      }
      lines.push('');
    }
  }

  // ─── Patterns from patterns.json if available ─────────────────────────────

  if (patterns && patterns.classDistribution) {
    lines.push('## 🧩 Vuln Class Distribution (Corpus)');
    lines.push('');
    for (const [cls, count] of Object.entries(patterns.classDistribution).slice(0, 10)) {
      lines.push(`- **${cls}**: ${count}`);
    }
  }

  if (patterns && patterns.topChains) {
    lines.push('');
    lines.push('## ⛓️ Top Attack Chains');
    lines.push('');
    for (const [chain, count] of (patterns.topChains || []).slice(0, 8)) {
      lines.push(`- ${chain}: ${count} reports`);
    }
  }

  if (patterns && patterns.topParams) {
    lines.push('');
    lines.push('## 🔑 Most Exploitable Parameters');
    lines.push('');
    for (const [param, count] of (patterns.topParams || []).slice(0, 15)) {
      lines.push(`- \`${param}\`: ${count} reports`);
    }
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 🎯 Hunting Protocol');
  lines.push('');
  lines.push('1. **Check sibling predictor** before starting a new target: `node scripts/sibling-predict.cjs <program>`');
  lines.push('2. **Mine JS bundles** — GraphQL schemas, API endpoints, hidden params, tokens');
  lines.push('3. **Apply sibling patterns first** — bugs found in similar programs are highest-EV');
  lines.push('4. **Chain everything** — the money is in A→B chains: SSRF→RCE, IDOR→ATO, Open Redirect→ATO');
  lines.push('5. **Refresh corpus weekly**: `node scripts/pull-all-hacktivity.cjs <out> 50 200 recent`');
  lines.push('');
  lines.push('## 📁 Knowledge Files');
  lines.push('');
  lines.push('| File | Contents |');
  lines.push('|---|---|');
  lines.push(`| \`all-reports/patterns-v2.json\` | Full pattern intelligence |`);
  lines.push(`| \`all-reports/parameters.json\` | Ranked vulnerable parameters |`);
  lines.push(`| \`all-reports/chains.json\` | Attack chain patterns with examples |`);
  lines.push(`| \`all-reports/tech-stack.json\` | Tech → vulnerability mapping |`);
  lines.push(`| \`all-reports/PATTERNS-V2.md\` | Human-readable hunting guide |`);
  lines.push(`| \`critical-reports/KB.md\` | Refined critical-only hunting intelligence |`);
  lines.push(`| \`MEMORY.md\` | This file — injected at session start |`);

  return lines.join('\n');
}

// ─── Main ───────────────────────────────────────────────────────────────────

const md = generate();
if (!md) process.exit(1);

fs.writeFileSync(OUT, md);
console.log(`Session brief written: ${OUT} (${md.split('\n').length} lines)`);

// Also write to stdout for verification
if (process.argv.includes('--print')) {
  console.log('\n' + '='.repeat(70));
  console.log(md);
}
