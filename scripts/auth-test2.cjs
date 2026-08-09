#!/usr/bin/env node
// Discriminating auth test: REST /v1/hackers/me with multiple auth formats.
// 200 = auth OK. 401 = format wrong. Also probes what the API requires.
const TOKEN = 'ASzclWO2xRabRPjUO29CmzDaP4PL59M9uL1xunjqLAE=';
const REST = 'https://api.hackerone.com/v1/hackers/me';

async function attempt(label, authHeader) {
  try {
    const res = await fetch(REST, {
      headers: { Authorization: authHeader, 'User-Agent': 'bb-knowledge-base/1.0' },
    });
    const body = await res.text();
    console.log(`${label} -> ${res.status}: ${body.slice(0, 160)}`);
  } catch (e) { console.log(`${label} -> ERR: ${e.message}`); }
}

(async () => {
  await attempt('no-auth          ', '');
  await attempt('basic user:token ', 'Basic ' + Buffer.from(`biswas_khatiwada:${TOKEN}`).toString('base64'));
  await attempt('basic token:token', 'Basic ' + Buffer.from(`${TOKEN}:${TOKEN}`).toString('base64'));
  await attempt('basic token:     ', 'Basic ' + Buffer.from(`${TOKEN}:`).toString('base64'));
  await attempt('bearer token     ', 'Bearer ' + TOKEN);
  // header fallback: X-Api-Token
  try {
    const res = await fetch(REST, { headers: { 'X-Api-Token': TOKEN, 'User-Agent': 'bb-knowledge-base/1.0' } });
    const body = await res.text();
    console.log(`x-api-token       -> ${res.status}: ${body.slice(0, 160)}`);
  } catch (e) { console.log(`x-api-token       -> ERR: ${e.message}`); }
})();
