#!/usr/bin/env node
// Refine distilled KB: per-class instructive examples, root-cause signals, noise filtering.
// Usage: node refine-kb.cjs <kb-dir>
const fs = require('fs');
const path = require('path');

const DIR = process.argv[2] || 'targets/_shared/knowledge/critical-reports';
const RAW = path.join(DIR, 'raw-corpus.jsonl');
const PATTERNS = path.join(DIR, 'patterns.json');

const reports = fs.readFileSync(RAW, 'utf-8').trim().split('\n').filter(Boolean).map(JSON.parse);
const kb = JSON.parse(fs.readFileSync(PATTERNS, 'utf-8'));

// Programs that inflate stats without real payout value
const NOISE = new Set(['h1-ctf', 'deptofdefense', 'nodejs-ecosystem']);
const noiseCount = reports.filter(r => NOISE.has(r.team)).length;
const commercial = reports.filter(r => !NOISE.has(r.team));

// CWE -> root cause signal bucket
const CWE_MAP = {
  'Improper Authentication': 'auth', 'Authentication': 'auth',
  'Access Control': 'access-control', 'Authorization': 'access-control',
  'Injection': 'injection', 'Code Injection': 'injection', 'Command Injection': 'injection', 'SQL Injection': 'injection',
  'Deserialization': 'deserialization', 'Unsafe Deserialization': 'deserialization',
  'XML External Entity': 'xxe', 'SSRF': 'ssrf', 'Server-Side Request Forgery': 'ssrf',
  'Cross-Site Scripting': 'xss', 'XSS': 'xss',
  'Cryptographic Issues': 'crypto', 'CWE-287': 'auth',
  'Race Condition': 'race', 'Improper Handling of Exceptional Conditions': 'exceptional',
  'Path Traversal': 'path-traversal', 'Improper Limitation of a Pathname': 'path-traversal',
  'Resource Exhaustion': 'dos', 'Buffer Overflow': 'memory', 'Out-of-bounds': 'memory',
  'Improper Input Validation': 'input-validation', 'Input Validation': 'input-validation',
  'Security Misconfiguration': 'misconfig', 'Improper Neutralization': 'injection',
  'Information Exposure': 'info-leak', 'Sensitive Data Exposure': 'info-leak',
  'Open Redirect': 'open-redirect', 'URL Redirection': 'open-redirect',
};

const md = [];
md.push('# Critical Pattern KB — Refined Hunting Intelligence');
md.push('');
md.push(`**Corpus:** 992 unique critical disclosed reports. **Noise** (CTF challenges, DoD, npm-ecosystem — low bounty value): ${noiseCount}. **Commercial-relevant:** ${commercial.length}.`);
md.push('');

// ─── 1. Per-class instructive examples ────────────────────────────────────
md.push('## Per-Class Instructive Examples (real programs, real bounties)');
md.push('');
for (const [cls, v] of Object.entries(kb.classes)) {
  const rs = reports.filter(r => kb.classify ? true : r.severity === 'Critical' && r.title && !NOISE.has(r.team) && matchesClass(r, cls, kb));
  if (!rs.length) continue;
  const sorted = rs.sort((a, b) => (b.bounty || 0) - (a.bounty || 0)).slice(0, 5);
  md.push(`### ${cls} (${v.count} total, ${rs.length} commercial)`);
  md.push('');
  for (const r of sorted) {
    md.push(`- **${r.bounty ? '$' + r.bounty.toLocaleString() : 'no-bounty'}** — ${r.title} — ${r.teamName || r.team} — [report ${r.url ? r.url.split('/').pop() : '?'}](${r.url}) (${r.disclosed})`);
  }
  md.push('');
}

// ─── 2. Root cause signal ranking (CWE buckets across commercial) ─────────
md.push('## Root-Cause Signals (CWE buckets, commercial only)');
md.push('');
const cweBuckets = {};
for (const r of commercial) {
  const cwe = r.cwe || '';
  let bucket = 'other';
  for (const [k, b] of Object.entries(CWE_MAP)) if (cwe.includes(k)) { bucket = b; break; }
  cweBuckets[bucket] = (cweBuckets[bucket] || 0) + 1;
}
for (const [b, c] of Object.entries(cweBuckets).sort((a, b) => b[1] - a[1])) {
  md.push(`- **${b}**: ${c}`);
}
md.push('');

// ─── 3. What criticals look like per team size / asset ────────────────────
md.push('## Where Criticals Cluster (commercial, top 15 programs)');
md.push('');
const teamCounts = {};
for (const r of commercial) teamCounts[r.team] = (teamCounts[r.team] || 0) + 1;
for (const [t, c] of Object.entries(teamCounts).sort((a, b) => b[1] - a[1]).slice(0, 15)) {
  md.push(`- **${t}**: ${c} criticals`);
}
md.push('');

// ─── 4. Recently disclosed (last 90 days) — fresh hunting targets ─────────
const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
const recent = reports.filter(r => r.disclosed >= cutoff).sort((a, b) => (b.bounty || 0) - (a.bounty || 0)).slice(0, 12);
md.push(`## Freshly Disclosed (since ${cutoff}) — likely still unpatched siblings elsewhere`);
md.push('');
for (const r of recent) {
  if (NOISE.has(r.team)) continue;
  md.push(`- **${r.bounty ? '$' + r.bounty.toLocaleString() : ''}** ${r.title} — ${r.teamName || r.team} — [${r.url ? r.url.split('/').pop() : ''}](${r.url})`);
}
md.push('');

fs.writeFileSync(path.join(DIR, 'KB.md'), md.join('\n'));
console.log(`Refined KB written: ${path.join(DIR, 'KB.md')} (${md.length} lines)`);

function matchesClass(r, cls, kb) {
  // reuse the same classifier by scoring title keywords
  const t = (r.title || '').toLowerCase();
  const rules = {
    'RCE': /rce|remote code execution|command injection|deserialization|code execution/,
    'Account Takeover': /account takeover|ato|session|takeover/,
    'SQL Injection': /sql|sqli/,
    'XSS': /xss|cross-site/,
    'SSRF': /ssrf|server-side request/,
    'Auth Bypass': /auth|bypass|saml|oauth|jwt|2fa|otp/,
    'IDOR / Access Control': /idor|access control|unauthorized/,
    'Info Disclosure': /information disclosure|sensitive data|exposure|leak/,
    'File Upload': /upload|arbitrary file/,
    'Privilege Escalation': /privilege escalation|escalation|become admin/,
    'XXE': /xxe|xml/,
    'Business Logic': /business logic|payment|refund|logic/,
    'CSRF': /csrf/,
    'SSTI': /ssti|template/,
    'Race Condition': /race/,
    'GraphQL': /graphql/,
    'Other': /.*/,
  };
  return rules[cls]?.test(t) ?? true;
}
