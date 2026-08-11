/**
 * kb.js — Corpus-driven prompt crafting. Turns the mined H1 intelligence
 * (patterns-v2 / chains / parameters) into a per-surface hunting brief so each
 * agent knows what actually paid on similar programs: the real vulnerable params,
 * the A→B chains, disclosed examples with bounties, and how often the class needed
 * a bypass. Previously the agent got a single one-line kbClassHint; now it gets
 * the evidence.
 */

import { join } from 'node:path';
import { homedir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const KB_DIR = join(process.env.BB_DIR || join(homedir(), '.bugbounty'),
  'targets', '_shared', 'knowledge', 'all-reports');

// Surface name → vuln class (keys match patterns-v2.json). Mirrors the loop's
// kbClassHint map but returns the class so we can pull the full record.
const SURFACE_CLASS = [
  [/auth|login|sso|saml|oauth|reset|password|otp|mfa|session|token|identity|account/, 'Account Takeover'],
  [/idor|access|permission|role|tenant|isolation|authoriz/, 'IDOR / Access Control'],
  [/api|endpoint|rest|rpc|graphql/, 'IDOR / Access Control'],
  [/inject|query|search|sql|nosql/, 'SQL Injection'],
  [/upload|file|attachment/, 'File Upload'],
  [/render|template|mail|email|report/, 'SSTI'],
  [/xss|markup|html|dom/, 'XSS'],
  [/ssrf|fetch|proxy|callback|webhook|url/, 'SSRF'],
  [/deser|serial|rce|exec|command|build|ci|cd|cloud|infra/, 'RCE'],
  [/xml|xxe/, 'XXE'],
  [/csrf/, 'CSRF'],
  [/logic|payment|price|order|checkout|refund|coupon/, 'Business Logic'],
  [/race|concurren|toctou/, 'Race Condition'],
  [/lfi|traversal|path|include|static|source/, 'LFI / Path Traversal'],
  [/redirect/, 'Open Redirect'],
  [/smuggl/, 'HTTP Smuggling'],
];

// Class → regex to spot class-relevant parameters in their example titles.
const CLASS_SIGNAL = {
  'RCE': /rce|remote code|command inj|deserial/i,
  'SSRF': /ssrf|server.side request/i,
  'Account Takeover': /account takeover|ato|password reset|session/i,
  'Auth Bypass': /auth.*bypass|login bypass|2fa|otp/i,
  'IDOR / Access Control': /idor|access control|unauthor|insecure direct/i,
  'SQL Injection': /sql/i,
  'XSS': /xss|cross.site script/i,
  'File Upload': /upload|file/i,
  'SSTI': /ssti|template inj/i,
  'XXE': /xxe|xml external/i,
  'LFI / Path Traversal': /lfi|path traversal|file read|inclusion/i,
  'Business Logic': /logic|price|payment|coupon|refund/i,
  'Race Condition': /race|toctou|concurren/i,
};

let _kb = null;
async function loadKB() {
  if (_kb) return _kb;
  const read = async (f) => {
    const p = join(KB_DIR, f);
    if (!existsSync(p)) return null;
    try { return JSON.parse(await readFile(p, 'utf-8')); } catch { return null; }
  };
  _kb = {
    patterns: await read('patterns-v2.json'),
    chains: await read('chains.json'),
    params: await read('parameters.json'),
  };
  return _kb;
}

export function classForSurface(surfaceName) {
  const s = String(surfaceName).toLowerCase();
  const m = SURFACE_CLASS.find(([re]) => re.test(s));
  return m ? m[1] : null;
}

/**
 * Build the enrichment record for a surface. Returns null when the KB is absent
 * or no class matches — never blocks the run.
 */
export async function enrichSurface(surfaceName) {
  const cls = classForSurface(surfaceName);
  if (!cls) return null;
  const kb = await loadKB();
  if (!kb || !kb.patterns) return null;
  const P = kb.patterns;

  const count = P.classDistribution?.[cls] || 0;

  // Real disclosed examples for this class (highest bounty first)
  const examples = (P.classExamples?.[cls] || [])
    .slice()
    .sort((a, b) => (b.bounty || 0) - (a.bounty || 0))
    .slice(0, 3)
    .map(e => ({ title: e.title, bounty: e.bounty || 0, team: e.team, url: e.url }));

  // Chains where this class is the entry point (A → B)
  const chainSrc = (kb.chains?.chains || P.topChains || []);
  const chains = chainSrc
    .filter(c => (c.pattern || '').toLowerCase().startsWith(cls.toLowerCase()))
    .slice(0, 3)
    .map(c => ({ pattern: c.pattern, count: c.count, topBounty: Math.max(0, ...((c.examples || []).map(e => e.bounty || 0))) }));

  // Class-relevant parameters. Prefer parameters.json's object form
  // ({parameter,count,exampleTitles}) — it carries the titles the class filter
  // needs. patterns-v2 stores tuples (["code",100]); normalize either shape.
  const norm = (p) => Array.isArray(p)
    ? { parameter: p[0], count: p[1], exampleTitles: [] }
    : { parameter: p.parameter, count: p.count, exampleTitles: p.exampleTitles || [] };
  const allParams = (kb.params?.topParams || P.topParams || []).map(norm);
  const sig = CLASS_SIGNAL[cls];
  let params = sig ? allParams.filter(p => p.exampleTitles.some(t => sig.test(t))).slice(0, 6) : [];
  if (params.length < 3) params = allParams.slice(0, 6);
  params = params.map(p => ({ parameter: p.parameter, count: p.count }));

  const bypass = P.bypassByClass?.[cls] || null;

  return { class: cls, count, examples, chains, params, bypass };
}

/** Format an enrichment record into a prompt block. Accepts null → ''. */
export function renderKBBlock(enrich) {
  if (!enrich) return '';
  const lines = [];
  lines.push(`═══ CORPUS INTELLIGENCE — ${enrich.class} (${enrich.count} disclosed reports) ═══`);
  if (enrich.params.length) {
    lines.push(`High-signal parameters (paid across programs): ${enrich.params.map(p => `${p.parameter}(${p.count})`).join(', ')}`);
  }
  if (enrich.chains.length) {
    lines.push(`Known escalation chains from this class — try to chain upward:`);
    for (const c of enrich.chains) lines.push(`  • ${c.pattern}${c.topBounty ? ` (top $${c.topBounty.toLocaleString()})` : ''} — seen ${c.count}x`);
  }
  if (enrich.bypass && enrich.bypass.rate) {
    lines.push(`WAF/filter bypass was needed in ${enrich.bypass.rate} of these — expect a filter; plan a bypass.`);
  }
  if (enrich.examples.length) {
    lines.push(`Real disclosed examples on similar programs (study the pattern, don't copy blindly):`);
    for (const e of enrich.examples) lines.push(`  • [$${(e.bounty||0).toLocaleString()}] ${(e.title||'').slice(0,80)} — ${e.url||''}`);
  }
  return lines.join('\n');
}
