#!/usr/bin/env node
// Find hacktivity query fragments in the bundle by field-name grep, then probe /graphql.
const URL = 'https://hackerone.com/assets/static/app-BJnnhwFg.js';

(async () => {
  const res = await fetch(URL, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' } });
  const js = await res.text();

  for (const needle of ['total_awarded_amount', 'disclosed_at', 'severity_rating', 'HACKTIVITY', 'hacktivity']) {
    const idx = js.indexOf(needle);
    if (idx >= 0) {
      const ctx = js.slice(Math.max(0, idx - 400), idx + 400).replace(/\n/g, ' ');
      console.log(`\n=== ${needle} @ ${idx} ===\n${ctx}`);
    } else {
      console.log(`\n=== ${needle}: NOT FOUND in app bundle ===`);
    }
  }
})();
