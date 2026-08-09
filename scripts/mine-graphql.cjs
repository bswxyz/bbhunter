#!/usr/bin/env node
// Extract GraphQL query documents (template literals) + probe the anonymous endpoint.
// Usage: node mine-graphql.cjs [bundle-url]
const URL = process.argv[2] || 'https://hackerone.com/assets/static/app-BJnnhwFg.js';

(async () => {
  const res = await fetch(URL, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' } });
  const js = await res.text();
  console.log(`Bundle: ${js.length} bytes`);

  // GraphQL docs as template literals: `query ... ` / `query ... {` blocks
  const docs = js.match(/`(?:query|mutation)\s+[^`]{100,2500}`/g) || [];
  console.log(`\nTemplate docs found: ${docs.length}`);
  const interesting = docs.filter(d => /Hacktivity|HACKTIVITY|search\s*\(/.test(d));
  console.log(`Hacktivity/search docs: ${interesting.length}`);
  for (const d of interesting.slice(0, 5)) {
    console.log('\n=== DOC ===\n' + d.slice(0, 2000) + '\n');
  }

  // gv() — what suffix does it append?
  const gv = js.match(/gv=function\(\)\{[^}]*\}/);
  console.log('\n--- gv() impl ---');
  console.log(gv ? gv[0] : 'not found');
})();
