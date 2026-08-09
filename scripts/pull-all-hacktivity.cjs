#!/usr/bin/env node
/**
 * pull-all-hacktivity.cjs — Universal H1 disclosed report corpus puller.
 *
 * Pulls ALL disclosed reports (all severities) from HackerOne's anonymous
 * hacktivity GraphQL endpoint. No auth required.
 *
 * Usage:
 *   node scripts/pull-all-hacktivity.cjs <out.jsonl> [perPage] [maxPages] [mode]
 *
 *   mode: "all" (default) — all severities, all time
 *         "recent"        — last 90 days, all severities
 *         "critical"      — critical only, all time (legacy behavior)
 *
 *   node scripts/pull-all-hacktivity.cjs targets/_shared/knowledge/all-reports/raw-corpus.jsonl 50 200 all
 *   node scripts/pull-all-hacktivity.cjs targets/_shared/knowledge/all-reports/raw-recent.jsonl 50 80 recent
 */
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2] || '/tmp/h1-all-reports.jsonl';
const SIZE = parseInt(process.argv[3] || '50', 10);
const MAX_PAGES = parseInt(process.argv[4] || '200', 10);
const MODE = process.argv[5] || 'all';

const H = {
  'Content-Type': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
  'Accept': 'application/json',
};

// ─── Query builder ──────────────────────────────────────────────────────────

function buildQuery(mode) {
  const ninetyDaysAgo = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);

  let q;
  switch (mode) {
    case 'critical':
      q = 'severity_rating:critical';
      break;
    case 'recent':
      q = `disclosed_at:>=${ninetyDaysAgo}`;
      break;
    case 'all':
    default:
      q = 'disclosed:true';
      break;
  }

  return {
    query: `query($q: String!, $from: Int!, $size: Int!) {
      search(index: CompleteHacktivityReportIndex, query_string: $q, from: $from, size: $size, sort: {field: "disclosed_at", direction: DESC}) {
        total_count
        edges { node {
          ... on HacktivityDocument {
            id _id severity_rating total_awarded_amount disclosed_at latest_disclosable_activity_at cve_ids cwe
            team { handle name }
            reporter { username }
            report { title }
          }
        } }
      }
    }`,
    variables: { q, from: 0, size: SIZE },
  };
}

// ─── ID decoding ────────────────────────────────────────────────────────────

function decodeReportId(gid) {
  try {
    return Buffer.from(String(gid), 'base64').toString().split('/').pop();
  } catch {
    return null;
  }
}

// ─── Main ───────────────────────────────────────────────────────────────────

(async () => {
  const outDir = path.dirname(OUT);
  fs.mkdirSync(outDir, { recursive: true });

  // Load existing IDs for dedup
  const existingIds = new Set();
  if (fs.existsSync(OUT)) {
    const lines = fs.readFileSync(OUT, 'utf-8').trim().split('\n').filter(Boolean);
    for (const line of lines) {
      try {
        const r = JSON.parse(line);
        if (r.id) existingIds.add(r.id);
      } catch {}
    }
    console.log(`Loaded ${existingIds.size} existing IDs from ${OUT} for dedup`);
  }

  const out = fs.openSync(OUT, 'a');
  let total = 0, from = 0, grandTotal = 0, errors = 0, newWritten = 0;
  const severityCounts = {};

  const baseQuery = buildQuery(MODE);

  for (let page = 0; page < MAX_PAGES; page++) {
    const vars = { ...baseQuery.variables, from };

    let body;
    try {
      const res = await fetch('https://hackerone.com/graphql', {
        method: 'POST', headers: H,
        body: JSON.stringify({ query: baseQuery.query, variables: vars }),
      });
      body = await res.json();
    } catch (e) {
      errors++;
      console.error(`Page ${page} fetch error: ${e.message}`);
      if (errors > 5) break;
      await new Promise(r => setTimeout(r, 2000));
      continue;
    }

    if (body.errors) {
      errors++;
      const errMsg = JSON.stringify(body.errors).slice(0, 300);
      console.error(`Page ${page} GQL errors: ${errMsg}`);
      if (errors > 5) break;
      await new Promise(r => setTimeout(r, 2000));
      continue;
    }

    const nodes = body.data?.search?.edges || [];
    grandTotal = body.data?.search?.total_count || 0;

    if (!nodes.length) {
      console.log(`Page ${page}: no more results. Done.`);
      break;
    }

    let dupesSkipped = 0;
    for (const e of nodes) {
      const n = e.node;
      if (!n) continue;

      const gid = n.id || n._id;
      if (existingIds.has(gid)) { dupesSkipped++; continue; }
      existingIds.add(gid);

      const reportNum = decodeReportId(gid);
      const sev = n.severity_rating || 'unknown';
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;

      const rec = {
        id: gid,
        reportNum,
        severity: sev,
        bounty: n.total_awarded_amount || 0,
        disclosed: n.disclosed_at,
        latestActivity: n.latest_disclosable_activity_at,
        cve: n.cve_ids?.length ? n.cve_ids.join(',') : null,
        cwe: n.cwe || null,
        team: n.team?.handle || null,
        teamName: n.team?.name || null,
        reporter: n.reporter?.username || null,
        title: n.report?.title || null,
        url: reportNum ? `https://hackerone.com/reports/${reportNum}` : null,
      };
      fs.writeSync(out, JSON.stringify(rec) + '\n');
      newWritten++;
    }

    total += nodes.length;
    const sevSummary = Object.entries(severityCounts).map(([k, v]) => `${k}:${v}`).join(' ');
    console.log(`[${MODE}] from=${from}: +${nodes.length - dupesSkipped} new (${dupesSkipped} dupes) | total=${newWritten} | server=${grandTotal} | ${sevSummary}`);

    from += SIZE;
    if (from >= grandTotal) {
      console.log(`Reached server total (${grandTotal}). Done.`);
      break;
    }

    // Rate limiting: 350-500ms between pages
    await new Promise(r => setTimeout(r, 350 + Math.random() * 150));
  }

  fs.closeSync(out);

  // Write summary
  const summaryPath = OUT.replace('.jsonl', '-summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify({
    generated: new Date().toISOString(),
    mode: MODE,
    perPage: SIZE,
    pagesRequested: MAX_PAGES,
    newReportsWritten: newWritten,
    totalOnServer: grandTotal,
    severityDistribution: severityCounts,
    outputFile: OUT,
  }, null, 2));

  console.log(`\n━━━ DONE [${MODE}] ━━━`);
  console.log(`  ${newWritten} new reports → ${OUT}`);
  console.log(`  Severity distribution: ${JSON.stringify(severityCounts)}`);
  console.log(`  Summary: ${summaryPath}`);
})().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
