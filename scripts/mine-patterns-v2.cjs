#!/usr/bin/env node
/**
 * mine-patterns-v2.cjs — Enhanced pattern miner for H1 disclosed report corpus.
 *
 * Extracts from raw JSONL corpus (all severities):
 *   1. Improved multi-signal vulnerability classification
 *   2. Vulnerable parameter names (ranked by frequency)
 *   3. Attack chains (reports hitting multiple vuln classes)
 *   4. Technology-stack → vulnerability mapping
 *   5. Bypass techniques
 *   6. Authentication context (pre-auth vs authenticated)
 *   7. Bounty-bracket analysis
 *   8. Cross-program sibling patterns
 *
 * Usage: node scripts/mine-patterns-v2.cjs <raw.jsonl> <outdir>
 */
const fs = require('fs');
const path = require('path');

const RAW = process.argv[2];
const OUTDIR = process.argv[3];
if (!RAW || !OUTDIR) {
  console.error('Usage: node scripts/mine-patterns-v2.cjs <raw.jsonl> <outdir>');
  process.exit(1);
}

fs.mkdirSync(OUTDIR, { recursive: true });

// ─── 1. Multi-signal Classifier ─────────────────────────────────────────────

const CLASSIFIER = [
  // Format: { cls, signals: [{ weight, re }], chainTargets: [classes this chains into] }
  { cls: 'RCE', signals: [
    { weight: 5, re: /remote\s*code\s*execution|rce\b|command\s*injection/i },
    { weight: 5, re: /code\s*execution|arbitrary\s*code/i },
    { weight: 4, re: /deserialization|unsafe\s*deserial|insecure\s*deserial/i },
    { weight: 3, re: /os\s*command|shell\s*injection|process\s*spawn/i },
    { weight: 2, re: /prototype\s*pollution.*exec|eval\s*injection/i },
  ]},
  { cls: 'SSRF', signals: [
    { weight: 5, re: /ssrf|server.side\s*request\s*forgery/i },
    { weight: 4, re: /169\.254|metadata\s*endpoint|internal\s*network/i },
    { weight: 3, re: /request\s*smuggling.*ssrf|blind\s*ssrf/i },
    { weight: 2, re: /url\s*redirect.*internal|redirect.*metadata/i },
  ]},
  { cls: 'Account Takeover', signals: [
    { weight: 5, re: /account\s*takeover|ato\b|full\s*account/i },
    { weight: 5, re: /password\s*reset.*token|reset\s*password.*token/i },
    { weight: 4, re: /session\s*fixation|session\s*hijack|session\s*steal/i },
    { weight: 3, re: /takeover.*account|account.*hijack/i },
    { weight: 3, re: /email\s*verification\s*bypass|email\s*confirmation\s*bypass/i },
    { weight: 2, re: /password\s*reset\s*without|reset\s*without\s*user/i },
  ]},
  { cls: 'Auth Bypass', signals: [
    { weight: 5, re: /authentication\s*bypass|auth\s*bypass/i },
    { weight: 4, re: /login\s*bypass|bypass\s*login|without\s*login/i },
    { weight: 4, re: /2fa\s*bypass|mfa\s*bypass|otp\s*bypass|totp\s*bypass/i },
    { weight: 4, re: /oauth.*bypass|saml.*bypass|sso.*bypass/i },
    { weight: 4, re: /jwt.*none|jwt.*alg|jwt.*confusion|jwt.*bypass/i },
    { weight: 3, re: /signature\s*wrapping|saml\s*replay/i },
    { weight: 3, re: /unauthenticated\s*rce|pre.auth\s*rce|no.auth\s*rce/i },
    { weight: 2, re: /broken\s*authentication|improper\s*auth/i },
  ]},
  { cls: 'Privilege Escalation', signals: [
    { weight: 5, re: /privilege\s*escalation|privesc|escalat\w+\s*privilege/i },
    { weight: 4, re: /admin\s*access|become\s*admin|gain\s*admin/i },
    { weight: 3, re: /role\s*escalation|permission\s*escalation|vertical/i },
    { weight: 3, re: /impersonat|user\s*impersonation/i },
    { weight: 2, re: /unauthorized\s*role|role\s*bypass/i },
  ]},
  { cls: 'IDOR / Access Control', signals: [
    { weight: 5, re: /idor\b|insecure\s*direct\s*object/i },
    { weight: 4, re: /access\s*control|authorization\s*bypass|authz\s*bypass/i },
    { weight: 4, re: /unauthorized\s*access.*other|access.*other\s*user/i },
    { weight: 3, re: /horizontal.*escalation|cross.tenant|cross.account/i },
    { weight: 3, re: /object\s*level\s*auth|broken\s*object\s*level/i },
    { weight: 2, re: /graphql.*idor|graphql.*access|graphql.*unauth/i },
  ]},
  { cls: 'SQL Injection', signals: [
    { weight: 5, re: /sql\s*injection|sqli\b|blind\s*sql/i },
    { weight: 4, re: /nosql\s*injection|mongodb\s*injection|nosqli\b/i },
    { weight: 3, re: /sql.*dump|database\s*dump|extract.*database/i },
    { weight: 2, re: /union\s*based|error\s*based\s*sql|time\s*based\s*sql/i },
  ]},
  { cls: 'XSS', signals: [
    { weight: 5, re: /\bxss\b|cross.site\s*script/i },
    { weight: 4, re: /stored\s*xss|reflected\s*xss|dom\s*xss|blind\s*xss/i },
    { weight: 3, re: /html\s*injection.*script|script\s*injection/i },
    { weight: 2, re: /dom\s*clobber|prototype\s*pollution.*xss/i },
  ]},
  { cls: 'Race Condition', signals: [
    { weight: 5, re: /race\s*condition|race.*concurrent|concurrency/i },
    { weight: 4, re: /toctou|time.of.check.*time.of.use/i },
    { weight: 3, re: /race.*coupon|race.*redeem|race.*transfer|race.*withdraw/i },
    { weight: 2, re: /parallel\s*request|simultaneous\s*request|double\s*spend/i },
  ]},
  { cls: 'Business Logic', signals: [
    { weight: 5, re: /business\s*logic|logic\s*flaw|logic\s*bug/i },
    { weight: 4, re: /payment\s*bypass|price\s*manipulation|free\s*subscription/i },
    { weight: 3, re: /coupon.*abuse|discount.*abuse|refund.*abuse/i },
    { weight: 3, re: /wallet.*manipulation|balance.*manipulation/i },
    { weight: 2, re: /workflow\s*bypass|order\s*bypass|checkout\s*bypass/i },
  ]},
  { cls: 'File Upload', signals: [
    { weight: 5, re: /file\s*upload|upload\s*bypass|arbitrary\s*file\s*upload/i },
    { weight: 4, re: /unrestricted\s*file|malicious\s*file|polyglot/i },
    { weight: 3, re: /upload.*rce|upload.*shell|upload.*execution/i },
    { weight: 2, re: /content.type\s*bypass|extension\s*bypass/i },
  ]},
  { cls: 'XXE', signals: [
    { weight: 5, re: /xxe\b|xml\s*external\s*entity/i },
    { weight: 4, re: /xml\s*injection.*entity|doctype.*entity/i },
    { weight: 3, re: /svg.*xxe|office.*xxe|docx.*xxe/i },
  ]},
  { cls: 'SSTI', signals: [
    { weight: 5, re: /ssti\b|server.side\s*template\s*injection|template\s*injection/i },
    { weight: 4, re: /jinja|twig|freemarker|pebble|velocity.*template|pug.*injection/i },
    { weight: 3, re: /\{\{.*\}\}.*injection|\{\%.*\%\}.*injection/i },
  ]},
  { cls: 'GraphQL', signals: [
    { weight: 5, re: /graphql.*introspection|graphql.*injection|graphql.*bypass/i },
    { weight: 4, re: /graphql.*idor|graphql.*dos|graphql.*batching/i },
    { weight: 3, re: /graphql.*mutation|graphql.*field.*access/i },
    { weight: 2, re: /graphql.*rate|graphql.*limit/i },
  ]},
  { cls: 'Info Disclosure', signals: [
    { weight: 5, re: /information\s*disclosure|info\s*leak|sensitive\s*data|data\s*leak/i },
    { weight: 4, re: /pii\s*exposure|mass\s*exposure|user\s*data\s*exposure/i },
    { weight: 3, re: /source\s*code\s*disclosure|source\s*code\s*leak/i },
    { weight: 3, re: /token\s*exposure|credential\s*leak|api\s*key\s*leak|secret\s*leak/i },
    { weight: 2, re: /debug\s*endpoint|actuator.*exposed|swagger\s*exposed/i },
  ]},
  { cls: 'CSRF', signals: [
    { weight: 5, re: /csrf\b|cross.site\s*request\s*forgery/i },
    { weight: 3, re: /csrf.*token.*bypass|csrf.*protection.*bypass/i },
  ]},
  { cls: 'LFI / Path Traversal', signals: [
    { weight: 5, re: /local\s*file\s*inclusion|lfi\b|path\s*traversal/i },
    { weight: 4, re: /directory\s*traversal|\.\.\/|arbitrary\s*file\s*read/i },
    { weight: 3, re: /file\s*disclosure|file\s*read|read\s*arbitrary\s*file/i },
  ]},
  { cls: 'Open Redirect', signals: [
    { weight: 5, re: /open\s*redirect|url\s*redirection|unvalidated\s*redirect/i },
    { weight: 3, re: /redirect.*bypass|redirect.*open|redirect.*arbitrary/i },
  ]},
  { cls: 'HTTP Smuggling', signals: [
    { weight: 5, re: /http\s*request\s*smuggling|http\s*smuggling|cl\.te|te\.cl/i },
    { weight: 4, re: /transfer.encoding.*chunked|content.length.*mismatch/i },
  ]},
];

function classify(title) {
  if (!title) return 'Other';
  const scores = {};
  for (const { cls, signals } of CLASSIFIER) {
    let score = 0;
    for (const { weight, re } of signals) {
      if (re.test(title)) score += weight;
    }
    if (score > 0) scores[cls] = score;
  }
  // Return top class and all classes with score >= 4 (for chain detection)
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return {
    primary: ranked.length > 0 ? ranked[0][0] : 'Other',
    allClasses: ranked.filter(([, s]) => s >= 4).map(([c]) => c),
    scores: Object.fromEntries(ranked),
  };
}

// ─── 2. Parameter Extraction ────────────────────────────────────────────────

const PARAM_RE = /([a-z_][a-z0-9_]*\[?\]?)\s*(?:parameter|param|field|header|query|argument)/gi;
const KNOWN_PARAMS = new Set([
  'id', 'user_id', 'order_id', 'project_id', 'workspace_id', 'team_id', 'org_id',
  'token', 'access_token', 'refresh_token', 'api_key', 'api_token',
  'redirect_uri', 'redirect_url', 'callback_url', 'return_url', 'next_url',
  'url', 'path', 'file', 'filename', 'file_path',
  'email', 'username', 'password', 'code', 'state', 'nonce',
  '__proto__', 'constructor', 'prototype',
  'query', 'filter', 'search', 'sort', 'order', 'limit', 'offset', 'page',
  'role', 'permission', 'scope', 'type', 'format',
]);

function extractParams(title) {
  if (!title) return [];
  const found = new Set();
  // Match known patterns
  const words = title.toLowerCase().replace(/[^a-z0-9_[\]]/gi, ' ').split(/\s+/).filter(w => w.length > 1);
  for (const w of words) {
    const clean = w.replace(/[\[\]]/g, '');
    if (KNOWN_PARAMS.has(clean)) found.add(clean);
  }
  // Also extract via regex
  const matches = title.matchAll(PARAM_RE);
  for (const m of matches) {
    const p = m[1].toLowerCase().replace(/[\[\]]/g, '');
    if (p.length > 1) found.add(p);
  }
  return [...found];
}

// ─── 3. Attack Chain Detection ──────────────────────────────────────────────

const CHAIN_PAIRS = [
  ['SSRF', 'RCE'],
  ['File Upload', 'RCE'],
  ['File Upload', 'XSS'],
  ['IDOR / Access Control', 'Account Takeover'],
  ['Open Redirect', 'Account Takeover'],
  ['XSS', 'Account Takeover'],
  ['CSRF', 'Account Takeover'],
  ['Race Condition', 'Privilege Escalation'],
  ['Race Condition', 'Business Logic'],
  ['Auth Bypass', 'RCE'],
  ['GraphQL', 'IDOR / Access Control'],
  ['Info Disclosure', 'Account Takeover'],
  ['SSTI', 'RCE'],
  ['XXE', 'SSRF'],
  ['LFI / Path Traversal', 'RCE'],
  ['SQL Injection', 'Info Disclosure'],
  ['HTTP Smuggling', 'Account Takeover'],
];

function detectChains(allClasses) {
  const chains = [];
  for (const [a, b] of CHAIN_PAIRS) {
    if (allClasses.includes(a) && allClasses.includes(b)) {
      chains.push(`${a} → ${b}`);
    }
  }
  return chains;
}

// ─── 4. Tech Stack Detection ────────────────────────────────────────────────

const TECH_PATTERNS = [
  { tech: 'GraphQL', re: /graphql|graphiql|apollo|relay/i },
  { tech: 'Kafka', re: /kafka|jdbc|connector/i },
  { tech: 'Spring/Java', re: /spring|actuator|jolokia|jmx|java\s*deserial/i },
  { tech: 'Kubernetes/Docker', re: /kubernetes|k8s|docker|container/i },
  { tech: 'AWS', re: /\baws\b|amazon|s3\s*bucket|lambda|cloudfront|cloudformation/i },
  { tech: 'GCP', re: /\bgcp\b|google\s*cloud|gcloud/i },
  { tech: 'Rails/Ruby', re: /rails|ruby|ror\b|rack|devise/i },
  { tech: 'Laravel/PHP', re: /laravel|php\b|wordpress|drupal/i },
  { tech: 'Django/Python', re: /django|python|flask|jinja|werkzeug/i },
  { tech: 'Node.js', re: /node\.?js|express|nestjs|next\.?js|nuxt/i },
  { tech: 'React', re: /react|redux|next\.?js|gatsby/i },
  { tech: 'MongoDB', re: /mongodb|mongo|objectid|bson/i },
  { tech: 'Redis', re: /redis|rediss/i },
  { tech: 'Postgres/MySQL', re: /postgres|mysql|mariadb|sqlite/i },
  { tech: 'Elasticsearch', re: /elasticsearch|elastic|kibana|logstash/i },
  { tech: 'Jenkins/CI', re: /jenkins|gitlab\s*ci|github\s*actions|circleci|travis/i },
  { tech: 'WebSocket', re: /websocket|ws:\/\/|wss:\/\//i },
  { tech: 'gRPC', re: /grpc|protobuf|proto/i },
  { tech: 'OAuth/OIDC', re: /oauth|oidc|openid\s*connect|pkce/i },
  { tech: 'SAML', re: /saml|sso|single\s*sign.on/i },
  { tech: 'JWT', re: /jwt|json\s*web\s*token|jwe|jws/i },
  { tech: 'Android', re: /android|apk|kotlin|java.*mobile/i },
  { tech: 'iOS', re: /\bios\b|swift|objective.c|mobile.*ios/i },
  { tech: 'AI/LLM', re: /\bllm\b|gpt|chatgpt|openai|claude|bard|gemini|ai\s*model|prompt\s*injection/i },
];

function detectTech(title, teamName) {
  const text = `${title || ''} ${teamName || ''}`;
  const found = [];
  for (const { tech, re } of TECH_PATTERNS) {
    if (re.test(text)) found.push(tech);
  }
  return found;
}

// ─── 5. Bypass Detection ────────────────────────────────────────────────────

const BYPASS_RES = [
  /\bbypass\b/i,
  /filter\s*bypass|validation\s*bypass|sanitization\s*bypass/i,
  /\bwaf\s*bypass|firewall\s*bypass/i,
  /绕过/i,
  /circumvent|evad/i,
];

function detectBypass(title) {
  if (!title) return false;
  return BYPASS_RES.some(re => re.test(title));
}

// ─── 6. Auth Context Detection ──────────────────────────────────────────────

function detectAuthContext(title) {
  if (!title) return 'unknown';
  const t = title.toLowerCase();
  if (/unauthenticated|pre.auth|without\s*authentication|no\s*authentication|anonymous\s*access/i.test(t)) {
    return 'unauthenticated';
  }
  if (/authenticated|after\s*login|logged.in|as\s*a\s*user|as\s*any\s*user/i.test(t)) {
    return 'authenticated';
  }
  return 'unknown';
}

// ─── Main ───────────────────────────────────────────────────────────────────

const lines = fs.readFileSync(RAW, 'utf-8').trim().split('\n').filter(Boolean);
const reports = lines.map(l => JSON.parse(l));

// Dedupe
const seen = new Set();
const unique = [];
for (const r of reports) {
  if (!r.id || seen.has(r.id)) continue;
  seen.add(r.id);
  unique.push(r);
}

console.log(`Processing ${unique.length} unique reports (${lines.length} raw lines)`);

// Classify all
const classified = unique.map(r => {
  const cls = classify(r.title);
  const params = extractParams(r.title);
  const chains = detectChains(cls.allClasses);
  const tech = detectTech(r.title, r.teamName);
  const hasBypass = detectBypass(r.title);
  const authContext = detectAuthContext(r.title);

  // Bounty bracket
  let bracket = 'none';
  const b = r.bounty || 0;
  if (b >= 20000) bracket = '$20K+';
  else if (b >= 10000) bracket = '$10K-$20K';
  else if (b >= 5000) bracket = '$5K-$10K';
  else if (b >= 2500) bracket = '$2.5K-$5K';
  else if (b >= 1000) bracket = '$1K-$2.5K';
  else if (b > 0) bracket = '<$1K';

  return { ...r, cls: cls.primary, allClasses: cls.allClasses, clsScores: cls.scores, params, chains, tech, hasBypass, authContext, bountyBracket: bracket };
});

// ─── Aggregations ───────────────────────────────────────────────────────────

// By class
const byClass = {};
for (const r of classified) {
  (byClass[r.cls] = byClass[r.cls] || []).push(r);
}

// By bracket
const byBracket = {};
for (const r of classified) {
  (byBracket[r.bountyBracket] = byBracket[r.bountyBracket] || []).push(r);
}

// Parameter rankings
const paramCounts = {};
for (const r of classified) {
  for (const p of r.params) paramCounts[p] = (paramCounts[p] || 0) + 1;
}
const paramRanking = Object.entries(paramCounts).sort((a, b) => b[1] - a[1]);

// Chain rankings
const chainCounts = {};
for (const r of classified) {
  for (const c of r.chains) chainCounts[c] = (chainCounts[c] || 0) + 1;
}
const chainRanking = Object.entries(chainCounts).sort((a, b) => b[1] - a[1]);

// Tech → vuln class mapping
const techVulns = {};
for (const r of classified) {
  for (const t of r.tech) {
    if (!techVulns[t]) techVulns[t] = {};
    techVulns[t][r.cls] = (techVulns[t][r.cls] || 0) + 1;
  }
}
const techSummary = Object.fromEntries(
  Object.entries(techVulns).map(([tech, classes]) => [
    tech,
    Object.entries(classes).sort((a, b) => b[1] - a[1]).slice(0, 8),
  ])
);

// Bypass rate by class
const bypassStats = {};
for (const r of classified) {
  if (!bypassStats[r.cls]) bypassStats[r.cls] = { total: 0, bypass: 0 };
  bypassStats[r.cls].total++;
  if (r.hasBypass) bypassStats[r.cls].bypass++;
}

// Auth context by class
const authStats = {};
for (const r of classified) {
  if (!authStats[r.cls]) authStats[r.cls] = { unauthenticated: 0, authenticated: 0, unknown: 0 };
  authStats[r.cls][r.authContext] = (authStats[r.cls][r.authContext] || 0) + 1;
}

// Top programs by severity and bounty
const teamStats = {};
for (const r of classified) {
  if (!r.team) continue;
  if (!teamStats[r.team]) teamStats[r.team] = { count: 0, totalBounty: 0, name: r.teamName, classes: {}, severities: {} };
  teamStats[r.team].count++;
  teamStats[r.team].totalBounty += (r.bounty || 0);
  teamStats[r.team].classes[r.cls] = (teamStats[r.team].classes[r.cls] || 0) + 1;
  teamStats[r.team].severities[r.severity] = (teamStats[r.team].severities[r.severity] || 0) + 1;
}

// Cross-program: which programs share vuln patterns
const programVulnProfile = {};
for (const r of classified) {
  if (!r.team) continue;
  if (!programVulnProfile[r.team]) programVulnProfile[r.team] = {};
  programVulnProfile[r.team][r.cls] = (programVulnProfile[r.team][r.cls] || 0) + 1;
}

// Normalize each program's vuln profile
for (const [team, profile] of Object.entries(programVulnProfile)) {
  const total = Object.values(profile).reduce((a, b) => a + b, 0);
  for (const cls of Object.keys(profile)) {
    profile[cls] = profile[cls] / total;
  }
}

// Find sibling programs (cosine-like overlap)
function siblingScore(p1, p2) {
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

const programSiblings = {};
const programList = Object.keys(programVulnProfile).filter(t => (teamStats[t]?.count || 0) >= 3);
for (const t1 of programList) {
  const siblings = [];
  for (const t2 of programList) {
    if (t1 === t2) continue;
    const score = siblingScore(programVulnProfile[t1], programVulnProfile[t2]);
    if (score > 0.5) siblings.push([t2, score]);
  }
  programSiblings[t1] = siblings.sort((a, b) => b[1] - a[1]).slice(0, 8);
}

// ─── Output patterns-v2.json ────────────────────────────────────────────────

const out = {
  generated: new Date().toISOString(),
  totalRaw: lines.length,
  unique: unique.length,
  classDistribution: Object.fromEntries(
    Object.entries(byClass).map(([cls, rs]) => [cls, rs.length]).sort((a, b) => b[1] - a[1])
  ),
  bountyBrackets: Object.fromEntries(
    Object.entries(byBracket).map(([b, rs]) => [b, rs.length]).sort((a, b) => {
      const order = ['$20K+', '$10K-$20K', '$5K-$10K', '$2.5K-$5K', '$1K-$2.5K', '<$1K', 'none'];
      return order.indexOf(a[0]) - order.indexOf(b[0]);
    })
  ),
  topParams: paramRanking.slice(0, 40),
  topChains: chainRanking,
  techVulnMapping: techSummary,
  bypassByClass: Object.fromEntries(
    Object.entries(bypassStats).map(([cls, s]) => [cls, { total: s.total, bypass: s.bypass, rate: (s.bypass / s.total * 100).toFixed(1) + '%' }])
  ),
  authByClass: authStats,
  topPrograms: Object.entries(teamStats)
    .sort((a, b) => b[1].totalBounty - a[1].totalBounty)
    .slice(0, 30)
    .map(([t, s]) => ({ team: t, name: s.name, reports: s.count, totalBounty: s.totalBounty, topClasses: Object.entries(s.classes).sort((a, b) => b[1] - a[1]).slice(0, 5) })),
  programSiblings,
  // Per-class top examples (commercial only, by bounty)
  classExamples: Object.fromEntries(
    Object.entries(byClass).map(([cls, rs]) => [
      cls,
      rs.filter(r => r.bounty > 0)
        .sort((a, b) => b.bounty - a.bounty)
        .slice(0, 5)
        .map(r => ({ title: r.title, team: r.teamName || r.team, bounty: r.bounty, severity: r.severity, url: r.url, disclosed: r.disclosed, chains: r.chains, tech: r.tech, params: r.params })),
    ])
  ),
};

fs.writeFileSync(path.join(OUTDIR, 'patterns-v2.json'), JSON.stringify(out, null, 2));

// ─── Output parameters.json ─────────────────────────────────────────────────

fs.writeFileSync(path.join(OUTDIR, 'parameters.json'), JSON.stringify({
  generated: out.generated,
  topParams: paramRanking.map(([p, c]) => ({ parameter: p, count: c, exampleTitles: classified.filter(r => r.params.includes(p)).slice(0, 3).map(r => r.title) })),
}, null, 2));

// ─── Output chains.json ─────────────────────────────────────────────────────

fs.writeFileSync(path.join(OUTDIR, 'chains.json'), JSON.stringify({
  generated: out.generated,
  chains: chainRanking.map(([c, count]) => ({
    pattern: c,
    count,
    examples: classified.filter(r => r.chains.includes(c)).sort((a, b) => (b.bounty || 0) - (a.bounty || 0)).slice(0, 5).map(r => ({
      title: r.title, bounty: r.bounty, team: r.teamName || r.team, url: r.url,
    })),
  })),
}, null, 2));

// ─── Output tech-stack.json ─────────────────────────────────────────────────

fs.writeFileSync(path.join(OUTDIR, 'tech-stack.json'), JSON.stringify({
  generated: out.generated,
  techVulnMapping: techSummary,
}, null, 2));

// ─── Output PATTERNS-V2.md ──────────────────────────────────────────────────

const NOISE_TEAMS = new Set(['h1-ctf', 'deptofdefense', 'nodejs-ecosystem']);
const commercial = classified.filter(r => !NOISE_TEAMS.has(r.team) && (r.teamName || '').toLowerCase() !== 'h1-ctf');

const md = [];
md.push('# H1 Hacktivity Pattern Intelligence — All Severities');
md.push('');
md.push(`**Corpus:** ${out.totalRaw} raw rows → ${out.unique} unique disclosed reports across ALL severities. Generated ${out.generated.slice(0, 10)}.`);
md.push(`**Commercial-relevant:** ${commercial.length} reports (excluding CTF, DoD, npm-ecosystem).`);
md.push('');
md.push('---');
md.push('');
md.push('## 🔥 Top Attack Chains (bugs that chain together)');
md.push('');
for (const [chain, count] of chainRanking.slice(0, 10)) {
  md.push(`- **${chain}** — ${count} reports`);
}
md.push('');
md.push('## 📊 Class Distribution (All Severities)');
md.push('');
md.push('| Class | Count | Commercial % | Top Bypass Rate |');
md.push('|---|---|---|---|');
for (const [cls, count] of Object.entries(out.classDistribution)) {
  const bypass = out.bypassByClass[cls]?.rate || '0%';
  md.push(`| ${cls} | ${count} | ${((byClass[cls]?.filter(r => !NOISE_TEAMS.has(r.team)).length || 0) / count * 100).toFixed(0)}% | ${bypass} |`);
}
md.push('');
md.push('## 🎯 Most Exploitable Parameters (all severities)');
md.push('');
md.push('| Parameter | Reports | Example Title |');
md.push('|---|---|---|');
for (const [param, count] of paramRanking.slice(0, 20)) {
  const example = classified.find(r => r.params.includes(param));
  md.push(`| \`${param}\` | ${count} | ${(example?.title || '').slice(0, 80)} |`);
}
md.push('');
md.push('## 🏗️ Technology → Vulnerability Mapping');
md.push('');
for (const [tech, classes] of Object.entries(techSummary).slice(0, 15)) {
  md.push(`### ${tech}`);
  md.push('');
  for (const [cls, count] of classes.slice(0, 5)) {
    md.push(`- ${cls}: ${count}`);
  }
  md.push('');
}
md.push('## 💰 Top-Paying Programs (by total disclosed bounty)');
md.push('');
md.push('| Program | Reports | Total Bounty | Top Vuln Classes |');
md.push('|---|---|---|---|');
for (const p of out.topPrograms.slice(0, 15)) {
  md.push(`| ${p.name || p.team} | ${p.reports} | $${p.totalBounty.toLocaleString()} | ${p.topClasses.map(([c, n]) => `${c}(${n})`).join(', ')} |`);
}
md.push('');
md.push('## 🧬 Sibling Programs (similar vuln profiles — hunt the same bugs)');
md.push('');
for (const [team, siblings] of Object.entries(programSiblings).slice(0, 15)) {
  md.push(`### ${team} → similar to:`);
  md.push('');
  for (const [sib, score] of siblings.slice(0, 5)) {
    md.push(`- ${sib} (${(score * 100).toFixed(0)}% overlap)`);
  }
  md.push('');
}
md.push('## 🔓 Auth Context by Class');
md.push('');
md.push('| Class | Unauthenticated % |');
md.push('|---|---|');
for (const [cls, stats] of Object.entries(out.authByClass)) {
  const total = stats.unauthenticated + stats.authenticated + stats.unknown;
  const unauthPct = total > 0 ? (stats.unauthenticated / total * 100).toFixed(0) + '%' : '—';
  md.push(`| ${cls} | ${unauthPct} |`);
}
md.push('');

fs.writeFileSync(path.join(OUTDIR, 'PATTERNS-V2.md'), md.join('\n'));

// ─── Summary ────────────────────────────────────────────────────────────────

console.log(`\n━━━ Pattern Mining Complete ━━━`);
console.log(`  patterns-v2.json  — ${JSON.stringify(out).length.toLocaleString()} bytes`);
console.log(`  parameters.json   — top param: ${paramRanking[0]?.[0] || 'none'} (${paramRanking[0]?.[1] || 0})`);
console.log(`  chains.json       — top chain: ${chainRanking[0]?.[0] || 'none'} (${chainRanking[0]?.[1] || 0})`);
console.log(`  tech-stack.json   — ${Object.keys(techSummary).length} technologies mapped`);
console.log(`  PATTERNS-V2.md    — ${md.length} lines human-readable`);
console.log(`  Sibling programs   — ${Object.keys(programSiblings).length} programs with >=3 reports`);
