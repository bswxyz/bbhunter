#!/usr/bin/env node
// Minimal MCP streamable-HTTP client for local bug bounty servers.
// Caches the MCP session id per port, handles JSON + SSE responses.
// Usage: node mcp-call.js <port> <tool> '<json-args>'
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = process.argv[2];
const TOOL = process.argv[3];
const ARGS = JSON.parse(process.argv[4] || '{}');
const URL = `http://127.0.0.1:${PORT}/mcp`;
const SESSION_FILE = path.join(os.tmpdir(), `mcp-session-${PORT}.txt`);

const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

async function post(body, sessionId) {
  const headers = { ...JSON_HEADERS };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  const res = await fetch(URL, { method: 'POST', headers, body: JSON.stringify(body) });
  const raw = await res.text();
  let parsed;
  if (res.headers.get('content-type')?.includes('text/event-stream')) {
    const frames = raw.split('\n\n').filter(f => f.includes('data:'));
    const last = frames[frames.length - 1];
    const dataLine = last.split('\n').find(l => l.startsWith('data:'));
    parsed = JSON.parse(dataLine.slice(5).trim());
  } else {
    parsed = JSON.parse(raw);
  }
  return { parsed, sessionId: res.headers.get('mcp-session-id') || sessionId };
}

async function main() {
  let sessionId = '';
  try { sessionId = fs.readFileSync(SESSION_FILE, 'utf-8').trim(); } catch {}

  // initialize once per session
  if (!sessionId) {
    const init = await post({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'corpus-builder', version: '1.0' } },
    });
    sessionId = init.sessionId;
    if (!sessionId && init.parsed?.error) {
      // server says "already initialized" but gave no id — restart its session by any means:
      if (init.parsed.error.message?.includes('already initialized')) {
        console.error('SERVER_STATE_RESET_NEEDED');
        process.exit(3);
      }
      console.error('INIT ERROR:', init.parsed.error);
      process.exit(2);
    }
    fs.writeFileSync(SESSION_FILE, sessionId);
    try { await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, sessionId); } catch {}
  }

  const call = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: TOOL, arguments: ARGS } }, sessionId);
  const body = call.parsed;
  if (body.error) {
    console.error('TOOL ERROR:', JSON.stringify(body.error, null, 2));
    process.exit(4);
  }
  const text = body?.result?.content?.find(c => c.type === 'text')?.text;
  if (text) {
    try { console.log(JSON.stringify(JSON.parse(text), null, 2)); }
    catch { console.log(text); }
  } else {
    console.log(JSON.stringify(body, null, 2));
  }
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
