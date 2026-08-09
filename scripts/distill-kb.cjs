#!/usr/bin/env node
// Distill raw H1 report corpus (JSONL) into a pattern knowledge base.
// Outputs:
//   patterns.json  — machine-readable: classes, top programs, recurring title patterns
//   PATTERNS.md    — human-readable guide injected at session start
// Usage: node distill-kb.cjs <raw.jsonl> <outdir>
const fs = require('fs');
const path = require('path');

// ─── Vuln-class classifier: keyword -> class ────────────────────────────────
const CLASSIFIER = [
  { cls: 'RCE',              kw: ['remote code execution', 'rce', 'command injection', 'code execution', 'deserialization', 'serialization'] },
  { cls: 'SSRF',             kw: ['ssrf', 'server-side request', 'metadata', '169.254', 'internal network'] },
  { cls: 'Account Takeover', kw: ['account takeover', 'ato', 'takeover', 'session fixation', 'session hijack', 'steal session', 'forgot password', 'password reset', 'password change', 'reset password'] },
  { cls: 'Auth Bypass',      kw: ['authentication bypass', 'auth bypass', 'bypass authentication', 'login bypass', '2fa bypass', 'mfa bypass', 'otp bypass', 'oauth', 'jwt', 'saml', 'sso'] },
  { cls: 'Privilege Escalation', kw: ['privilege escalation', 'privesc', 'privilege escalation', 'escalation', 'admin access', 'becoming admin'] },
  { cls: 'IDOR / Access Control', kw: ['idor', 'insecure direct object', 'access control', 'authorization bypass', 'unauthorized access', 'accessing other', 'another user', 'horizontal'] },
  { cls: 'SQL Injection',    kw: ['sql injection', 'sqli', 'blind sql', 'sql'] },
  { cls: 'XSS',              kw: ['xss', 'cross-site script', 'stored xss', 'reflected xss'] },
  { cls: 'Race Condition',   kw: ['race condition', 'race', 'concurrency', 'toctou'] },
  { cls: 'Business Logic',   kw: ['business logic', 'logic flaw', 'logic bug', 'payment bypass', 'free', 'coupon', 'price', 'discount', 'refund', 'fraud'] },
  { cls: 'File Upload',      kw: ['file upload', 'upload', 'polyglot'] },
  { cls: 'XXE',              kw: ['xxe', 'xml external entity'] },
  { cls: 'SSTI',             kw: ['ssti', 'template injection', 'template'] },
  { cls: 'GraphQL',          kw: ['graphql'] },
  { cls: 'Info Disclosure',  kw: ['information disclosure', 'info leak', 'pii', 'sensitive data', 'data leak', 'exposure', 'source code'] },
  { cls: 'CSRF',             kw: ['csrf', 'cross-site request'] },
];

function classify(title) {
  const t = (title || '').toLowerCase();
  for (const { cls, kw } of CLASSIFIER) {
    if (kw.some(k => t.includes(k))) return cls;
  }
  return 'Other';
}

// ─── Token extraction: recurring payload-ish substrings in titles ──────────
const TOKEN_RE = /(password\s*reset|redirect_?uri|forgot\s*password|jwt|oauth|metadata|graphql|websocket|webhook|preview|import|export|upload|download|api[_-]?v\d|captcha|2fa|mfa|otp|pin|invite|team|admin|token|session|cookie|csrf|race|timing|chaining|regex|rege[xs]|dom\s*clobber|prototype|pollution|deserial|serialize)/gi;

function tokens(title) {
  return (title.match(TOKEN_RE) || []).map(t => t.toLowerCase()).filter(Boolean);
}

// ─── Main ───────────────────────────────────────────────────────────────────
const RAW = process.argv[2];
const OUTDIR = process.argv[3];
if (!RAW || !OUTDIR) { console.error('Usage: node distill-kb.cjs <raw.jsonl> <outdir>'); process.exit(1); }
fs.mkdirSync(OUTDIR, { recursive: true });

const lines = fs.readFileSync(RAW, 'utf-8').trim().split('\n').filter(Boolean);
const reports = lines.map(l => JSON.parse(l));

// Dedupe by report id (keep first)
const seen = new Set();
const unique = [];
for (const r of reports) {
  if (!r.id || seen.has(r.id)) continue;
  seen.add(r.id);
  unique.push(r);
}

// Classify
const byClass = {};
const byTeam = {};
const tokenCounts = {};
for (const r of unique) {
  const cls = classify(r.title);
  (byClass[cls] = byClass[cls] || []).push(r);
  (byTeam[r.team] = byTeam[r.team] || []).push(r);
  for (const t of tokens(r.title)) tokenCounts[t] = (tokenCounts[t] || 0) + 1;
}

// Per-class pattern extraction: recurring title fragments
function ngrams(title) {
  const words = title.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3);
  const out = [];
  for (let n = 3; n <= 5; n++) {
    for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(' '));
  }
  return out;
}
const classPatterns = {};
for (const [cls, rs] of Object.entries(byClass)) {
  const counts = {};
  for (const r of rs) for (const g of ngrams(r.title)) counts[g] = (counts[g] || 0) + 1;
  classPatterns[cls] = Object.entries(counts).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 15);
}

const out = {
  generated: new Date().toISOString(),
  totalRaw: lines.length,
  unique: unique.length,
  classes: Object.fromEntries(
    Object.entries(byClass)
      .map(([cls, rs]) => [cls, { count: rs.length, topTeams: topTeams(rs), titlePatterns: classPatterns[cls] }])
      .sort((a, b) => b[1].count - a[1].count)
  ),
  topTeams: topTeams(unique).slice(0, 25),
  recurringTokens: Object.entries(tokenCounts).sort((a, b) => b[1] - a[1]).slice(0, 40),
};
fs.writeFileSync(path.join(OUTDIR, 'patterns.json'), JSON.stringify(out, null, 2));

// ─── Markdown guide ─────────────────────────────────────────────────────────
const md = [];
md.push('# Critical Report Pattern KB — HackerOne Disclosed');
md.push('');
md.push(`**Corpus:** ${out.totalRaw} raw rows → ${out.unique} unique disclosed critical reports. Generated ${out.generated.slice(0, 10)}.`);
md.push('');
md.push('## Class Distribution');
md.push('');
md.push('| Class | Reports | Top programs |');
md.push('|---|---|---|');
for (const [cls, v] of Object.entries(out.classes)) {
  const teams = v.topTeams.slice(0, 4).map(t => `${t[0]}(${t[1]})`).join(', ');
  md.push(`| ${cls} | ${v.count} | ${teams || '—'} |`);
}
md.push('');
md.push('## Recurring Title Patterns (ngrams — copy-paste signal)');
md.push('');
for (const [cls, v] of Object.entries(out.classes)) {
  if (!v.titlePatterns.length) continue;
  md.push(`### ${cls}`);
  md.push('');
  for (const [g, c] of v.titlePatterns) md.push(`- \`${g}\` ×${c}`);
  md.push('');
}
md.push('## Top Programs');
md.push('');
for (const [t, c] of out.topTeams) md.push(`- ${t}: ${c} criticals`);
md.push('');
fs.writeFileSync(path.join(OUTDIR, 'PATTERNS.md'), md.join('\n'));
console.log(`Distilled ${out.unique} unique reports into ${OUTDIR}`);
console.log(`Classes: ${Object.keys(out.classes).join(', ')}`);

function topTeams(reports, n = 10) {
  const m = {};
  for (const r of reports) if (r.team) m[r.team] = (m[r.team] || 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n);
}
