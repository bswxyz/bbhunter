# H1 Hacktivity Live Intelligence

> Auto-generated: 2026-08-09T19:45:42Z | Corpus: 1,207 disclosed reports | Fresh (90d): 222 | Fresh (30d): 45

---

## 🔥 Hot Right Now (Last 30 Days — Highest Bounty Disclosures)

- **$12,000** — Unauthenticated RCE in Taskcluster web-server via GraphQL filter argument (sift $where) — Mozilla — [H1 #3782701](https://hackerone.com/reports/3782701) _2026-08-05_
- **$12,000** — Unauthenticated RCE in Taskcluster web-server via GraphQL filter argument (sift $where) — Mozilla — [H1 #?](https://hackerone.com/reports/3782701) _2026-08-05_
- **$1,337** — connect.8x8.com/api/v1: JWT Algorithm Confusion Vulnerability — 8x8 — [H1 #3800870](https://hackerone.com/reports/3800870) _2026-07-22_
- **$337** — Stored XSS on Trix Editor version latest (2.1.16) - Sanitizer Bypass  — Basecamp — [H1 #3581911](https://hackerone.com/reports/3581911) _2026-07-14_
- **$100** — Unauthenticated team "income/payments" export ignores donor privacy settings (hide_giving, hide_from_lists) and uses frozen visibility, exposing donat — Liberapay — [H1 #3878586](https://hackerone.com/reports/3878586) _2026-08-01_
- **$100** — Adding phone number to profile By OTP brute forcing — CoinMate.io — [H1 #3265780](https://hackerone.com/reports/3265780) _2026-08-08_
- no-bounty — [Wii U/3DS/Switch] Improper bounds check in StationURL in all NEX clients leading to remote crash/RCE — Nintendo — [H1 #2551512](https://hackerone.com/reports/2551512) _2026-08-07_
- no-bounty — GitHub Retired UsernameTakeover From  [aws/████████] — AWS VDP — [H1 #3478646](https://hackerone.com/reports/3478646) _2026-08-03_
- no-bounty — Unauthenticated SSRF in Voxtelesys integration ('checkUrlForSsrf' Bypass via DNS rebinding) — Rocket.Chat — [H1 #3473145](https://hackerone.com/reports/3473145) _2026-07-29_
- no-bounty — Unauthenticated Path Traversal (LFI) via /custom-sounds/ when CustomSounds uses FileSystem storage — Rocket.Chat — [H1 #3514640](https://hackerone.com/reports/3514640) _2026-08-03_
- no-bounty — Active Storage Vips Transformer Missing validate_transformation — CVE-2025-24293 Incomplete Fix — Ruby on Rails — [H1 #3553340](https://hackerone.com/reports/3553340) _2026-07-30_
- no-bounty — `exportReportPdf` mutation shows internal Activity — HackerOne — [H1 #3577216](https://hackerone.com/reports/3577216) _2026-07-29_

## 📊 Corpus Stats

| Severity | Count |
|---|---|
| Critical | 999 |
| High | 40 |
| Low | 47 |
| Medium | 85 |
| None | 16 |
| unknown | 20 |

## 🎯 Top-Paying Programs (All Time Disclosed Bounties)

| Program | Reports | Total Bounty | Highest | Recent (90d) |
|---|---|---|---|---|
| GitLab | 33 | $353,520 | $35,000 | 0 |
| Valve | 25 | $128,250 | $25,000 | 0 |
| Shopify | 12 | $69,850 | $50,000 | 3 |
| Uber | 16 | $63,499 | $39,999 | 0 |
| HackerOne | 16 | $57,000 | $25,000 | 2 |
| Mozilla | 10 | $35,000 | $12,000 | 3 |
| LY Corporation | 7 | $30,000 | $12,500 | 1 |
| PayPal | 1 | $30,000 | $30,000 | 0 |
| Internet Bug Bounty | 35 | $27,000 | $8,000 | 0 |
| TikTok | 5 | $27,000 | $15,000 | 0 |
| Cloudflare Public Bug Bounty | 5 | $25,900 | $7,500 | 0 |
| Elastic | 6 | $25,000 | $10,000 | 0 |
| Snapchat | 4 | $25,000 | $25,000 | 0 |
| Eternal | 16 | $22,250 | $4,500 | 0 |
| X / xAI | 14 | $21,420 | $20,160 | 0 |

## 🔁 Recurring Patterns (Last 30 Days)

- `unauthenticated taskcluster server` ×2
- `taskcluster server graphql` ×2
- `server graphql filter` ×2
- `graphql filter argument` ×2
- `filter argument sift` ×2
- `argument sift where` ×2
- `unauthenticated taskcluster server graphql` ×2
- `taskcluster server graphql filter` ×2
- `server graphql filter argument` ×2
- `graphql filter argument sift` ×2

## ⚡ Technology-Specific Alerts

### GraphQL (1 recent disclosures)
- $12,000 Unauthenticated RCE in Taskcluster web-server via GraphQL filter argument (sift $where) — Mozilla

### JWT (1 recent disclosures)
- $1,337 connect.8x8.com/api/v1: JWT Algorithm Confusion Vulnerability — 8x8

### OAuth/OIDC (1 recent disclosures)
-  OAuth redirect uri validation bypass for :proxima_first_party_sync apps — GitHub

### WebSocket (1 recent disclosures)
-  curl Missing Sec-WebSocket-Accept Verification Enables MITM WebSocket Session Hijacking — curl

## 🧩 Vuln Class Distribution (Corpus)

- **Other**: 613
- **RCE**: 208
- **Account Takeover**: 61
- **SQL Injection**: 55
- **XSS**: 54
- **SSRF**: 37
- **Auth Bypass**: 32
- **IDOR / Access Control**: 29
- **LFI / Path Traversal**: 26
- **Info Disclosure**: 18

## ⛓️ Top Attack Chains

- LFI / Path Traversal → RCE: 9 reports
- IDOR / Access Control → Account Takeover: 8 reports
- File Upload → RCE: 6 reports
- XXE → SSRF: 2 reports
- HTTP Smuggling → Account Takeover: 2 reports
- XSS → Account Takeover: 2 reports
- SSRF → RCE: 2 reports
- CSRF → Account Takeover: 2 reports

## 🔑 Most Exploitable Parameters

- `code`: 100 reports
- `file`: 83 reports
- `path`: 32 reports
- `email`: 25 reports
- `password`: 23 reports
- `token`: 20 reports
- `url`: 20 reports
- `id`: 14 reports
- `page`: 10 reports
- `state`: 10 reports
- `type`: 9 reports
- `permission`: 8 reports
- `prototype`: 7 reports
- `username`: 6 reports
- `query`: 5 reports

---

## 🎯 Hunting Protocol

1. **Check sibling predictor** before starting a new target: `node scripts/sibling-predict.cjs <program>`
2. **Mine JS bundles** — GraphQL schemas, API endpoints, hidden params, tokens
3. **Apply sibling patterns first** — bugs found in similar programs are highest-EV
4. **Chain everything** — the money is in A→B chains: SSRF→RCE, IDOR→ATO, Open Redirect→ATO
5. **Refresh corpus weekly**: `node scripts/pull-all-hacktivity.cjs <out> 50 200 recent`

## 📁 Knowledge Files

| File | Contents |
|---|---|
| `all-reports/patterns-v2.json` | Full pattern intelligence |
| `all-reports/parameters.json` | Ranked vulnerable parameters |
| `all-reports/chains.json` | Attack chain patterns with examples |
| `all-reports/tech-stack.json` | Tech → vulnerability mapping |
| `all-reports/PATTERNS-V2.md` | Human-readable hunting guide |
| `critical-reports/KB.md` | Refined critical-only hunting intelligence |
| `MEMORY.md` | This file — injected at session start |