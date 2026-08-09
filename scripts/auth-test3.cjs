#!/usr/bin/env node
// Probe: (a) raw token as full Basic credential, (b) public hacktivity endpoints without auth.
const TOKEN = 'ASzclWO2xRabRPjUO29CmzDaP4PL59M9uL1xunjqLAE=';

async function probe(label, url, opts = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36', ...(opts.headers || {}) },
      ...opts.fetchOpts,
    });
    const ct = res.headers.get('content-type') || '';
    const body = await res.text();
    console.log(`${label} -> ${res.status} [${ct.split(';')[0]}] ${body.slice(0, 140).replace(/\n/g, ' ')}`);
  } catch (e) { console.log(`${label} -> ERR: ${e.message}`); }
}

(async () => {
  // (a) token as the entire Basic credential (in case it's pre-encoded identifier:value)
  await probe('basic raw-token  ', 'https://api.hackerone.com/v1/hackers/me', {
    headers: { Authorization: 'Basic ' + TOKEN },
  });
  // (b) public hacktivity surface
  await probe('hacktivity page  ', 'https://hackerone.com/hacktivity?sort_type=latest_disclosable_activity_at&filter=type:public&page=1');
  await probe('hacktivity.json  ', 'https://hackerone.com/hacktivity/hacktivity_search.json?query=&sort_type=latest_disclosable_activity_at&filter=type:public&page=1');
  await probe('hacktivity feed  ', 'https://hackerone.com/hacktivity/feed');
})();
