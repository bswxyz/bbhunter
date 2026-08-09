#!/usr/bin/env node
// Fetch one hacktivity page (server-rendered HTML) and extract disclosed reports.
// Usage: node fetch-hacktivity.cjs <page> [outfile]
const fs = require('fs');

const PAGE = process.argv[2] || '1';
const OUT = process.argv[3] || `/tmp/hacktivity-${PAGE}.html`;

const url = `https://hackerone.com/hacktivity?sort_type=latest_disclosable_activity_at&filter=type:public&page=${PAGE}`;

async function main() {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36', Accept: 'text/html,application/xhtml+xml' },
  });
  const html = await res.text();
  fs.writeFileSync(OUT, html);
  console.log(`Page ${PAGE}: HTTP ${res.status}, ${html.length} bytes -> ${OUT}`);

  // quick signals
  const reportLinks = html.match(/hackerone\.com\/reports\/\d+/g) || [];
  const sev = html.match(/severity[":\s]+[a-z]+/gi) || [];
  console.log(`Report links in page: ${reportLinks.length}`);
  console.log(`Severity mentions: ${sev.slice(0, 5).join(', ')}`);
}

main().catch(e => { console.error('ERR:', e.message); process.exit(1); });
