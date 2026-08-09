# H1 Hacktivity Pattern Intelligence — All Severities

**Corpus:** 1207 raw rows → 1200 unique disclosed reports across ALL severities. Generated 2026-08-09.
**Commercial-relevant:** 883 reports (excluding CTF, DoD, npm-ecosystem).

---

## 🔥 Top Attack Chains (bugs that chain together)

- **LFI / Path Traversal → RCE** — 9 reports
- **IDOR / Access Control → Account Takeover** — 8 reports
- **File Upload → RCE** — 6 reports
- **XXE → SSRF** — 2 reports
- **HTTP Smuggling → Account Takeover** — 2 reports
- **XSS → Account Takeover** — 2 reports
- **SSRF → RCE** — 2 reports
- **CSRF → Account Takeover** — 2 reports
- **SQL Injection → Info Disclosure** — 1 reports
- **SSTI → RCE** — 1 reports

## 📊 Class Distribution (All Severities)

| Class | Count | Commercial % | Top Bypass Rate |
|---|---|---|---|
| Other | 613 | 72% | 4.7% |
| RCE | 208 | 68% | 1.9% |
| Account Takeover | 61 | 72% | 6.6% |
| SQL Injection | 55 | 84% | 0.0% |
| XSS | 54 | 87% | 5.6% |
| SSRF | 37 | 76% | 5.4% |
| Auth Bypass | 32 | 88% | 81.3% |
| IDOR / Access Control | 29 | 86% | 17.2% |
| LFI / Path Traversal | 26 | 65% | 0.0% |
| Info Disclosure | 18 | 50% | 0.0% |
| Privilege Escalation | 18 | 78% | 16.7% |
| File Upload | 11 | 64% | 0.0% |
| HTTP Smuggling | 9 | 100% | 0.0% |
| XXE | 9 | 78% | 0.0% |
| Race Condition | 6 | 100% | 0.0% |
| Open Redirect | 6 | 100% | 16.7% |
| CSRF | 5 | 100% | 0.0% |
| Business Logic | 2 | 100% | 0.0% |
| SSTI | 1 | 100% | 0.0% |

## 🎯 Most Exploitable Parameters (all severities)

| Parameter | Reports | Example Title |
|---|---|---|
| `code` | 100 | Several simple remote code execution in pdf-image |
| `file` | 83 | SSRF & unrestricted file upload on https://my.stripo.email/ |
| `path` | 32 | Korea - LFI via path traversal at https://msr.istarbucks.co.kr:6443/appif/ |
| `email` | 25 | SSRF & unrestricted file upload on https://my.stripo.email/ |
| `password` | 23 | Open memory dump method leaking customer information ,secret keys , password , s |
| `token` | 20 | Absence of Token expiry leads to Unauthorized login Access |
| `url` | 20 | SSRF via maliciously crafted URL due to host confusion |
| `id` | 14 | Disclosing  PolicyPageAssetGroup in Private Programs via /graphql `gid://hackero |
| `page` | 10 | [Critical] Insufficient Access Control On Registration Page of Webapps Website A |
| `state` | 10 | [H1-2006 2020] Bypassing access control checks by modifying the URL, internal ap |
| `type` | 9 | One-click account hijack for anyone using Apple sign-in with Reddit, due to resp |
| `permission` | 8 | Permission Model bypass via FileHandle.utimes() in the promises API |
| `prototype` | 7 | [klona] Prototype pollution |
| `username` | 6 | Exposure Of Admin Username & Password |
| `query` | 5 | Authenticated Elasticsearch Painless script execution via Query.search.sort_quer |
| `filename` | 4 | Arbitrary File Read at ███ via filename parameter |
| `order` | 3 | Endpoint without access control leads to order informations and status changes |
| `search` | 3 | XXE in Enterprise Search's App Search web crawler |
| `scope` | 3 | RCE + Supply Chain Attack via pull_request_target in content-scope-scripts/semve |
| `format` | 2 | CVE-2022-40604: Apache Airflow: Format String Vulnerability |

## 🏗️ Technology → Vulnerability Mapping

### Node.js

- Other: 46
- RCE: 25
- XSS: 5
- LFI / Path Traversal: 3
- HTTP Smuggling: 2

### Jenkins/CI

- Other: 6
- RCE: 2

### gRPC

- Other: 13
- RCE: 1
- SQL Injection: 1
- LFI / Path Traversal: 1

### SAML

- Auth Bypass: 3
- Other: 2
- Privilege Escalation: 1

### Kubernetes/Docker

- Other: 4
- RCE: 3
- LFI / Path Traversal: 2
- SSRF: 1

### Laravel/PHP

- Other: 12
- RCE: 9
- SQL Injection: 5
- Account Takeover: 3
- XSS: 3

### Kafka

- RCE: 3
- SQL Injection: 1

### Spring/Java

- RCE: 2
- Other: 2
- Account Takeover: 1
- Auth Bypass: 1

### Postgres/MySQL

- Other: 2
- RCE: 1
- SQL Injection: 1

### AWS

- Other: 16
- SSRF: 6
- RCE: 3
- Account Takeover: 1
- IDOR / Access Control: 1

### GraphQL

- Other: 4
- RCE: 1
- SQL Injection: 1

### Android

- Other: 4
- Account Takeover: 1
- RCE: 1
- Open Redirect: 1

### WebSocket

- Other: 2
- Account Takeover: 1

### Rails/Ruby

- Other: 10
- RCE: 2
- IDOR / Access Control: 1
- Privilege Escalation: 1

### JWT

- Auth Bypass: 2
- Other: 1

## 💰 Top-Paying Programs (by total disclosed bounty)

| Program | Reports | Total Bounty | Top Vuln Classes |
|---|---|---|---|
| GitLab | 33 | $353,520 | Other(16), RCE(9), LFI / Path Traversal(3), XSS(1), SSRF(1) |
| Valve | 25 | $128,250 | RCE(17), Other(5), SQL Injection(2), XSS(1) |
| Shopify | 12 | $69,850 | Other(5), Privilege Escalation(3), Info Disclosure(1), Account Takeover(1), XSS(1) |
| Uber | 16 | $63,499 | XSS(7), Other(3), RCE(2), Account Takeover(1), Auth Bypass(1) |
| HackerOne | 16 | $57,000 | Other(13), IDOR / Access Control(1), SSRF(1), SQL Injection(1) |
| LY Corporation | 7 | $30,000 | Other(2), RCE(1), Account Takeover(1), Auth Bypass(1), Open Redirect(1) |
| PayPal | 1 | $30,000 | RCE(1) |
| Internet Bug Bounty | 35 | $27,000 | Other(25), RCE(7), HTTP Smuggling(2), LFI / Path Traversal(1) |
| TikTok | 5 | $27,000 | Account Takeover(2), RCE(2), Other(1) |
| Cloudflare Public Bug Bounty | 5 | $25,900 | Other(3), HTTP Smuggling(2) |
| Elastic | 6 | $25,000 | RCE(3), Other(2), XXE(1) |
| Snapchat | 4 | $25,000 | Other(2), Auth Bypass(1), RCE(1) |
| Mozilla | 9 | $23,000 | Other(6), RCE(2), SQL Injection(1) |
| Eternal | 16 | $22,250 | Account Takeover(6), Other(6), SQL Injection(3), RCE(1) |
| X / xAI | 14 | $21,420 | Other(6), XSS(4), IDOR / Access Control(1), Info Disclosure(1), Open Redirect(1) |

## 🧬 Sibling Programs (similar vuln profiles — hunt the same bugs)

### gitlab → similar to:

- deptofdefense (98% overlap)
- nodejs-ecosystem (98% overlap)
- shopify-scripts (97% overlap)
- yelp (96% overlap)
- mozilla (96% overlap)

### nodejs → similar to:

- curl (99% overlap)
- nintendo (99% overlap)
- acronis (98% overlap)
- ibb (98% overlap)
- pushwoosh (98% overlap)

### stripo → similar to:

- rockstargames (77% overlap)
- lichess (77% overlap)
- lark_technologies (68% overlap)
- slack (64% overlap)
- rocket_chat (58% overlap)

### ibb → similar to:

- acronis (100% overlap)
- yelp (100% overlap)
- nintendo (99% overlap)
- shopify-scripts (99% overlap)
- nodejs (98% overlap)

### deptofdefense → similar to:

- gitlab (98% overlap)
- nodejs-ecosystem (97% overlap)
- nextcloud (96% overlap)
- shopify-scripts (96% overlap)
- 8x8-bounty (96% overlap)

### mtn_group → similar to:

- deptofdefense (95% overlap)
- mozilla (94% overlap)
- gitlab (94% overlap)
- nextcloud (94% overlap)
- shopify-scripts (92% overlap)

### starbucks → similar to:

- deptofdefense (94% overlap)
- nodejs-ecosystem (92% overlap)
- gitlab (91% overlap)
- 8x8-bounty (91% overlap)
- mtn_group (86% overlap)

### eternal → similar to:

- mars (94% overlap)
- mtn_group (81% overlap)
- upchieve (77% overlap)
- ibm (77% overlap)
- linkedin (77% overlap)

### h1-ctf → similar to:

- pushwoosh (100% overlap)
- twitter-algorithmic-bias (100% overlap)
- monero (100% overlap)
- torproject (100% overlap)
- ratelimited (100% overlap)

### nodejs-ecosystem → similar to:

- gitlab (98% overlap)
- deptofdefense (97% overlap)
- 8x8-bounty (95% overlap)
- nextcloud (93% overlap)
- shopify-scripts (93% overlap)

### slack → similar to:

- makerdao_bbp (92% overlap)
- aws_vdp (91% overlap)
- acronis (88% overlap)
- nintendo (88% overlap)
- security (88% overlap)

### shopify → similar to:

- aws_vdp (83% overlap)
- reddit (83% overlap)
- paragonie (83% overlap)
- owox (83% overlap)
- brave (82% overlap)

### curl → similar to:

- pushwoosh (100% overlap)
- twitter-algorithmic-bias (100% overlap)
- monero (100% overlap)
- torproject (100% overlap)
- ratelimited (100% overlap)

### makerdao_bbp → similar to:

- mozilla (95% overlap)
- slack (92% overlap)
- aws_vdp (92% overlap)
- yelp (91% overlap)
- shopify-scripts (91% overlap)

### nextcloud → similar to:

- snapchat (97% overlap)
- shopify-scripts (97% overlap)
- mozilla (97% overlap)
- 8x8-bounty (96% overlap)
- yelp (96% overlap)

## 🔓 Auth Context by Class

| Class | Unauthenticated % |
|---|---|
| SSRF | 5% |
| Other | 4% |
| HTTP Smuggling | 0% |
| Account Takeover | 2% |
| CSRF | 0% |
| RCE | 5% |
| Info Disclosure | 0% |
| File Upload | 9% |
| LFI / Path Traversal | 12% |
| Privilege Escalation | 6% |
| XXE | 0% |
| SQL Injection | 2% |
| IDOR / Access Control | 0% |
| XSS | 2% |
| Auth Bypass | 3% |
| Race Condition | 0% |
| Open Redirect | 0% |
| SSTI | 0% |
| Business Logic | 0% |
