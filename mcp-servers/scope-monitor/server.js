#!/usr/bin/env node
/**
 * Continuous Scope Monitor MCP — Level 5
 *
 * Monitors bug bounty program scope pages for changes. When a program adds
 * a new domain, API, or product — you get alerted before anyone else.
 *
 * Fresh scope = fresh bugs. Most hunters check scope manually, weeks apart.
 * This gives you a head start on every new asset.
 *
 * Architecture:
 *   Watch list → Periodic check → Scope snapshot → Diff → Alert if changed
 *
 * Tools exposed:
 *   - watch_program    — Start monitoring a program's scope
 *   - list_watched     — List all monitored programs
 *   - check_now        — Force immediate scope check on all programs
 *   - get_changes      — Show recent scope changes and additions
 *   - stop_watching    — Stop monitoring a program
 *
 * Resource exposed:
 *   - scope://changes  — Subscribe to scope change notifications
 *
 * Run:
 *   node mcp-servers/scope-monitor/server.js [--port 3102]
 *
 * The monitor runs checks on startup and then every 6 hours.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { z } from 'zod';
import { readFile, writeFile, mkdir, readdir, access, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const MONITOR_DIR = join(__dirname, 'data');
const SNAPSHOTS_DIR = join(MONITOR_DIR, 'snapshots');
const CHANGES_DIR = join(MONITOR_DIR, 'changes');
const WATCH_LIST_PATH = join(MONITOR_DIR, 'watch-list.json');

await mkdir(SNAPSHOTS_DIR, { recursive: true });
await mkdir(CHANGES_DIR, { recursive: true });

// ─── Watch List ───────────────────────────────────────────────────────────────

async function loadWatchList() {
  try {
    return JSON.parse(await readFile(WATCH_LIST_PATH, 'utf-8'));
  } catch {
    return { programs: {}, lastCheck: null };
  }
}

async function saveWatchList(wl) {
  wl.updated = new Date().toISOString();
  await writeFile(WATCH_LIST_PATH, JSON.stringify(wl, null, 2));
}

// ─── Scope Fetcher ────────────────────────────────────────────────────────────

async function fetchScope(platform, handle) {
  if (platform === 'hackerone') {
    // Fetch scope from H1 public team page
    const url = `https://hackerone.com/${handle}?type=team`;
    const res = await fetch(url, {
      headers: { 'Accept': 'text/html' },
    });
    const html = await res.text();

    // Extract scope from embedded JSON-LD or structured data
    const domains = [];
    const apiEndpoints = [];
    const sourceCode = [];
    const otherAssets = [];

    // Parse script tags for embedded data
    const scriptMatch = html.match(/<script[^>]*data-react-props[^>]*>([^<]+)<\/script>/gi);
    if (scriptMatch) {
      for (const script of scriptMatch) {
        const content = script.replace(/<[^>]+>/g, '');
        // Try to find scope-related JSON
        const jsonMatch = content.match(/"structured_scopes":\s*(\[.*?\])/);
        if (jsonMatch) {
          try {
            const scopes = JSON.parse(jsonMatch[1]);
            for (const s of scopes) {
              const asset = { type: s.asset_type, identifier: s.asset_identifier, bounty: s.eligible_for_bounty };
              if (s.asset_type === 'URL') domains.push(asset);
              else if (s.asset_type === 'API') apiEndpoints.push(asset);
              else if (s.asset_type === 'SOURCE_CODE') sourceCode.push(asset);
              else otherAssets.push(asset);
            }
          } catch {}
        }
      }
    }

    return {
      platform,
      handle,
      fetchedAt: new Date().toISOString(),
      assets: { domains, apiEndpoints, sourceCode, otherAssets },
      rawCount: domains.length + apiEndpoints.length + sourceCode.length + otherAssets.length,
    };
  } else if (platform === 'bugcrowd') {
    const url = `https://bugcrowd.com/${handle}/target_groups`;
    const res = await fetch(url, {
      headers: { 'Accept': 'application/json' },
    });
    const data = await res.json();
    return {
      platform,
      handle,
      fetchedAt: new Date().toISOString(),
      assets: data,
      rawCount: data?.target_groups?.length || 0,
    };
  }

  return null;
}

// ─── Scope Differ ─────────────────────────────────────────────────────────────

function diffScope(oldScope, newScope) {
  const changes = {
    added: [],
    removed: [],
    modified: [],
    timestamp: new Date().toISOString(),
  };

  if (!oldScope) {
    changes.added = newScope.assets?.domains || [];
    changes.note = 'Initial snapshot — no previous data to diff against.';
    return changes;
  }

  const oldDomains = new Set((oldScope.assets?.domains || []).map(d => d.identifier));
  const newDomains = new Set((newScope.assets?.domains || []).map(d => d.identifier));

  for (const d of (newScope.assets?.domains || [])) {
    if (!oldDomains.has(d.identifier)) {
      changes.added.push({ type: 'domain', identifier: d.identifier, bounty: d.bounty });
    }
  }
  for (const d of (oldScope.assets?.domains || [])) {
    if (!newDomains.has(d.identifier)) {
      changes.removed.push({ type: 'domain', identifier: d.identifier, bounty: d.bounty });
    }
  }

  // Check APIs
  const oldApis = new Set((oldScope.assets?.apiEndpoints || []).map(a => a.identifier));
  const newApis = new Set((newScope.assets?.apiEndpoints || []).map(a => a.identifier));
  for (const a of (newScope.assets?.apiEndpoints || [])) {
    if (!oldApis.has(a.identifier)) {
      changes.added.push({ type: 'api', identifier: a.identifier, bounty: a.bounty });
    }
  }

  const totalChanges = changes.added.length + changes.removed.length + changes.modified.length;
  changes.significant = totalChanges > 0;
  changes.summary = totalChanges > 0
    ? `${changes.added.length} added, ${changes.removed.length} removed`
    : 'No changes detected';

  return changes;
}

// ─── Monitor Engine ───────────────────────────────────────────────────────────

async function checkAllPrograms() {
  const wl = await loadWatchList();
  const results = [];

  for (const [id, program] of Object.entries(wl.programs)) {
    try {
      const newScope = await fetchScope(program.platform, program.handle);
      if (!newScope) continue;

      // Load previous snapshot
      const snapshotPath = join(SNAPSHOTS_DIR, `${id}.json`);
      let oldScope = null;
      try { oldScope = JSON.parse(await readFile(snapshotPath, 'utf-8')); } catch {}

      // Diff
      const changes = diffScope(oldScope, newScope);

      // Save new snapshot
      await writeFile(snapshotPath, JSON.stringify(newScope, null, 2));

      // Save changes if significant
      if (changes.significant) {
        const changePath = join(CHANGES_DIR, `${id}-${Date.now()}.json`);
        await writeFile(changePath, JSON.stringify(changes, null, 2));
        program.lastChange = changes.timestamp;
        program.totalChanges = (program.totalChanges || 0) + 1;
      }

      program.lastCheck = new Date().toISOString();
      results.push({ id, handle: program.handle, platform: program.platform, changes });
    } catch (err) {
      results.push({ id, handle: program.handle, platform: program.platform, error: err.message });
    }
  }

  wl.lastCheck = new Date().toISOString();
  await saveWatchList(wl);

  return results;
}

// ─── MCP Server ───────────────────────────────────────────────────────────────

const server = new McpServer({
  name: 'scope-monitor',
  version: '1.0.0',
  description: 'Continuous scope monitor for bug bounty programs. Tracks scope changes, alerts on new assets, and provides historical scope data.',
});

// ─── Tool: watch_program ──────────────────────────────────────────────────────

server.registerTool(
  'watch_program',
  {
    title: 'Watch Program Scope',
    description: 'Start monitoring a bug bounty program for scope changes. The monitor will periodically check for new domains, APIs, and assets. You get alerted when scope changes.',
    inputSchema: {
      platform: z.enum(['hackerone', 'bugcrowd']).describe('Platform'),
      handle: z.string().describe('Program handle (e.g. "google", "shopify")'),
      label: z.string().optional().describe('Custom label for this watch (defaults to handle)'),
    },
  },
  async ({ platform, handle, label }) => {
    const wl = await loadWatchList();
    const id = `${platform}_${handle}`;

    if (wl.programs[id]) {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            message: `Already watching ${platform}/${handle}.`,
            program: wl.programs[id],
          }, null, 2)
        }]
      };
    }

    // Initial scope fetch
    const initialScope = await fetchScope(platform, handle);

    wl.programs[id] = {
      platform,
      handle,
      label: label || handle,
      addedAt: new Date().toISOString(),
      lastCheck: new Date().toISOString(),
      lastChange: null,
      totalChanges: 0,
    };

    await saveWatchList(wl);

    // Save initial snapshot
    if (initialScope) {
      await writeFile(
        join(SNAPSHOTS_DIR, `${id}.json`),
        JSON.stringify(initialScope, null, 2)
      );
    }

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          message: `Now watching ${platform}/${handle} for scope changes.`,
          initialAssets: initialScope?.rawCount || 0,
          checkInterval: '6 hours',
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: list_watched ───────────────────────────────────────────────────────

server.registerTool(
  'list_watched',
  {
    title: 'List Watched Programs',
    description: 'Show all programs being monitored for scope changes.',
  },
  async () => {
    const wl = await loadWatchList();
    const programs = Object.entries(wl.programs).map(([id, p]) => ({
      id,
      platform: p.platform,
      handle: p.handle,
      label: p.label,
      watchingSince: p.addedAt,
      lastCheck: p.lastCheck,
      lastChange: p.lastChange,
      totalChanges: p.totalChanges,
    }));

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          programs,
          count: programs.length,
          lastGlobalCheck: wl.lastCheck,
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: check_now ──────────────────────────────────────────────────────────

server.registerTool(
  'check_now',
  {
    title: 'Force Scope Check',
    description: 'Force an immediate scope check on all monitored programs. Use this when you want to check for changes right now rather than waiting for the periodic check.',
  },
  async () => {
    const results = await checkAllPrograms();

    const alerts = results
      .filter(r => r.changes?.significant)
      .map(r => ({
        program: r.handle,
        summary: r.changes.summary,
        added: r.changes.added.map(a => a.identifier),
      }));

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          checked: results.length,
          alerts: alerts.length,
          results: results.map(r => ({
            program: r.handle,
            changes: r.changes?.summary || 'error',
            error: r.error,
          })),
          alerts_detail: alerts,
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: get_changes ────────────────────────────────────────────────────────

server.registerTool(
  'get_changes',
  {
    title: 'Recent Scope Changes',
    description: 'Get recent scope changes across all monitored programs. Shows what was added, removed, or modified. Fresh additions are YOUR opportunity — be first to test new scope.',
    inputSchema: {
      platform: z.string().optional().describe('Filter by platform (hackerone/bugcrowd)'),
      handle: z.string().optional().describe('Filter by specific program handle'),
      since: z.string().optional().describe('Show changes since ISO date (e.g. "2026-08-01")'),
    },
  },
  async ({ platform, handle, since }) => {
    const changes = [];
    try {
      const files = await readdir(CHANGES_DIR);
      for (const file of files.sort().reverse()) {
        // Filter by platform and handle
        if (platform && !file.startsWith(platform)) continue;
        if (handle && !file.includes(handle)) continue;

        const changeData = JSON.parse(await readFile(join(CHANGES_DIR, file), 'utf-8'));
        if (since && new Date(changeData.timestamp) < new Date(since)) continue;

        // Extract program name from filename: 'h1_shopify-1234567890.json' → 'h1/shopify'
        const programName = file.replace('.json', '').split('-').slice(0, -1).join('-') || file;
        changes.push({
          program: programName,
          ...changeData,
        });

        if (changes.length >= 20) break;
      }
    } catch {}

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          changes,
          count: changes.length,
          tip: changes.length === 0
            ? 'No changes detected yet. Add programs with watch_program and run check_now.'
            : 'New domains/APIs in "added" are fresh hunting ground. Test them before others do.',
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: stop_watching ──────────────────────────────────────────────────────

server.registerTool(
  'stop_watching',
  {
    title: 'Stop Watching',
    description: 'Stop monitoring a program for scope changes.',
    inputSchema: {
      platform: z.enum(['hackerone', 'bugcrowd']).describe('Platform'),
      handle: z.string().describe('Program handle'),
    },
  },
  async ({ platform, handle }) => {
    const wl = await loadWatchList();
    const id = `${platform}_${handle}`;

    if (!wl.programs[id]) {
      return { content: [{ type: 'text', text: `Not watching ${platform}/${handle}.` }] };
    }

    delete wl.programs[id];
    await saveWatchList(wl);

    return { content: [{ type: 'text', text: `Stopped watching ${platform}/${handle}. Snapshots preserved.` }] };
  }
);

// ─── Start Server + Background Check Timer ────────────────────────────────────

const PORT = parseInt(process.env.PORT || '3102', 10);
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
  res.json({ status: 'ok', server: 'scope-monitor', version: '1.0.0' });
});

app.listen(PORT, HOST, async () => {
  console.log(`👁️  Scope Monitor MCP Server running on http://${HOST}:${PORT}`);
  console.log(`   Endpoint: http://${HOST}:${PORT}/mcp`);
  console.log(`   Tools: watch_program, list_watched, check_now, get_changes, stop_watching`);

  // Run initial check
  const wl = await loadWatchList();
  if (Object.keys(wl.programs).length > 0) {
    console.log(`   Running initial check on ${Object.keys(wl.programs).length} programs...`);
    const results = await checkAllPrograms();
    const alerts = results.filter(r => r.changes?.significant);
    if (alerts.length > 0) {
      console.log(`   🚨 ${alerts.length} program(s) have scope changes!`);
      for (const a of alerts) {
        console.log(`      ${a.handle}: ${a.changes.summary}`);
      }
    }
  }

  // Schedule periodic checks (every 6 hours)
  setInterval(async () => {
    console.log(`[${new Date().toISOString()}] Running periodic scope check...`);
    const results = await checkAllPrograms();
    const alerts = results.filter(r => r.changes?.significant);
    if (alerts.length > 0) {
      console.log(`🚨 ${alerts.length} program(s) have scope changes!`);
    }
  }, 6 * 60 * 60 * 1000);
});

process.on('SIGINT', async () => {
  console.log('\nShutting down scope monitor...');
  await server.close();
  process.exit(0);
});
