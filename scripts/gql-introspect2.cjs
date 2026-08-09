#!/usr/bin/env node
// Focused introspection: search field args + QueryInput + SortInput + DocumentUnion.
const H = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' };

async function gql(doc) {
  const res = await fetch('https://hackerone.com/graphql', { method: 'POST', headers: H, body: JSON.stringify({ query: doc }) });
  return res.json();
}

(async () => {
  const t = (ty) => ty ? `${ty.kind}${ty.name ? ':' + ty.name : ''}${ty.ofType ? '(' + t(ty.ofType) + ')' : ''}` : '?';

  const search = await gql(`query { __type(name: "Query") { fields { name args { name type { kind name ofType { kind name } } } } } }`);
  const sf = search.data.__type.fields.find(f => f.name === 'search');
  console.log('=== search field ===');
  console.log(JSON.stringify(sf, null, 1));

  const qi = await gql(`query { __type(name: "QueryInput") { inputFields { name type { kind name ofType { kind name ofType { kind name } } } } } }`);
  console.log('\n=== QueryInput ===');
  console.log(JSON.stringify(qi.data.__type, null, 1).slice(0, 2000));

  const si = await gql(`query { __type(name: "SortInput") { inputFields { name type { kind name ofType { kind name } } } } }`);
  console.log('\n=== SortInput ===');
  console.log(JSON.stringify(si.data.__type, null, 1).slice(0, 1200));

  const du = await gql(`query { __type(name: "DocumentUnion") { possibleTypes { name } } }`);
  console.log('\n=== DocumentUnion ===');
  console.log(JSON.stringify(du.data.__type, null, 1).slice(0, 1200));
})();
