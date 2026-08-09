#!/usr/bin/env node
// Introspect IndexEnum + key input types + report node fields.
const H = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' };
async function gql(doc) {
  const res = await fetch('https://hackerone.com/graphql', { method: 'POST', headers: H, body: JSON.stringify({ query: doc }) });
  return res.json();
}

(async () => {
  const ie = await gql(`query { __type(name: "IndexEnum") { enumValues { name } } }`);
  console.log('=== IndexEnum ===');
  console.log(JSON.stringify(ie.data?.__type, null, 1).slice(0, 1500));

  const ts = await gql(`query { __type(name: "SortInput") { inputFields { name type { kind name ofType { kind name } } } } }`);
  console.log('\n=== SortInput ===');
  console.log(JSON.stringify(ts.data?.__type, null, 1).slice(0, 1200));

  const du = await gql(`query { __type(name: "DocumentUnion") { possibleTypes { name } } }`);
  console.log('\n=== DocumentUnion possibleTypes ===');
  console.log(JSON.stringify(du.data?.__type?.possibleTypes, null, 1).slice(0, 1500));
})();
