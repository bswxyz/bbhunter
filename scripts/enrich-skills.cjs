#!/usr/bin/env node
/**
 * enrich-skills.cjs — Wire the H1 critical-report KB into every hunt skill.
 *
 * For each ~/.claude/skills/hunt-* SKILL.md that lacks a corpus section,
 * append "2026 Disclosed Pattern Additions" built from
 * targets/_shared/knowledge/critical-reports/KB.md:
 *   - fresh 2026 disclosures matching the skill (still-unpatched attack surface)
 *   - top-3 paid instructive examples from the skill's KB class
 * If the skill maps to no KB class, append a short corpus signal instead
 * (e.g. "0 criticals for CORS in 992 reports — hunt only as a chain step").
 *
 * Idempotent: never rewrites a skill that already carries the marker.
 *
 * Usage: node scripts/enrich-skills.cjs [--dry-run]
 */
const { readFile, writeFile, readdir, access } = require('node:fs/promises');
const { join } = require('node:path');
const { homedir } = require('node:os');

const SKILLS_DIR = join(homedir(), '.claude', 'skills');
const KB_PATH = join(homedir(), '.bugbounty', 'targets/_shared/knowledge/critical-reports/KB.md');
const MARKER = '## 2026 Disclosed Pattern Additions (from H1 critical corpus';
const AUTO_NOTE = '<!-- auto-enriched: node scripts/enrich-skills.cjs -->';

// ─── Skill → KB class + fresh-keyword mapping ────────────────────────────────

const MAPPING = {
  'rce':                 { cls: 'RCE',                    fresh: ['rce', 'remote command', 'remote code', 'command execution'] },
  'ato':                 { cls: 'Account Takeover',       fresh: ['account takeover', 'ato'] },
  'auth-bypass':         { cls: 'Auth Bypass',            fresh: ['authentication bypass', 'auth bypass', 'signature wrapping', 'saml'] },
  'forgot-password':     { cls: 'Account Takeover',       fresh: ['password reset', 'account takeover'] },
  'oauth':               { cls: 'Auth Bypass',            fresh: ['oauth', 'open redirect', 'account takeover'] },
  'mfa-bypass':          { cls: 'Auth Bypass',            fresh: ['mfa', 'authentication bypass', 'otp'] },
  'session':             { cls: 'Auth Bypass',            fresh: ['session', 'account takeover'] },
  'jwt-crypto':          { cls: 'Auth Bypass',            fresh: ['jwt', 'token'] },
  'host-header':         { cls: 'Account Takeover',       fresh: ['host header', 'password reset', 'account takeover'] },
  'sqli':                { cls: 'SQL Injection',          fresh: ['sql injection', 'sqli'] },
  'xss':                 { cls: 'XSS',                    fresh: ['xss', 'stored xss', 'dom xss'] },
  'dom':                 { cls: 'XSS',                    fresh: ['xss', 'dom'] },
  'html-injection':      { cls: 'XSS',                    fresh: ['html injection'] },
  'ssrf':                { cls: 'SSRF',                   fresh: ['ssrf', 'server side request'] },
  'idor':                { cls: 'IDOR / Access Control',  fresh: ['idor', 'access control', 'objectid'] },
  'api-misconfig':       { cls: 'IDOR / Access Control',  fresh: ['graphql', 'api', 'gid'] },
  'file-upload':         { cls: 'File Upload',            fresh: ['file upload', 'upload'] },
  'xxe':                 { cls: 'XXE',                    fresh: ['xxe', 'xml'] },
  'ssti':                { cls: 'SSTI', fresh: ['ssti', 'template injection'], filter: ['template injection', 'ssti'] },
  'business-logic':      { cls: 'Business Logic',         fresh: ['business logic', 'price', 'refund', 'free'] },
  'csrf':                { cls: 'CSRF',                   fresh: ['csrf'] },
  'race-condition':      { cls: 'Race Condition',         fresh: ['race', 'toctou'] },
  'deserialization':     { cls: 'RCE',                    fresh: ['deserial', 'rce'] },
  'source-leak':         { cls: 'Info Disclosure',        fresh: ['token', 'leak', 'credential', 'source'] },
  'ntlm-info':           { cls: 'Info Disclosure',        fresh: ['ntlm', 'leak'] },
  'lfi':                 { cls: 'Info Disclosure',        fresh: ['file read', 'lfi', 'path traversal'] },
  'graphql':             { cls: 'GraphQL',                fresh: ['graphql', 'gid', 'sift'] },
  'saml':                { cls: 'Auth Bypass',            fresh: ['saml', 'signature wrapping', 'xsw'] },
  'nosqli':              { cls: 'SQL Injection',          fresh: ['mongodb', 'objectid', 'nosql'] },
  'cicd':                { cls: 'RCE',                    fresh: ['pull_request_target', 'rce', 'supply chain'] },
  'open-redirect':       { cls: 'Auth Bypass',            fresh: ['open redirect', 'account takeover'] },
  // ── No corpus class: get a corpus-signal line instead of nothing ─────────
  'cors':                null,
  'clickjacking':        null,
  'cache-poison':        null,
  'captcha-bypass':      null,
  'brute-force':         null,
  'http-smuggling':      null,
  'k8s':                 null,
  'cloud-misconfig':     null,
  'grpc':                null,
  'spa-api':             null,
  'shadow-api':          null,
  'subdomain':           null,
  'tls-network':         null,
  'websocket':           null,
  'aspnet':              null,
  'laravel':             null,
  'nextjs':              null,
  'nodejs':              null,
  'springboot':          null,
  'sharepoint':          null,
  'ldap':                null,
  'llm-ai':              null,
  'llm-injection':       null,
  'rag-vector':          null,
  'exceptional-conditions': null,
  'misc':                null,
};

// ─── KB.md parsing ────────────────────────────────────────────────────────────

async function parseKB() {
  const md = await readFile(KB_PATH, 'utf-8');
  const lines = md.split('\n');
  const classes = {};   // name -> [{bounty, title, team, num, url, fresh}]
  classes.__counts = {}; // class name -> total reports (from section headers)
  let current = null;

  for (const line of lines) {
    const clsMatch = line.match(/^### (.+?) \((\d+) total/);
    if (clsMatch) { current = clsMatch[1]; classes[current] = classes[current] || []; classes.__counts[current] = parseInt(clsMatch[2], 10); continue; }

    // Fresh disclosures section (header: ## Freshly Disclosed ...)
    if (line.startsWith('## Freshly')) {
      const freshStart = lines.indexOf(line) + 1;
      for (const fl of lines.slice(freshStart)) {
        if (fl.startsWith('## ')) break;
        const m = fl.match(/^- \*\*([^*]*)\*\* (.+?) — (.+?) — \[(\d+)\]\(([^)]+)\)/);
        if (!m) continue;
        const [_, bounty, title, team, num, url] = m;
        (classes.__fresh = classes.__fresh || []).push({ bounty: bounty.trim(), title: title.trim(), team: team.trim(), num, url, fresh: true });
      }
      break;
    }

    if (!current) continue;
    const m = line.match(/^- \*\*(\$[^*]+)\*\* — (.+?) — (.+?) — \[report (\d+)\]\(([^)]+)\)/);
    if (m) {
      const [_, bounty, title, team, num, url] = m;
      classes[current].push({ bounty: bounty.trim(), title: title.trim(), team: team.trim(), num, url, fresh: false });
    }
  }
  return classes;
}

function matchFresh(freshList, keywords) {
  if (!freshList || !keywords?.length) return [];
  return freshList.filter(f => keywords.some(k => f.title.toLowerCase().includes(k) || f.team.toLowerCase().includes(k)));
}

function buildSection(spec, classes) {
  const fresh = matchFresh(classes.__fresh, spec?.fresh);
  const clsExamples = spec?.cls ? (classes[spec.cls] || []) : [];

  let out = '';
  if (spec?.cls) {
    const clsCount = classes.__counts[spec.cls] ?? (classes[spec.cls] || []).length;
    out += `## 2026 Disclosed Pattern Additions (from H1 critical corpus, Aug 2026)\n\n`;
    out += `${AUTO_NOTE}\n\n`;
    out += `**Corpus:** ${spec.cls} — ${clsCount} of 992 criticals (${clsCount >= 10 ? 'pays' : 'small class — chain to a bigger one for criticals'}).\n\n`;
    if (fresh.length > 0) {
      out += `**Fresh disclosures (still-unpatched siblings likely):**\n\n`;
      for (const f of fresh) {
        out += `- **${f.bounty || 'no-bounty'}** — ${f.title} — ${f.team} ([H1 #${f.num}](${f.url}))\n`;
      }
      out += '\n';
    }
    const top = clsExamples
      .filter(e => e.bounty.startsWith('$'))
      .filter(e => !spec.filter || spec.filter.some(k => e.title.toLowerCase().includes(k)))
      .slice(0, 3);
    if (top.length > 0) {
      out += `**Top-paid instructive examples:**\n\n`;
      for (const e of top) {
        out += `- **${e.bounty}** — ${e.title} — ${e.team} ([H1 #${e.num}](${e.url}))\n`;
      }
      out += '\n';
    }
    out += `Hunt angle: study the ${top[0]?.title || spec.cls} pattern first — replicate the exact mechanism, then\n`;
    out += `apply it to this target's surface. Fresh disclosures are the highest-EV targets: sibling bugs\n`;
    out += `in the same class are still being patched elsewhere.\n`;
  } else {
    out += `## 2026 Disclosed Pattern Additions (from H1 critical corpus, Aug 2026)\n\n`;
    out += `${AUTO_NOTE}\n\n`;
    out += `**Corpus signal (992 criticals): no critical reports for this class.` +
      ` 0/992 criticals paid here — hunt it only as a chain step toward a class that does pay\n` +
      `(RCE 212, Account Takeover 105, SQL Injection 54, XSS 38, SSRF 34, Auth Bypass 24).\n`;
  }
  return out;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const classes = await parseKB();
  const entries = await readdir(SKILLS_DIR, { withFileTypes: true });
  const skills = entries.filter(e => e.isDirectory() && e.name.startsWith('hunt-') && e.name !== 'hunt-dispatch');

  let enriched = 0, skipped = 0, failed = 0;
  for (const dir of skills) {
    const skillPath = join(SKILLS_DIR, dir.name, 'SKILL.md');
    try { await access(skillPath); } catch { failed++; console.log(`  ⚠️  no SKILL.md: ${dir.name}`); continue; }

    const md = await readFile(skillPath, 'utf-8');
    if (md.includes(MARKER)) { skipped++; continue; }

    const spec = MAPPING[dir.name.replace('hunt-', '')];
    if (spec === undefined) { console.log(`  ⚠️  no mapping for ${dir.name} — skipping`); skipped++; continue; }

    const section = buildSection(spec, classes);
    if (dryRun) {
      console.log(`  [dry] ${dir.name} → ${spec?.cls || 'corpus-signal'} (${section.split('\n').length} lines)`);
      continue;
    }
    await writeFile(skillPath, md.trimEnd() + '\n\n' + section);
    enriched++;
    console.log(`  ✅ ${dir.name} ← ${spec?.cls || 'corpus-signal'}`);
  }

  console.log(`\nDone: ${enriched} enriched, ${skipped} skipped (already marked or unmapped), ${failed} no SKILL.md${dryRun ? ' (dry run)' : ''}`);
}

main().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
