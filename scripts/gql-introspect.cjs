#!/usr/bin/env node
// Introspect H1's anonymous GraphQL schema for the search API.
const H = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' };

async function q(label, doc, vars = {}) {
  const res = await fetch('https://hackerone.com/graphql', { method: 'POST', headers: H, body: JSON.stringify({ query: doc, variables: vars }) });
  const body = await res.json();
  console.log(`\n=== ${label} ===`);
  console.log(JSON.stringify(body, null, 1).slice(0, 2500));
}

(async () => {
  // 1. search field args + QueryInput + SortInput shapes
  await q('search args', `query {
    __type(name: "Query") { fields { name args { name type { kind name ofType { kind name } } } } }
  }`);
  await q('QueryInput', `query {
    __type(name: "QueryInput") {
      kind fields { name type { kind name ofType { kind name } } }
      inputFields { name type { kind name ofType { kind name } } }
    }
  }`);
  await q('SortInput', `query { __type(name: "SortInput") { inputFields { name type { kind name ofType { kind name } } } } }`);
  await q('DocumentUnion', `query { __type(name: "DocumentUnion") { kind possibleTypes { name } } }`);
})();
