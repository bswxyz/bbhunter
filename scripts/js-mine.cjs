#!/usr/bin/env node
// Download a JS bundle and grep for endpoint strings.
// Usage: node js-mine.cjs <url> <pattern>
const [url, pattern] = process.argv.slice(2);

(async () => {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' } });
  const js = await res.text();
  console.log(`Fetched ${js.length} bytes from ${url}`);

  if (js.length < 2000) { console.log(js); return; }

  const re = new RegExp(pattern, 'gi');
  const found = new Set();
  let m;
  while ((m = re.exec(js)) && found.size < 60) found.add(m[0]);
  console.log([...found].slice(0, 60).join('\n'));
})();
