#!/usr/bin/env node
// Direct HackerOne GraphQL client — reads creds from the h1-bugcrowd config.json.
// No MCP handshake; used for bulk corpus pulls.
// Usage:
//   node h1-graphql.cjs search '<query>' [severity] [limit]   — search disclosed reports
//   node h1-graphql.cjs team '<handle>'                       — program info
const fs = require('fs');
const os = require('os');
const path = require('path');

const CONFIG_PATH = path.join(os.homedir(), '.bugbounty/mcp-servers/h1-bugcrowd/config.json');
const H1_GRAPHQL = 'https://api.hackerone.com/v1/graphql';
const USER_AGENT = 'bb-knowledge-base/1.0 (corpus builder; local only)';

let config = { h1_api_token: '', h1_username: '' };
try { config = { ...config, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) }; } catch {}

async function graphql(query, variables) {
  const res = await fetch(H1_GRAPHQL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Basic ' + Buffer.from(`${config.h1_username}:${config.h1_api_token}`).toString('base64'),
      'User-Agent': USER_AGENT,
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`H1 ${res.status}: ${JSON.stringify(body)}`);
  if (body.errors) throw new Error(`H1 errors: ${JSON.stringify(body.errors)}`);
  return body.data;
}

async function searchReports(searchQuery, severity, limit) {
  const query = `query($query: String!, $limit: Int) {
    search(query: $query, type: HACKTIVITY, limit: $limit) {
      edges { node { ... on DisclosedReport {
        id title severity { rating } reporter { username } team { handle name }
        disclosed_at total_awarded_amount
      }}}
      total_count
    }
  }`;
  const data = await graphql(query, { query: searchQuery, limit: Math.min(limit, 25) });
  let reports = (data.search?.edges || []).map(e => e.node).filter(Boolean);
  if (severity) reports = reports.filter(r => (r.severity?.rating || '').toLowerCase() === severity.toLowerCase());
  return {
    totalCount: data.search?.total_count || reports.length,
    reports: reports.map(r => ({
      id: r.id, title: r.title,
      severity: r.severity?.rating || null,
      reporter: r.reporter?.username || null,
      team: r.team?.handle || null, teamName: r.team?.name || null,
      bounty: r.total_awarded_amount ? `$${r.total_awarded_amount}` : null,
      disclosed: r.disclosed_at,
      url: `https://hackerone.com/reports/${r.id}`,
    })),
  };
}

async function teamInfo(handle) {
  const query = `query($handle: String!) {
    team(handle: $handle) {
      name handle profile_description offers_bounties
      bounty_table { low medium high critical }
      disclosure_status
      stats { total_reports_resolved average_bounty_amount }
    }
  }`;
  return graphql(query, { handle });
}

const cmd = process.argv[2];
(async () => {
  if (cmd === 'search') {
    const q = process.argv[3];
    const severity = process.argv[4] || '';
    const limit = parseInt(process.argv[5] || '25', 10);
    const res = await searchReports(q, severity, limit);
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === 'team') {
    console.log(JSON.stringify(await teamInfo(process.argv[3]), null, 2));
  } else {
    console.error('Usage: node h1-graphql.cjs search "<query>" [severity] [limit] | team <handle>');
    process.exit(1);
  }
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
