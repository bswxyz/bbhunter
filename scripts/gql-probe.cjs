#!/usr/bin/env node
// Probe H1's anonymous /graphql endpoint with the web app's own query shape.
(async () => {
  const queries = [
    {
      label: 'app-shape (queryString/size/from/sort)',
      doc: `query($queryString: String!, $size: Int, $from: Int, $sort: String) {
        search(queryString: $queryString, type: HACKTIVITY, size: $size, from: $from, sort: $sort) {
          total_count
          edges { node { id } }
        }
      }`,
      vars: { queryString: 'severity_rating:critical', size: 3, from: 0 },
    },
    {
      label: 'api-shape (query/limit)',
      doc: `query($query: String!, $limit: Int) {
        search(query: $query, type: HACKTIVITY, limit: $limit) {
          total_count
          edges { node { id } }
        }
      }`,
      vars: { query: 'severity_rating:critical', limit: 3 },
    },
  ];

  for (const { label, doc, vars } of queries) {
    try {
      const res = await fetch('https://hackerone.com/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
          'X-Apollo-Operation-Name': 'Search',
          Accept: 'application/json',
        },
        body: JSON.stringify({ query: doc, variables: vars }),
      });
      const body = await res.text();
      console.log(`\n=== ${label} ===\nHTTP ${res.status}\n${body.slice(0, 900)}`);
    } catch (e) { console.log(`\n=== ${label} ===\nERR: ${e.message}`); }
  }
})();
