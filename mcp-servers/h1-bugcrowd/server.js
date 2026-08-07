#!/usr/bin/env node
/**
 * HackerOne / Bugcrowd MCP Server — Level 5
 *
 * Programmatic access to bug bounty platforms. Checks scope, searches for
 * duplicates, tracks submissions, and provides program intelligence.
 *
 * Tools exposed:
 *   - program_scope     — Get in-scope and out-of-scope assets for a program
 *   - search_reports    — Search disclosed reports for similar findings
 *   - program_info      — Get program stats (bounties, response time, hall of fame)
 *   - my_submissions    — Check status of your submitted reports (requires API token)
 *   - duplicate_check   — Quick check: has this bug class been reported before?
 *
 * Authentication:
 *   Create ~/.bugbounty/mcp-servers/h1-bugcrowd/config.json:
 *   {
 *     "h1_api_token": "your-h1-token",
 *     "h1_username": "your-h1-username",
 *     "bugcrowd_api_token": "your-bc-token"
 *   }
 *
 * Without tokens: read-only access to public data (disclosed reports, program pages).
 * With tokens: full access to your submissions and private program data.
 *
 * Run:
 *   node mcp-servers/h1-bugcrowd/server.js [--port 3101]
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { z } from 'zod';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const CONFIG_PATH = join(__dirname, 'config.json');
const CACHE_DIR = join(BUGBOUNTY_DIR, 'cache', 'h1-bugcrowd');

await mkdir(CACHE_DIR, { recursive: true });

// ─── Config ───────────────────────────────────────────────────────────────────

let config = { h1_api_token: '', h1_username: '', bugcrowd_api_token: '' };
try {
  config = { ...config, ...JSON.parse(await readFile(CONFIG_PATH, 'utf-8')) };
} catch {
  // No config file — will operate in public-only mode
}

const H1_GRAPHQL = 'https://api.hackerone.com/v1/graphql';
const BC_API = 'https://api.bugcrowd.com';

// ─── API Helpers ──────────────────────────────────────────────────────────────

async function h1GraphQL(query, variables = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (config.h1_api_token && config.h1_username) {
    headers['Authorization'] = 'Basic ' + Buffer.from(`${config.h1_username}:${config.h1_api_token}`).toString('base64');
  }

  const res = await fetch(H1_GRAPHQL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`H1 API ${res.status}: ${text.substring(0, 200)}`);
  }

  const json = await res.json();
  if (json.errors) {
    throw new Error(`H1 GraphQL error: ${json.errors[0]?.message || 'unknown'}`);
  }
  return json.data;
}

async function cachedFetch(url, ttlMs = 3600000) {
  const cacheKey = Buffer.from(url).toString('base64').replace(/[/+=]/g, '_');
  const cachePath = join(CACHE_DIR, cacheKey);

  try {
    const cached = JSON.parse(await readFile(cachePath, 'utf-8'));
    if (Date.now() - cached.timestamp < ttlMs) {
      return cached.data;
    }
  } catch {}

  const res = await fetch(url, {
    headers: { 'Accept': 'application/json' },
  });
  const data = await res.json();

  await writeFile(cachePath, JSON.stringify({ timestamp: Date.now(), data }));
  return data;
}

// ─── MCP Server Setup ─────────────────────────────────────────────────────────

const server = new McpServer({
  name: 'h1-bugcrowd',
  version: '1.0.0',
  description: 'Bug bounty platform intelligence. Scope checking, duplicate search, program stats, submission tracking for HackerOne and Bugcrowd.',
});

// ─── Tool: program_scope ──────────────────────────────────────────────────────

server.registerTool(
  'program_scope',
  {
    title: 'Check Program Scope',
    description: 'Get the scope of a bug bounty program — which domains/APIs are in-scope and out-of-scope. ALWAYS check this before testing a new target. Includes bounty table if available.',
    inputSchema: {
      platform: z.enum(['hackerone', 'bugcrowd']).describe('Bug bounty platform'),
      handle: z.string().describe('Program handle/slug (e.g. "google", "shopify", "apple")'),
    },
  },
  async ({ platform, handle }) => {
    try {
      if (platform === 'hackerone') {
        // H1 GraphQL: get structured scope
        const query = `query($handle: String!) {
          team(handle: $handle) {
            name handle
            offers_bounties
            bounty_table { low medium high critical }
            in_scope: structured_scopes(archived: false, eligible_for_bounty: true) {
              edges { node { asset_type asset_identifier eligible_for_bounty } }
            }
            out_of_scope: structured_scopes(archived: false, eligible_for_bounty: false) {
              edges { node { asset_type asset_identifier eligible_for_bounty } }
            }
          }
        }`;
        const data = await h1GraphQL(query, { handle });

        if (!data.team) {
          return { content: [{ type: 'text', text: `Program "${handle}" not found on HackerOne. Check the handle spelling.` }] };
        }

        const t = data.team;
        const result = {
          program: t.name,
          handle: t.handle,
          bounties: t.offers_bounties,
          bounty_table: t.bounty_table || 'No bounty table available',
          in_scope: (t.in_scope?.edges || []).map(e => ({
            type: e.node.asset_type,
            target: e.node.asset_identifier,
          })),
          out_of_scope: (t.out_of_scope?.edges || []).map(e => ({
            type: e.node.asset_type,
            target: e.node.asset_identifier,
          })),
        };

        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } else {
        // Bugcrowd: public API
        const data = await cachedFetch(`https://bugcrowd.com/${handle}/scope.json`, 3600000);
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      }
    } catch (err) {
      return { content: [{ type: 'text', text: `Error fetching scope: ${err.message}` }] };
    }
  }
);

// ─── Tool: search_reports ─────────────────────────────────────────────────────

server.registerTool(
  'search_reports',
  {
    title: 'Search Disclosed Reports',
    description: 'Search publicly disclosed bug bounty reports for similar vulnerabilities. Use this BEFORE investing time in a finding — if the same bug has been reported 5 times, it is likely a duplicate. Searches by keyword, program, and severity.',
    inputSchema: {
      platform: z.enum(['hackerone', 'bugcrowd']).describe('Platform to search'),
      query: z.string().describe('Search query (e.g. "OAuth redirect_uri bypass", "SSRF metadata")'),
      handle: z.string().optional().describe('Filter by program handle (e.g. "google")'),
      severity: z.enum(['critical', 'high', 'medium', 'low', 'none']).optional().describe('Filter by severity'),
      limit: z.number().default(10).describe('Max results (1-25)'),
    },
  },
  async ({ platform, query, handle, severity, limit }) => {
    try {
      if (platform === 'hackerone') {
        const searchQuery = `query($query: String!, $handle: String, $limit: Int) {
          search(query: $query, type: HACKTIVITY, limit: $limit) {
            edges { node { ... on DisclosedReport {
              id title severity reporter { name } team { handle name }
              disclosed_at total_awarded_amount
            }}}
          }
        }`;
        const data = await h1GraphQL(searchQuery, {
          query: `${query}${handle ? ` team:${handle}` : ''}`,
          handle: handle || undefined,
          limit: Math.min(limit, 25),
        });

        let reports = (data.search?.edges || []).map(e => e.node).filter(Boolean);
        if (severity) {
          reports = reports.filter(r => r.severity?.toLowerCase() === severity.toLowerCase());
        }

        const result = reports.map(r => ({
          id: r.id,
          title: r.title,
          severity: r.severity,
          reporter: r.reporter?.name,
          team: r.team?.name,
          bounty: r.total_awarded_amount ? `$${r.total_awarded_amount}` : 'undisclosed',
          disclosed: r.disclosed_at,
          url: `https://hackerone.com/reports/${r.id}`,
        }));

        return { content: [{ type: 'text', text: JSON.stringify({ results: result }, null, 2) }] };
      } else {
        return { content: [{ type: 'text', text: 'Bugcrowd search is limited to program-scoped reports. Use the Bugcrowd web UI for search.' }] };
      }
    } catch (err) {
      return { content: [{ type: 'text', text: `Error searching: ${err.message}` }] };
    }
  }
);

// ─── Tool: duplicate_check ────────────────────────────────────────────────────

server.registerTool(
  'duplicate_check',
  {
    title: 'Quick Duplicate Check',
    description: 'Quick pre-investment duplicate check. Before spending hours on a potential finding, search for similar disclosed reports. Returns the count of similar reports and the most relevant matches.',
    inputSchema: {
      vulnClass: z.string().describe('Vulnerability class (e.g. "SSRF", "IDOR", "privilege escalation")'),
      technology: z.string().optional().describe('Technology stack (e.g. "GCP", "AWS", "Kubernetes", "GraphQL")'),
      targetDescription: z.string().optional().describe('Brief description of target (e.g. "Google Cloud Build", "Shopify API")'),
    },
  },
  async ({ vulnClass, technology, targetDescription }) => {
    try {
      let searchQuery = vulnClass;
      if (technology) searchQuery += ` ${technology}`;
      if (targetDescription) searchQuery += ` ${targetDescription}`;

      const query = `query($query: String!) {
        search(query: $query, type: HACKTIVITY, limit: 15) {
          edges { node { ... on DisclosedReport {
            id title severity team { handle name } disclosed_at total_awarded_amount
          }}}
          total_count
        }
      }`;

      const data = await h1GraphQL(query, { query: searchQuery });
      const reports = (data.search?.edges || []).map(e => e.node).filter(Boolean);
      const totalCount = data.search?.total_count || reports.length;

      const summary = {
        totalDisclosedReports: totalCount,
        topMatches: reports.slice(0, 10).map(r => ({
          title: r.title,
          severity: r.severity,
          program: r.team?.name,
          bounty: r.total_awarded_amount ? `$${r.total_awarded_amount}` : 'undisclosed',
          year: r.disclosed_at ? new Date(r.disclosed_at).getFullYear() : 'unknown',
        })),
        verdict: totalCount > 10 ? 'HIGH_RISK_OF_DUPLICATE — many similar reports exist. Verify your finding has a novel angle before investing time.' :
                 totalCount > 3 ? 'MODERATE_RISK — some similar reports exist. Check they do not cover your specific attack path.' :
                 totalCount > 0 ? 'LOW_RISK — a few similar reports. Likely still room for novel findings.' :
                 'CLEAR — no similar disclosed reports found. Green light to investigate.',
      };

      return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error checking duplicates: ${err.message}` }] };
    }
  }
);

// ─── Tool: program_info ───────────────────────────────────────────────────────

server.registerTool(
  'program_info',
  {
    title: 'Program Intelligence',
    description: 'Get detailed intelligence about a bug bounty program: bounty ranges, average payouts, response times, top bounty earners (hall of fame), number of reports resolved, and program trends.',
    inputSchema: {
      platform: z.enum(['hackerone', 'bugcrowd']).describe('Platform'),
      handle: z.string().describe('Program handle'),
    },
  },
  async ({ platform, handle }) => {
    try {
      if (platform === 'hackerone') {
        const query = `query($handle: String!) {
          team(handle: $handle) {
            name handle profile_description offers_bounties
            bounty_table { low medium high critical }
            report_subscription_state
            disclosure_status
            hall_of_fame(limit: 10) { edges { node {
              report { id title severity total_awarded_amount }
              reporter { name reputation }
            }}}
            stats {
              total_reports_resolved
              average_bounty_amount
              average_time_to_first_response_ms
              average_time_to_resolution_ms
              average_time_to_bounty_ms
            }
          }
        }`;

        const data = await h1GraphQL(query, { handle });
        if (!data.team) {
          return { content: [{ type: 'text', text: `Program "${handle}" not found.` }] };
        }

        const t = data.team;
        const result = {
          program: t.name,
          description: t.profile_description?.substring(0, 300),
          bounties: t.offers_bounties,
          bounty_table: t.bounty_table,
          disclosure: t.disclosure_status,
          stats: {
            reports_resolved: t.stats?.total_reports_resolved || 0,
            avg_bounty: t.stats?.average_bounty_amount ? `$${Math.round(t.stats.average_bounty_amount)}` : 'N/A',
            avg_first_response: t.stats?.average_time_to_first_response_ms
              ? `${Math.round(t.stats.average_time_to_first_response_ms / 3600000)} hours` : 'N/A',
            avg_resolution: t.stats?.average_time_to_resolution_ms
              ? `${Math.round(t.stats.average_time_to_resolution_ms / 86400000)} days` : 'N/A',
            avg_bounty_time: t.stats?.average_time_to_bounty_ms
              ? `${Math.round(t.stats.average_time_to_bounty_ms / 86400000)} days` : 'N/A',
          },
          top_bounties: (t.hall_of_fame?.edges || []).slice(0, 5).map(e => ({
            reporter: e.node?.reporter?.name,
            report: e.node?.report?.title,
            severity: e.node?.report?.severity,
            bounty: e.node?.report?.total_awarded_amount ? `$${e.node.report.total_awarded_amount}` : 'N/A',
          })),
        };

        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } else {
        const data = await cachedFetch(`https://bugcrowd.com/${handle}/program.json`, 3600000);
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      }
    } catch (err) {
      return { content: [{ type: 'text', text: `Error fetching program info: ${err.message}` }] };
    }
  }
);

// ─── Tool: my_submissions ─────────────────────────────────────────────────────

server.registerTool(
  'my_submissions',
  {
    title: 'My Submissions Status',
    description: 'Check the status of your own HackerOne submissions. Requires API authentication.',
    inputSchema: {
      platform: z.enum(['hackerone']).describe('Platform'),
      state: z.enum(['new', 'triaged', 'resolved', 'closed', 'all']).default('all').describe('Filter by state'),
      limit: z.number().default(10).describe('Max results'),
    },
  },
  async ({ platform, state, limit }) => {
    if (!config.h1_api_token) {
      return {
        content: [{
          type: 'text',
          text: 'H1 API token not configured. Create mcp-servers/h1-bugcrowd/config.json with your H1 username and API token from https://hackerone.com/settings/api_token.'
        }]
      };
    }

    try {
      const stateFilter = state === 'all' ? '' : `state:${state}`;
      const query = `query($state: ReportStateEnum, $limit: Int) {
        me {
          reports(state: $state, limit: $limit) {
            edges { node {
              id title state severity created_at triaged_at closed_at
              team { handle name } bounty_awarded_amount
            }}
          }
        }
      }`;

      const data = await h1GraphQL(query, {
        state: state === 'all' ? undefined : state.toUpperCase(),
        limit: Math.min(limit, 25),
      });

      const reports = (data.me?.reports?.edges || []).map(e => e.node).filter(Boolean);
      const result = reports.map(r => ({
        id: r.id,
        title: r.title,
        state: r.state,
        severity: r.severity,
        program: r.team?.name,
        bounty: r.bounty_awarded_amount ? `$${r.bounty_awarded_amount}` : 'pending',
        created: r.created_at,
        url: r.team?.handle ? `https://hackerone.com/reports/${r.id}` : null,
      }));

      return { content: [{ type: 'text', text: JSON.stringify({ reports: result }, null, 2) }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error fetching submissions: ${err.message}` }] };
    }
  }
);

// ─── Start HTTP Server ────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || '3101', 10);
const HOST = process.env.HOST || '127.0.0.1';

const app = createMcpExpressApp({ host: HOST });
const transport = new StreamableHTTPServerTransport({
  sessionIdGenerator: () => crypto.randomUUID(),
});

await server.connect(transport);

app.post('/mcp', async (req, res) => {
  try {
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: 'Internal MCP error' });
  }
});

app.get('/mcp', async (req, res) => {
  try {
    await transport.handleRequest(req, res, undefined);
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: 'Internal MCP error' });
  }
});

app.delete('/mcp', async (req, res) => {
  try {
    await transport.handleRequest(req, res, undefined);
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: 'Internal MCP error' });
  }
});

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    server: 'h1-bugcrowd',
    version: '1.0.0',
    authenticated: !!config.h1_api_token,
  });
});

app.listen(PORT, HOST, () => {
  console.log(`🐛 H1/Bugcrowd MCP Server running on http://${HOST}:${PORT}`);
  console.log(`   Endpoint: http://${HOST}:${PORT}/mcp`);
  console.log(`   Authenticated: ${!!config.h1_api_token}`);
  console.log(`   Tools: program_scope, search_reports, duplicate_check, program_info, my_submissions`);
});

process.on('SIGINT', async () => {
  await server.close();
  process.exit(0);
});
