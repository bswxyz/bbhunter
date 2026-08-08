#!/usr/bin/env node
/**
 * OOB (Out-of-Band) Callback Server
 *
 * Minimal callback listener for detecting blind vulnerabilities:
 *   - Blind SSRF (target fetches your callback URL)
 *   - Blind XXE (XML parser phones home)
 *   - Blind SQLi (out-of-band data exfiltration via DNS/HTTP)
 *   - Command injection (curl/wget callback)
 *
 * Tools exposed:
 *   - generate_payload — Create a unique callback URL with a correlation ID
 *   - check_callbacks — Check if a callback was received (by correlation ID)
 *   - list_callbacks  — List all received callbacks
 *   - clear_callbacks — Clear old callback logs
 *
 * Run: node mcp-servers/oob-server/server.js
 * Callback URL base: http://<your-ip>:8888
 *
 * Expose port 8888 via ngrok/tunnel so targets can reach you.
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

const callbacks = new Map();
let callbackCount = 0;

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

  callbacks.set(corrId, entry);
  callbacks.set(`__${++callbackCount}`, entry);

  const logFile = join(OOB_DIR, `${corrId.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
  await writeFile(logFile, JSON.stringify(entry, null, 2));

  console.log(`Callback received: ${corrId} from ${entry.sourceIp}`);

  res.writeHead(200, { 'Content-Type': 'image/gif' });
  res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
});

callbackServer.listen(CALLBACK_PORT, '0.0.0.0', () => {
  console.log(`OOB Callback listener on http://0.0.0.0:${CALLBACK_PORT}`);
});

function getCallbackBase() {
  if (process.env.OOB_URL) return process.env.OOB_URL;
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

const server = new McpServer({
  name: 'oob-server',
  version: '1.0.0',
  description: 'Out-of-band callback detection for blind vulnerabilities (SSRF, XXE, blind SQLi, command injection).',
});

server.registerTool('generate_payload', {
  title: 'Generate Callback Payload',
  description: 'Generate a unique callback URL with a correlation ID for blind vulnerability testing.',
  inputSchema: {
    label: z.string().describe('Human-readable label (e.g. "ssrf-webhook-endpoint")'),
    target: z.string().optional().describe('Target identifier'),
    payloadType: z.enum(['http', 'dns', 'both']).default('http'),
  },
}, async ({ label, target, payloadType }) => {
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
  };

  return { content: [{ type: 'text', text: JSON.stringify(payloads, null, 2) }] };
});

server.registerTool('check_callbacks', {
  title: 'Check for Callbacks',
  description: 'Check if a specific callback was received by correlation ID.',
  inputSchema: { correlationId: z.string() },
}, async ({ correlationId }) => {
  const entry = callbacks.get(correlationId);
  if (entry) {
    return { content: [{ type: 'text', text: JSON.stringify({
      received: true, correlationId, timestamp: entry.timestamp,
      sourceIp: entry.sourceIp, method: entry.method, url: entry.url,
      verdict: 'Blind interaction confirmed!',
    }, null, 2) }] };
  }
  return { content: [{ type: 'text', text: JSON.stringify({
    received: false, correlationId,
    message: 'No callback received yet.',
  }, null, 2) }] };
});

server.registerTool('list_callbacks', {
  title: 'List All Callbacks',
  description: 'List all received OOB callbacks.',
  inputSchema: { target: z.string().optional(), limit: z.number().default(20) },
}, async ({ target, limit }) => {
  const results = [];
  callbacks.forEach((entry, key) => {
    if (key.startsWith('__')) return;
    if (target && !entry.correlationId.includes(target)) return;
    results.push({ correlationId: key, timestamp: entry.timestamp, sourceIp: entry.sourceIp });
  });
  results.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  return { content: [{ type: 'text', text: JSON.stringify({ callbacks: results.slice(0, limit), total: results.length }, null, 2) }] };
});

server.registerTool('clear_callbacks', {
  title: 'Clear Callback Logs',
  description: 'Clear old callback logs.',
  inputSchema: { olderThan: z.string().optional() },
}, async () => {
  const keysToDelete = [];
  callbacks.forEach((_, key) => { if (!key.startsWith('__')) keysToDelete.push(key); });
  for (const key of keysToDelete) callbacks.delete(key);
  return { content: [{ type: 'text', text: JSON.stringify({ cleared_memory: keysToDelete.length, note: 'Disk logs preserved.' }, null, 2) }] };
});

const MCP_PORT = parseInt(process.env.PORT || '3103', 10);
const HOST = process.env.HOST || '127.0.0.1';

const app = createMcpExpressApp({ host: HOST });
const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomBytes(16).toString('hex') });

await server.connect(transport);

app.post('/mcp', async (req, res) => { await transport.handleRequest(req, res, req.body).catch(() => {}); });
app.get('/mcp', async (req, res) => { await transport.handleRequest(req, res, undefined).catch(() => {}); });
app.delete('/mcp', async (req, res) => { await transport.handleRequest(req, res, undefined).catch(() => {}); });
app.get('/health', (_req, res) => { res.json({ status: 'ok', server: 'oob-server', version: '1.0.0' }); });

app.listen(MCP_PORT, HOST, () => {
  console.log(`OOB Callback MCP Server running on http://${HOST}:${MCP_PORT}`);
});

process.on('SIGINT', async () => {
  callbackServer.close();
  await server.close();
  process.exit(0);
});
