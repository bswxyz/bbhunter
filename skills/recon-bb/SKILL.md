---
name: recon-bb
description: Use this skill when starting reconnaissance on a new bug bounty target. Performs subdomain enumeration, live host discovery, technology fingerprinting, scope verification, and attack surface mapping. Invoke at the START of any new target engagement before hunting begins.
---

# Bug Bounty Recon Skill

Recon defines the playing field. Bad recon = competing with everyone on the obvious assets.
Good recon = finding the forgotten subdomain on legacy code that nobody else has touched.

## Phase 1 — Scope Verification (FIRST, ALWAYS)
Before ANY recon, pull the program's scope page:
- What domains/IPs are explicitly in scope?
- Are wildcards (`*.target.com`) included?
- What's explicitly OUT of scope?
- Are acquisitions named?
- What testing methods are prohibited (DoS, social, automated scanning)?

Save scope to `notes/scope.md`. Re-check before testing any new asset.

## Phase 2 — Passive Subdomain Enumeration

```bash
# Multi-source subdomain enum (no traffic to target yet)
subfinder -d target.com -all -silent > subs-subfinder.txt
amass enum -passive -d target.com > subs-amass.txt
assetfinder --subs-only target.com > subs-assetfinder.txt

# Free wildcard data sources
curl -s "https://crt.sh/?q=%25.target.com&output=json" | jq -r '.[].name_value' | sort -u > subs-crtsh.txt
curl -s "https://api.hackertarget.com/hostsearch/?q=target.com" | cut -d, -f1 > subs-hackertarget.txt

# Combine + dedupe
cat subs-*.txt | sort -u > all-subs.txt
wc -l all-subs.txt

# If you have Chaos API key (PROJECTDISCOVERY_CHAOS_KEY)
chaos -d target.com -silent >> all-subs.txt
```

## Phase 3 — Active Validation (Light Touch)

```bash
# Resolve DNS (fast, low traffic)
dnsx -l all-subs.txt -resp -silent > resolved.txt

# Probe HTTP/HTTPS, capture metadata
httpx -l all-subs.txt \
  -silent \
  -title -tech-detect -status-code -content-length \
  -threads 50 \
  -o live-hosts.txt
```

Categorize live hosts:
- **Tier 1 — Apps:** Real applications with login/dashboard (highest priority)
- **Tier 2 — APIs:** Endpoints returning JSON, serving Swagger
- **Tier 3 — Static/CDN:** Marketing sites, file servers
- **Tier 4 — Dev/Staging:** Anything matching dev/staging/test/qa patterns
- **Tier 5 — Legacy:** Old framework versions, abandoned-looking sites

Always check Tier 4 and Tier 5 carefully. They often have the best bugs.

## Phase 4 — Wayback / Historical URLs

```bash
# Find URLs that historically existed (huge for finding deprecated endpoints)
echo "target.com" | waybackurls > wayback.txt
echo "target.com" | gau > gau.txt
katana -u "https://target.com" -d 3 -jc -o katana.txt

# Extract interesting paths
cat wayback.txt gau.txt katana.txt | sort -u > all-urls.txt

# Filter for interesting endpoints
grep -E "(api|admin|internal|debug|dev|staging|graphql|swagger|redoc)" all-urls.txt | sort -u
grep -E "\.(js|json|xml|env|bak|old|backup|sql|zip|tar)$" all-urls.txt | sort -u
grep -E "\?.*=" all-urls.txt | sort -u | head -200  # parameterized URLs
```

## Phase 5 — Acquisition / Forgotten Asset Discovery

This is where the gold often is. Newly acquired companies = legacy code = bugs.

```bash
# Search for the company's acquisitions
# 1. Google: "site:target.com acquisition" or "target.com acquired"
# 2. Crunchbase profile (manually)
# 3. Their own blog/press releases

# Once you have an acquired company name, run subdomain enum on THEIR domain too
# Example: target.com acquired bigco.com last year
subfinder -d bigco.com -all -silent > acq-bigco.txt
```

Acquisition assets often:
- Run older frameworks (more known CVEs)
- Have weaker authentication
- Use the parent company's auth in a half-integrated way (auth bypass goldmine)
- Have less monitoring (longer time-to-detection)

## Phase 6 — Attack Surface Ranking

For each live host, score by likely-vulnerable signals:

| Signal | Points | Why |
|--------|--------|-----|
| Has /api/ paths | +3 | API surface = IDOR/auth bypass surface |
| GraphQL endpoint detected | +4 | Often less hardened than REST |
| Old framework (Wordpress 4.x, Rails 4.x, etc) | +5 | Known CVEs |
| Acquisition / non-core branding | +4 | Less attention |
| Has /admin or /staff routes | +3 | Privilege escalation surface |
| Login form present | +2 | Auth surface = ATO surface |
| File upload in UI | +3 | RCE candidate |
| Heavy JS app (SPA) | +3 | Hidden endpoints in JS |
| WebSocket connections | +2 | Often un-tested |
| OAuth/SSO flows | +2 | Often misconfigured |
| Subdomain takeover signals (NXDOMAIN, broken CNAMEs) | +2 | Quick win |
| /dev /staging /qa in subdomain | +3 | Less hardening |
| Marketing-only site, no functionality | -3 | Low surface |
| 403 / WAF on everything | -1 | Hard target |
| Returns same generic page | -3 | Probably nothing here |

Rank top 10 hosts by score. Hunt those first.

## Phase 7 — Tech Fingerprint

For top targets, identify the stack:

```bash
# Headers + tech stack
httpx -u https://app.target.com -title -tech-detect -follow-redirects -tls-grab

# Wappalyzer-style fingerprinting
whatweb -a 3 https://app.target.com

# Check for specific stacks via response patterns
curl -s -I https://app.target.com  # X-Powered-By, Server headers
```

Tech stack drives vuln class priority:
- **Java (Spring)** → SSRF, deserialization, Spring4Shell-style
- **PHP** → LFI, SQLi, classic web bugs
- **Ruby on Rails** → mass assignment, SSRF, RCE in older versions
- **Node.js Express** → prototype pollution, SSRF, NoSQL injection
- **Python (Django/Flask)** → SSTI (Jinja2), pickle deserialization
- **.NET** → deserialization, ViewState, padding oracle
- **Go** → less common bugs, often path traversal in routing
- **Next.js** → SSRF via image optimization, getServerSideProps issues
- **GraphQL (any backend)** → query batching, introspection, IDOR via mutation

## Phase 8 — Save State

Write `notes/recon-summary.md`:
```markdown
# Recon Summary — [target]

## Scope Verified
[date verified, key in/out scope notes]

## Subdomains Found
- Total unique: X
- Resolved: Y
- Live HTTP/HTTPS: Z

## Top 10 Targets (Ranked)
1. [host] — score X — [why interesting]
2. ...

## Tech Stacks Identified
- app.target.com — Next.js + Node API + Postgres
- legacy.target.com — Rails 4.2 (CVE candidates)
- api.target.com — Java Spring + GraphQL

## Acquisitions Discovered
- bigco.com (acquired 2024)
- smallthing.io (acquired 2023)

## Wayback Highlights
- /api/v1/internal/users — historically existed, currently 404
- /admin.php — old PHP path, current 404 but worth probing
- /graphql — currently active

## Next Actions
1. JS analysis on app.target.com (top score)
2. Test acquisition assets bigco.com
3. Probe wayback /admin.php on all subs
```

## Rules of Engagement
- **Light touch on probing.** Don't hammer the target. ~10 req/sec max.
- **Respect robots.txt** for the spirit, not the letter (don't DoS what they don't index).
- **Never run automated scanners on prod** unless program explicitly allows (most don't).
- **Don't brute-force admin panels.** It's noisy and rarely productive.
- **Save raw recon output.** You'll want to compare deltas in 30 days.
