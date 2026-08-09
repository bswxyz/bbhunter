#!/usr/bin/env node
// Bulk pull of critical disclosed reports from HackerOne via the local MCP server.
// One MCP session, N search_reports calls. Writes raw JSONL corpus to disk.
// Usage: node corpus-pull.cjs <port> <outfile.jsonl> ["q1" "q2" ...]
const PORT = process.argv[2];
const OUTFILE = process.argv[3];
const QUERIES = process.argv.slice(4);
const URL = `http://127.0.0.1:${PORT}/mcp`;
const fs = require('fs');

async function post(body, sessionId) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  const res = await fetch(URL, { method: 'POST', headers, body: JSON.stringify(body) });
  const raw = await res.text();
  let parsed;
  if (res.headers.get('content-type')?.includes('text/event-stream')) {
    const frames = raw.split('\n\n').filter(f => f.includes('data:'));
    parsed = JSON.parse(frames[frames.length - 1].split('\n').find(l => l.startsWith('data:')).slice(5).trim());
  } else {
    parsed = JSON.parse(raw);
  }
  return { parsed, sessionId: res.headers.get('mcp-session-id') || sessionId };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const out = fs.openSync(OUTFILE, 'a');
  const init = await post({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'corpus-builder', version: '1.0' } },
  });
  const sessionId = init.sessionId;
  if (!sessionId) { console.error('NO SESSION ID:', JSON.stringify(init.parsed)); process.exit(2); }
  try { await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, sessionId); } catch {}

  let total = 0, failed = 0;
  for (const q of QUERIES) {
    const call = await post({
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'search_reports', arguments: { platform: 'hackerone', query: q, severity: 'critical', limit: 25 } },
    }, sessionId);
    if (call.parsed?.error) { failed++; console.error(`FAIL ${q}: ${call.parsed.error.message}`); continue; }
    const text = call.parsed?.result?.content?.find(c => c.type === 'text')?.text;
    let reports = [];
    try { reports = JSON.parse(text)?.results || []; } catch {}
    for (const r of reports) {
      fs.writeSync(out, JSON.stringify({ query: q, ...r }) + '\n');
      total++;
    }
    console.log(`+${reports.length} (${total} total)  <- ${q}`);
    await sleep(300); // be gentle with H1 rate limits
  }
  fs.closeSync(out);
  console.log(`\nDONE: ${total} reports written to ${OUTFILE}, ${failed} query failures`);
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
