#!/usr/bin/env node
// Debug H1 GraphQL auth variants. Tests: username:token, token:token, token-only Bearer.
const TOKEN = 'a5E1C5iCtrAYApx5L6awr8xRqxXf3wDBeqDZiV27PjA=';
const URL = 'https://api.hackerone.com/v1/graphql';
const Q = { query: 'query { me { username } }' };

async function attempt(label, authHeader) {
  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authHeader, 'User-Agent': 'bb-knowledge-base/1.0' },
      body: JSON.stringify(Q),
    });
    const body = await res.text();
    console.log(`${label} -> ${res.status}: ${body.slice(0, 200)}`);
  } catch (e) {
    console.log(`${label} -> ERR: ${e.message}`);
  }
}

(async () => {
  await attempt('username:token ', 'Basic ' + Buffer.from(`biswas_khatiwada:${TOKEN}`).toString('base64'));
  await attempt('token:token   ', 'Basic ' + Buffer.from(`${TOKEN}:${TOKEN}`).toString('base64'));
  await attempt('bearer       ', 'Bearer ' + TOKEN);
})();
