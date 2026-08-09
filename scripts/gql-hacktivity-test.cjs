#!/usr/bin/env node
// Probe: anonymous hacktivity search with the real index + introspect HacktivityDocument fields.
const H = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36' };
async function gql(doc, vars = {}) {
  const res = await fetch('https://hackerone.com/graphql', { method: 'POST', headers: H, body: JSON.stringify({ query: doc, variables: vars }) });
  return res.json();
}

(async () => {
  const search = await gql(`query($q: String!) {
    search(index: CompleteHacktivityReportIndex, query_string: $q, from: 0, size: 5, sort: {field: "disclosed_at", direction: DESC}) {
      total_count
      edges { node {
        ... on HacktivityDocument { id title }
      } }
    }
  }`, { q: 'severity_rating:critical' });
  console.log('=== search probe ===');
  console.log(JSON.stringify(search, null, 1).slice(0, 2000));

  const fields = await gql(`query { __type(name: "HacktivityDocument") { fields { name type { kind name ofType { kind name } } } } }`);
  console.log('\n=== HacktivityDocument fields ===');
  console.log(JSON.stringify(fields.data?.__type?.fields?.map(f => `${f.name}: ${f.type.kind}${f.type.name || ''}${f.type.ofType ? '/' + f.type.ofType.name : ''}`), null, 1).slice(0, 2500));
})();
