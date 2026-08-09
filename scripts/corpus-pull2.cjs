#!/usr/bin/env node
// Pull critical disclosed reports from HackerOne's anonymous hacktivity GraphQL.
// Usage: node corpus-pull2.cjs <out.jsonl> [perPage] [maxPages]
const fs = require('fs');

const OUT = process.argv[2] || '/tmp/h1-critical.jsonl';
const SIZE = parseInt(process.argv[3] || '25', 10);
const MAX_PAGES = parseInt(process.argv[4] || '40', 10); // 25*40 = up to 1000 criticals
const H = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' };

const QUERY = `query($q: String!, $from: Int!, $size: Int!) {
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
}`;

async function page(from) {
  const res = await fetch('https://hackerone.com/graphql', {
    method: 'POST', headers: H,
    body: JSON.stringify({ query: QUERY, variables: { q: 'severity_rating:critical', from, size: SIZE } }),
  });
  return res.json();
}

(async () => {
  const out = fs.openSync(OUT, 'w');
  let total = 0, from = 0, grandTotal = 0, errors = 0;

  for (let i = 0; i < MAX_PAGES; i++) {
    const body = await page(from);
    if (body.errors) {
      errors++;
      console.error(`Page ${i} errors: ${JSON.stringify(body.errors).slice(0, 200)}`);
      if (errors > 3) break;
      await new Promise(r => setTimeout(r, 1500));
      continue;
    }
    const nodes = body.data?.search?.edges || [];
    grandTotal = body.data?.search?.total_count || 0;
    if (!nodes.length) break;
    for (const e of nodes) {
      const n = e.node;
      if (!n) continue;
      // decode gid://hackerone/CompleteHacktivityReportIndex/NNNN -> report number
      let reportNum = null;
      try { reportNum = Buffer.from(String(n.id), 'base64').toString().split('/').pop(); } catch {}
      const rec = {
        id: n.id || n._id,
        severity: n.severity_rating,
        bounty: n.total_awarded_amount,
        disclosed: n.disclosed_at,
        cve: n.cve_ids ? n.cve_ids.join(',') : null,
        cwe: n.cwe,
        team: n.team?.handle || null,
        teamName: n.team?.name || null,
        reporter: n.reporter?.username || null,
        title: n.report?.title || null,
        url: reportNum ? `https://hackerone.com/reports/${reportNum}` : null,
      };
      fs.writeSync(out, JSON.stringify(rec) + '\n');
      total++;
    }
    console.log(`from=${from}: +${nodes.length} (${total} total, server total ${grandTotal})`);
    from += SIZE;
    await new Promise(r => setTimeout(r, 400));
  }
  fs.closeSync(out);
  console.log(`\nDONE: ${total} reports -> ${OUT}`);
})();
