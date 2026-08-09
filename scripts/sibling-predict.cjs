#!/usr/bin/env node
/**
 * sibling-predict.cjs — Cross-program vulnerability predictor.
 *
 * Given a program handle (or program type), predicts which vulnerability classes
 * are most likely to exist based on sibling programs in the H1 disclosed corpus.
 *
 * Usage:
 *   node scripts/sibling-predict.cjs <program-or-type> [--top N] [--json]
 *   node scripts/sibling-predict.cjs snapchat
 *   node scripts/sibling-predict.cjs "social media" --type
 *   node scripts/sibling-predict.cjs shopify --top 10 --json
 *
 * Reads from: targets/_shared/knowledge/all-reports/patterns-v2.json
 *              (falls back to critical-reports/raw-corpus.jsonl)
 */
const fs = require('fs');
const path = require('path');

const KB_BASE = path.join(require('os').homedir(), '.bugbounty', 'targets', '_shared', 'knowledge');

// ─── Program type taxonomy ──────────────────────────────────────────────────

const PROGRAM_TYPES = {
  'social media': ['snapchat', 'tiktok', 'twitter', 'x', 'linkedin', 'facebook', 'meta', 'instagram', 'reddit', 'pinterest', 'discord', 'telegram', 'slack', 'wechat', 'line', 'kakao'],
  'fintech / payments': ['paypal', 'stripe', 'square', 'coinbase', 'blockchain', 'binance', 'kraken', 'robinhood', 'revolut', 'wise', 'transferwise', 'affirm', 'plaid', 'venmo', 'shopify'],
  'e-commerce / marketplace': ['shopify', 'mercari', 'zomato', 'swiggy', 'uber', 'doordash', 'grubhub', 'airbnb', 'etsy', 'ebay', 'alibaba', 'flipkart', 'rakuten'],
  'devtools / SaaS': ['gitlab', 'github', 'bitbucket', 'atlassian', 'jira', 'confluence', 'elastic', 'datadog', 'sentry', 'vercel', 'netlify', 'heroku', 'docker', 'hackerone'],
  'gaming': ['valve', 'steam', 'roblox', 'epic', 'unity', 'riot', 'blizzard', 'nintendo', 'sony', 'xbox', 'mojang', 'supercell', 'niantic'],
  'crypto / web3': ['coinbase', 'blockchain', 'monero', 'ethereum', 'solana', 'polygon', 'avalanche', 'uniswap', 'opensea', 'metamask', 'trust', 'wallet', 'cosmos', 'kraken', 'binance'],
  'enterprise SaaS': ['salesforce', 'zendesk', 'hubspot', 'intercom', 'notion', 'asana', 'figma', 'canva', 'monday', 'dropbox', 'box', 'zoom', 'twilio', 'sendgrid'],
  'telecom / ISP': ['verizon', 'att', 't-mobile', 'vodafone', 'orange', 'telefonica'],
  'automotive / IoT': ['tesla', 'bmw', 'mercedes', 'ford', 'gm', 'rivian', 'lucid'],
  'government': ['deptofdefense', 'gsa', 'nasa', 'darpa'],
};

function findType(query) {
  const q = query.toLowerCase();
  for (const [type, programs] of Object.entries(PROGRAM_TYPES)) {
    if (q === type.toLowerCase()) return { type, programs };
    for (const p of programs) {
      if (q === p.toLowerCase() || q.includes(p.toLowerCase())) return { type, programs: programs.filter(x => x !== q), match: p };
    }
  }
  return null;
}

// ─── Data loading ───────────────────────────────────────────────────────────

function loadCorpus() {
  // Try v2 patterns first
  const patternsPath = path.join(KB_BASE, 'all-reports', 'patterns-v2.json');
  if (fs.existsSync(patternsPath)) {
    const p = JSON.parse(fs.readFileSync(patternsPath, 'utf-8'));
    return { source: 'patterns-v2', data: p };
  }

  // Fall back to critical raw corpus
  const rawPath = path.join(KB_BASE, 'critical-reports', 'raw-corpus.jsonl');
  if (!fs.existsSync(rawPath)) return null;

  const raw = fs.readFileSync(rawPath, 'utf-8').trim().split('\n').filter(Boolean).map(JSON.parse);

  // Classify on the fly
  const { classify, detectTech, detectChains } = require('./mine-patterns-v2.cjs'); // won't work, inline instead

  return { source: 'critical-raw', data: raw };
}

// ─── Classification (inline — same signals as mine-patterns-v2) ─────────────

const CLASSIFIER = [
  { cls: 'RCE', re: /remote\s*code\s*execution|rce\b|command\s*injection|code\s*execution|deserialization|prototype\s*pollution.*exec/i },
  { cls: 'SSRF', re: /ssrf|server.side\s*request|169\.254|metadata\s*endpoint|internal\s*network/i },
  { cls: 'Account Takeover', re: /account\s*takeover|ato\b|password\s*reset|session\s*fixation|session\s*hijack|takeover.*account|email\s*verification\s*bypass/i },
  { cls: 'Auth Bypass', re: /authentication\s*bypass|auth\s*bypass|login\s*bypass|2fa\s*bypass|mfa\s*bypass|otp\s*bypass|oauth.*bypass|saml.*bypass|jwt/i },
  { cls: 'Privilege Escalation', re: /privilege\s*escalation|privesc|admin\s*access|become\s*admin|role\s*escalation|impersonat/i },
  { cls: 'IDOR / Access Control', re: /idor\b|insecure\s*direct\s*object|access\s*control|authorization\s*bypass|unauthorized\s*access|cross.tenant/i },
  { cls: 'SQL Injection', re: /sql\s*injection|sqli\b|blind\s*sql|nosql\s*injection|mongodb\s*injection/i },
  { cls: 'XSS', re: /\bxss\b|cross.site\s*script|stored\s*xss|reflected\s*xss|dom\s*xss|blind\s*xss/i },
  { cls: 'Race Condition', re: /race\s*condition|race.*concurrent|toctou|double\s*spend|parallel\s*request.*bypass/i },
  { cls: 'Business Logic', re: /business\s*logic|logic\s*flaw|payment\s*bypass|price\s*manipulation|free\s*subscription|coupon.*abuse/i },
  { cls: 'File Upload', re: /file\s*upload|upload\s*bypass|arbitrary\s*file\s*upload|unrestricted\s*file/i },
  { cls: 'XXE', re: /xxe\b|xml\s*external\s*entity/i },
  { cls: 'SSTI', re: /ssti\b|server.side\s*template\s*injection|template\s*injection/i },
  { cls: 'GraphQL', re: /graphql.*introspection|graphql.*injection|graphql.*bypass|graphql.*idor/i },
  { cls: 'Info Disclosure', re: /information\s*disclosure|info\s*leak|sensitive\s*data|data\s*leak|token\s*exposure|source\s*code\s*disclosure/i },
  { cls: 'CSRF', re: /csrf\b|cross.site\s*request\s*forgery/i },
  { cls: 'LFI / Path Traversal', re: /local\s*file\s*inclusion|lfi\b|path\s*traversal|directory\s*traversal|arbitrary\s*file\s*read/i },
  { cls: 'Open Redirect', re: /open\s*redirect|url\s*redirection/i },
  { cls: 'HTTP Smuggling', re: /http\s*request\s*smuggling|http\s*smuggling|cl\.te|te\.cl/i },
];

function classifyTitle(title) {
  if (!title) return 'Other';
  for (const { cls, re } of CLASSIFIER) {
    if (re.test(title)) return cls;
  }
  return 'Other';
}

// ─── Main ───────────────────────────────────────────────────────────────────

function loadAndBuildProfiles() {
  // Try to load raw corpus from either knowledge dir
  let rawPath = path.join(KB_BASE, 'all-reports', 'raw-corpus.jsonl');
  if (!fs.existsSync(rawPath)) {
    rawPath = path.join(KB_BASE, 'critical-reports', 'raw-corpus.jsonl');
  }
  if (!fs.existsSync(rawPath)) {
    console.error('No corpus found. Run pull-all-hacktivity.cjs first.');
    process.exit(1);
  }

  const lines = fs.readFileSync(rawPath, 'utf-8').trim().split('\n').filter(Boolean);
  const reports = lines.map(l => JSON.parse(l));

  // Build per-program vuln profiles
  const programProfiles = {};  // team -> { class: normalizedWeight }
  const programExamples = {};  // team -> { class: [titles] }
  const programMeta = {};      // team -> { name, totalReports, totalBounty, topBounty }

  for (const r of reports) {
    const team = r.team;
    if (!team) continue;
    const cls = classifyTitle(r.title);

    if (!programProfiles[team]) {
      programProfiles[team] = {};
      programExamples[team] = {};
      programMeta[team] = { name: r.teamName || team, totalReports: 0, totalBounty: 0, highestBounty: 0, severities: {} };
    }
    programProfiles[team][cls] = (programProfiles[team][cls] || 0) + 1;
    programMeta[team].totalReports++;
    programMeta[team].totalBounty += (r.bounty || 0);
    if ((r.bounty || 0) > programMeta[team].highestBounty) programMeta[team].highestBounty = r.bounty;
    programMeta[team].severities[r.severity] = (programMeta[team].severities[r.severity] || 0) + 1;

    if (!programExamples[team][cls]) programExamples[team][cls] = [];
    if (programExamples[team][cls].length < 5) {
      programExamples[team][cls].push({
        title: r.title,
        bounty: r.bounty,
        severity: r.severity,
        url: r.url,
        disclosed: r.disclosed,
      });
    }
  }

  // Normalize profiles
  for (const [team, profile] of Object.entries(programProfiles)) {
    const total = Object.values(profile).reduce((a, b) => a + b, 0);
    for (const cls of Object.keys(profile)) {
      profile[cls] = profile[cls] / total;
    }
  }

  return { programProfiles, programExamples, programMeta, reports };
}

// ─── Similarity computation ─────────────────────────────────────────────────

function cosineSimilarity(p1, p2) {
  const all = new Set([...Object.keys(p1), ...Object.keys(p2)]);
  let dot = 0, mag1 = 0, mag2 = 0;
  for (const k of all) {
    const a = p1[k] || 0, b = p2[k] || 0;
    dot += a * b;
    mag1 += a * a;
    mag2 += b * b;
  }
  return mag1 > 0 && mag2 > 0 ? dot / (Math.sqrt(mag1) * Math.sqrt(mag2)) : 0;
}

function aggregateTypeProfile(programs, programProfiles) {
  // Average the normalized profiles of all programs of this type
  const agg = {};
  let count = 0;
  for (const p of programs) {
    const profile = programProfiles[p];
    if (!profile) continue;
    count++;
    for (const [cls, weight] of Object.entries(profile)) {
      agg[cls] = (agg[cls] || 0) + weight;
    }
  }
  // Normalize
  const total = Object.values(agg).reduce((a, b) => a + b, 0);
  if (total > 0) for (const cls of Object.keys(agg)) agg[cls] /= total;
  return { profile: agg, programsFound: count };
}

// ─── Predict ────────────────────────────────────────────────────────────────

function predict(target, programProfiles, programExamples, programMeta, topN = 10) {
  let profile, siblings, source;

  // Try exact match first
  if (programProfiles[target]) {
    profile = programProfiles[target];
    source = `exact match: ${target}`;
  }

  // Try type-based aggregation
  if (!profile) {
    const typeInfo = findType(target);
    if (typeInfo) {
      const agg = aggregateTypeProfile(typeInfo.programs, programProfiles);
      if (agg.programsFound > 0) {
        profile = agg.profile;
        source = `type aggregate: "${typeInfo.type}" (${agg.programsFound} programs)`;
        if (typeInfo.match) target = typeInfo.match;
      }
    }
  }

  if (!profile) {
    console.error(`Unknown program/type: "${target}". Try one of:`);
    console.error(`  Known programs: ${Object.keys(programProfiles).filter(t => (programMeta[t]?.totalReports || 0) >= 3).slice(0, 20).join(', ')}`);
    console.error(`  Types: ${Object.keys(PROGRAM_TYPES).join(', ')}`);
    process.exit(1);
  }

  // Find sibling programs
  const scores = [];
  for (const [team, p] of Object.entries(programProfiles)) {
    if (team === target) continue;
    if ((programMeta[team]?.totalReports || 0) < 2) continue;
    const score = cosineSimilarity(profile, p);
    if (score > 0.3) scores.push([team, score]);
  }
  siblings = scores.sort((a, b) => b[1] - a[1]).slice(0, 15);

  // Rank vuln classes by predicted likelihood (weighted by sibling frequency)
  const classScores = {};
  for (const [cls, weight] of Object.entries(profile)) {
    classScores[cls] = { ownWeight: weight, siblingCount: 0, total: weight };
  }

  // Augment with sibling class frequencies
  for (const [sibTeam, simScore] of siblings) {
    const sibProfile = programProfiles[sibTeam];
    if (!sibProfile) continue;
    for (const [cls, weight] of Object.entries(sibProfile)) {
      if (!classScores[cls]) classScores[cls] = { ownWeight: 0, siblingCount: 0, total: 0 };
      classScores[cls].siblingCount++;
      classScores[cls].total += weight * simScore;
    }
  }

  // Sort by total score
  const ranked = Object.entries(classScores)
    .map(([cls, s]) => ({
      class: cls,
      confidence: Math.min(100, Math.round(s.total / (1 + siblings.length) * 100)),
      ownFrequency: (s.ownWeight * 100).toFixed(1) + '%',
      siblingCount: s.siblingCount,
    }))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, topN);

  // Get concrete examples from siblings
  const siblingExamples = [];
  for (const [sibTeam, score] of siblings.slice(0, 8)) {
    const examples = programExamples[sibTeam] || {};
    const top = Object.entries(examples)
      .sort((a, b) => {
        const aMax = Math.max(...a[1].map(e => e.bounty || 0));
        const bMax = Math.max(...b[1].map(e => e.bounty || 0));
        return bMax - aMax;
      })
      .slice(0, 3);
    siblingExamples.push({
      team: sibTeam,
      name: programMeta[sibTeam]?.name || sibTeam,
      similarity: (score * 100).toFixed(1) + '%',
      totalReports: programMeta[sibTeam]?.totalReports || 0,
      highestBounty: programMeta[sibTeam]?.highestBounty || 0,
      topVulns: top.map(([cls, exs]) => ({
        class: cls,
        example: exs[0]?.title || '',
        bounty: exs[0]?.bounty || 0,
        url: exs[0]?.url || '',
      })),
    });
  }

  return { target, source, ranked, siblings: siblingExamples };
}

// ─── CLI ────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const topIdx = args.indexOf('--top');
const topN = topIdx >= 0 ? parseInt(args[topIdx + 1] || '10', 10) : 10;
const query = args.filter(a => !a.startsWith('--') && a !== String(args[topIdx + 1])).join(' ');

if (!query) {
  console.error('Usage: node scripts/sibling-predict.cjs <program-or-type> [--top N] [--json]');
  console.error('  node scripts/sibling-predict.cjs snapchat');
  console.error('  node scripts/sibling-predict.cjs "social media"');
  console.error('  node scripts/sibling-predict.cjs shopify --top 10 --json');
  process.exit(1);
}

const { programProfiles, programExamples, programMeta, reports } = loadAndBuildProfiles();
const result = predict(query.toLowerCase(), programProfiles, programExamples, programMeta, topN);

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`\n╔══════════════════════════════════════════════════════════╗`);
  console.log(`║  SIBLING PREDICTOR — ${result.target.toUpperCase()} ${' '.repeat(Math.max(0, 33 - result.target.length))}║`);
  console.log(`╠══════════════════════════════════════════════════════════╣`);
  console.log(`║  Source: ${(result.source || '').padEnd(48)}║`);
  console.log(`║  Corpus: ${reports.length.toLocaleString()} reports across ${Object.keys(programProfiles).length} programs`.padEnd(59) + '║');
  console.log(`╚══════════════════════════════════════════════════════════╝`);
  console.log('');

  console.log('🎯 PREDICTED VULNERABILITY CLASSES (most likely → least):\n');
  for (let i = 0; i < result.ranked.length; i++) {
    const r = result.ranked[i];
    const bar = '█'.repeat(Math.round(r.confidence / 5)) + '░'.repeat(20 - Math.round(r.confidence / 5));
    console.log(`  ${String(i + 1).padStart(2)}. ${r.class.padEnd(24)} ${bar} ${r.confidence}%`);
    console.log(`      own: ${r.ownFrequency}  |  ${r.siblingCount} siblings have this class`);
  }

  console.log('');
  console.log('🧬 SIMILAR PROGRAMS (what they had → what you should hunt):\n');
  for (const s of result.siblings.slice(0, 8)) {
    console.log(`  ${s.name.padEnd(25)} [${s.similarity} similar, ${s.totalReports} reports, top $${s.highestBounty.toLocaleString()}]`);
    for (const v of s.topVulns) {
      console.log(`    ↳ ${v.class.padEnd(18)} ${(v.example || '').slice(0, 60)}`);
      if (v.url) console.log(`      ${v.url}`);
    }
    console.log('');
  }
}
