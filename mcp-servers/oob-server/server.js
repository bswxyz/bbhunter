#!/usr/bin/env node
/**
 * OOB (Out-of-Band) Callback Server — Gap Fill #5
 *
 * Minimal callback listener for detecting blind vulnerabilities:
 *   - Blind SSRF (target fetches your callback URL)
 *   - Blind XXE (XML parser phones home)
 *   - Blind SQLi (out-of-band data exfiltration via DNS/HTTP)
 *   - Command injection (curl/wget callback)
 *   - Server-side request forgery via webhooks
 *
 * Architecture:
 *   HTTP listener on :3103 (MCP endpoint)
 *   Callback listener on :8888 (catches all callbacks)
 *   DNS placeholder (delegate NS to a real interactsh instance)
 *
 * Every callback is logged to ~/.bugbounty/oob-logs/ with:
 *   - Full request (headers, body, query params, source IP)
 *   - Timestamp
 *   - Correlation ID (so you know which payload triggered it)
 *
 * Tools exposed:
 *   - generate_payload — Create a unique callback URL with a correlation ID
 *   - check_callbacks — Check if a callback was received (by correlation ID)
 *   - list_callbacks  — List all received callbacks (optionally filtered)
 *   - clear_callbacks — Clear old callback logs
 *
 * Run:
 *   node mcp-servers/oob-server/server.js
 *   Callback URL base: http://<your-ip>:8888
 *
 * ⚠️  For production use, expose port 8888 via ngrok/tunnel so targets can reach you.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { z } from 'zod';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir, networkInterfaces } from 'node:os';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const OOB_DIR = join(BUGBOUNTY_DIR, 'oob-logs');

await mkdir(OOB_DIR, { recursive: true });

// ─── In-memory callback registry (fast lookups) ────────────────────────────────

const callbacks = new Map(); // corrId → { timestamp, request }
let callbackCount = 0;

// ─── Callback HTTP Server (port 8888) ──────────────────────────────────────────

const CALLBACK_PORT = parseInt(process.env.OOB_PORT || '8888', 10);

const callbackServer = createServer(async (req, res) => {
  const corrId = req.headers['x-oob-id'] || req.url?.split('?')[1]?.match(/id=([^&]+)/)?.[1] || 'unknown';
  const body = await new Promise(resolve => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
  });

  const entry = {
    correlationId: corrId,
    timestamp: new Date().toISOString(),
    method: req.method,
    url: req.url,
    headers: req.headers,
    body: body?.substring(0, 4096) || '',
    sourceIp: req.socket?.remoteAddress || 'unknown',
    sourcePort: req.socket?.remotePort || 0,
  };

  // In-memory
  callbacks.set(corrId, entry);
  // Also track by count for listing
  callbacks.set(`__${++callbackCount}`, entry);

  // Persist to disk
  const logFile = join(OOB_DIR, `${corrId.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
  await writeFile(logFile, JSON.stringify(entry, null, 2));

  console.log(`📡 Callback received: ${corrId} from ${entry.sourceIp} — ${req.method} ${req.url}`);

  // Always respond 200 + fake image (avoids suspicion on SSRF blind checks)
  res.writeHead(200, { 'Content-Type': 'image/gif' });
  res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
});

callbackServer.listen(CALLBACK_PORT, '0.0.0.0', () => {
  console.log(`📡 OOB Callback listener on http://0.0.0.0:${CALLBACK_PORT}`);
  console.log(`   Set OOB_URL env var or use a tunnel (ngrok, cloudflared) to expose this.`);
});

// ─── Determine callback base URL ───────────────────────────────────────────────

function getCallbackBase() {
  if (process.env.OOB_URL) return process.env.OOB_URL;
  // Try to determine local IP
  const ifaces = networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return `http://${iface.address}:${CALLBACK_PORT}`;
      }
    }
  }
  return `http://127.0.0.1:${CALLBACK_PORT}`;
}

// ─── MCP Server ───────────────────────────────────────────────────────────────

const server = new McpServer({
  name: 'oob-server',
  version: '1.0.0',
  description: 'Out-of-band callback detection for blind vulnerabilities (SSRF, XXE, blind SQLi, command injection). Generates unique callback URLs and checks for received callbacks.',
});

// ─── Tool: generate_payload ───────────────────────────────────────────────────

server.registerTool(
  'generate_payload',
  {
    title: 'Generate Callback Payload',
    description: 'Generate a unique callback URL with a correlation ID. Use this when testing for blind SSRF, XXE, command injection, or any out-of-band vulnerability. The correlation ID lets you check if the callback was received.',
    inputSchema: {
      label: z.string().describe('Human-readable label for this callback attempt (e.g. "ssrf-webhook-endpoint", "xxe-file-upload")'),
      target: z.string().optional().describe('Target identifier (e.g. program name)'),
      payloadType: z.enum(['http', 'dns', 'both']).default('http').describe('Callback type — http triggers on URL fetch, dns on hostname resolution'),
    },
  },
  async ({ label, target, payloadType }) => {
    const corrId = `${label}-${randomBytes(4).toString('hex')}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    const base = process.env.OOB_URL || `http://127.0.0.1:${CALLBACK_PORT}`;

    const payloads = {
      correlationId: corrId,
      label,
      target: target || 'unknown',
      generated: new Date().toISOString(),
      http: payloadType === 'http' || payloadType === 'both' ? {
        url: `${base}/${corrId}`,
        curl: `curl ${base}/${corrId} -H "X-OOB-ID: ${corrId}"`,
        ssrf_payload: `${base}/${corrId}`,
      } : null,
      dns: payloadType === 'dns' || payloadType === 'both' ? {
        domain: `${corrId}.${base.replace(/^https?:\/\//, '').replace(/:\d+$/, '')}`,
      } : null,
      tip: 'Use check_callbacks with this correlationId to see if the target reached out.',
    };

    return {
      content: [{
        type: 'text',
        text: JSON.stringify(payloads, null, 2)
      }]
    };
  }
);

// ─── Tool: check_callbacks ────────────────────────────────────────────────────

server.registerTool(
  'check_callbacks',
  {
    title: 'Check for Callbacks',
    description: 'Check if a specific callback was received. Pass the correlationId from generate_payload. Returns the full HTTP request if the callback was received, or "not yet received" if not.',
    inputSchema: {
      correlationId: z.string().describe('The correlation ID from generate_payload'),
    },
  },
  async ({ correlationId }) => {
    const entry = callbacks.get(correlationId);

    if (entry) {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            received: true,
            correlationId,
            timestamp: entry.timestamp,
            sourceIp: entry.sourceIp,
            method: entry.method,
            url: entry.url,
            headers: entry.headers,
            body: entry.body?.substring(0, 2000),
            verdict: '🎯 Callback received! Blind interaction confirmed. Document this for your report.',
          }, null, 2)
        }]
      };
    }

    // Check disk (persisted across restarts)
    try {
      const logFile = join(OOB_DIR, `${correlationId.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
      const diskEntry = JSON.parse(await readFile(logFile, 'utf-8'));
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            received: true,
            correlationId,
            timestamp: diskEntry.timestamp,
            sourceIp: diskEntry.sourceIp,
            note: 'Callback was received previously (loaded from disk).',
            verdict: '🎯 Blind interaction confirmed!',
          }, null, 2)
        }]
      };
    } catch {}

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          received: false,
          correlationId,
          message: 'No callback received yet. The payload may not have been triggered, or the target cannot reach your callback server. Ensure port 8888 is reachable (use ngrok if needed).',
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: list_callbacks ─────────────────────────────────────────────────────

server.registerTool(
  'list_callbacks',
  {
    title: 'List All Callbacks',
    description: 'List all received OOB callbacks, optionally filtered by target. Shows what blind interactions have been detected so far.',
    inputSchema: {
      target: z.string().optional().describe('Filter by target'),
      limit: z.number().default(20).describe('Max results'),
    },
  },
  async ({ target, limit }) => {
    const results = [];
    callbacks.forEach((entry, key) => {
      if (key.startsWith('__')) return; // skip count index
      if (target && !entry.correlationId.includes(target)) return;
      results.push({
        correlationId: key,
        timestamp: entry.timestamp,
        sourceIp: entry.sourceIp,
        method: entry.method,
        url: entry.url?.substring(0, 100),
      });
    });

    results.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          callbacks: results.slice(0, limit),
          total: results.length,
          tip: 'Use check_callbacks with a specific correlationId to get full request details.',
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: clear_callbacks ────────────────────────────────────────────────────

server.registerTool(
  'clear_callbacks',
  {
    title: 'Clear Callback Logs',
    description: 'Clear old callback logs. Useful between targets to keep things clean.',
    inputSchema: {
      olderThan: z.string().optional().describe('Clear callbacks older than this ISO date (e.g. "2026-08-01")'),
    },
  },
  async ({ olderThan }) => {
    let cleared = 0;
    const files = await readdir(OOB_DIR).catch(() => []);

    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const filePath = join(OOB_DIR, file);
      try {
        const entry = JSON.parse(await readFile(filePath, 'utf-8'));
        if (olderThan && new Date(entry.timestamp) >= new Date(olderThan)) continue;
        // Don't actually delete from disk (keep history), just clear memory
      } catch {}
    }

    // Clear in-memory
    const keysToDelete = [];
    callbacks.forEach((_, key) => {
      if (!key.startsWith('__')) keysToDelete.push(key);
    });
    for (const key of keysToDelete) {
      callbacks.delete(key);
    }

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          cleared_memory: keysToDelete.length,
          note: 'In-memory callbacks cleared. Disk logs preserved in ~/.bugbounty/oob-logs/.',
        }, null, 2)
      }]
    };
  }
);

// ─── Start MCP HTTP Server ────────────────────────────────────────────────────

const MCP_PORT = parseInt(process.env.PORT || '3103', 10);
const HOST = process.env.HOST || '127.0.0.1';

const app = createMcpExpressApp({ host: HOST });
const transport = new StreamableHTTPServerTransport({
  sessionIdGenerator: () => randomBytes(16).toString('hex'),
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
    server: 'oob-server',
    version: '1.0.0',
    callbackPort: CALLBACK_PORT,
    callbacksReceived: callbacks.size,
  });
});

app.listen(MCP_PORT, HOST, () => {
  console.log(`📡 OOB Callback MCP Server running on http://${HOST}:${MCP_PORT}`);
  console.log(`   Endpoint: http://${HOST}:${MCP_PORT}/mcp`);
  console.log(`   Health:   http://${HOST}:${MCP_PORT}/health`);
  console.log(`   Tools:    generate_payload, check_callbacks, list_callbacks, clear_callbacks`);
});

process.on('SIGINT', async () => {
  console.log('\nShutting down OOB server...');
  callbackServer.close();
  await server.close();
  process.exit(0);
});
