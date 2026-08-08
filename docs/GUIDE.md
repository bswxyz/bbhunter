<p align="center">
  <img src="https://img.shields.io/badge/bbhunter-v1.0.0-blue?style=for-the-badge" alt="Version">
  <img src="https://img.shields.io/badge/guide-walkthrough-green?style=for-the-badge" alt="Guide">
  <img src="https://img.shields.io/badge/target-example.com-orange?style=for-the-badge" alt="Demo">
</p>

<br>

# &ensp;BBHUNTER — Walkthrough Guide
### &ensp;&ensp;From zero to findings in one command. Here's how it actually works.

<br>

> This guide walks you through a complete BBHUNTER run against **example.com** — every phase, every file it produces, and how to go from recon output to a validated finding. Follow along with your own target.

<br>

## Table of Contents

1. [Install](#install)
2. [Quick smoke test](#quick-smoke-test)
3. [Run recon](#run-recon)
4. [Read the output](#read-the-output)
5. [Hunt from recon results](#hunt-from-recon-results)
6. [Validate and report](#validate-and-report)
7. [Deep mode](#deep-mode)
8. [Troubleshooting](#troubleshooting)

<br>

## Install

```bash
curl -sL https://raw.githubusercontent.com/bswxyz/bbhunter/main/install.sh | bash
```

That's it. 21 tools, 13,510+ nuclei templates, 3 wordlists, and the `bbhunter` CLI on your `$PATH`.

Verify:

```bash
bbhunter status
```

```
  ✅ subfinder        ✅ gau              ✅ puredns
  ✅ httpx            ✅ waybackurls      ✅ mapcidr
  ✅ nuclei           ✅ dalfox           ✅ gowitness
  ✅ katana           ✅ ffuf             ✅ trufflehog
  ✅ dnsx             ✅ sqlmap           ✅ gitleaks
  ✅ amass            ✅ naabu            ✅ anew
  ✅ assetfinder                          ✅ hakrawler
                                          ✅ gospider
  21/21 tools installed

  ✅ subdomains-top1million-20000.txt (20000 lines)
  ✅ common.txt (4751 lines)
  ✅ api-endpoints.txt (3133 lines)
```

<br>

## Quick smoke test

Before running on a real target, test that the pipeline works end-to-end:

```bash
bbhunter recon example.com --fast
```

`--fast` runs 5 phases instead of 13 and skips heavy brute-force. It finishes in ~5-8 minutes. The output lands in:

```
targets/example_com/recon/20260807-143022/
```

> **Note**: `example.com` is a real domain owned by IANA. The pipeline runs fine against it. You'll get subdomains, live hosts, URLs, and JS files — just don't expect nuclei to find CVEs on it.

<br>

## Run recon

Three modes, same command:

```bash
# Fast sweep — passive enum + live hosts + URL collection + JS analysis + nuclei
# ~5-8 min. Good for a first look at a new target.
bbhunter recon target.com --fast

# Standard pipeline — all 13 phases
# ~15-25 min. Your daily driver.
bbhunter recon target.com

# Deep mode — standard + aggressive DNS brute-force + full port scan + larger wordlists
# ~30-60 min. Use for large scopes, acquisition targets, or when standard found nothing.
bbhunter recon target.com --deep
```

For this walkthrough, we'll run standard mode against example.com:

```bash
bbhunter recon example.com
```

What happens next:

```
  ╔══════════════════════════════════════════════╗
  ║   🎯  BBHUNTER  v1.0.0                       ║
  ╚══════════════════════════════════════════════╝

  Target: example.com
  Output: targets/example_com/recon/20260807-143022/
  Mode:   standard (13 phases)

  ── Phase  1/13  Passive Subdomain Enumeration ──
    subfinder      → 247 subdomains
    assetfinder    → 89 subdomains
    crt.sh         → 312 subdomains
    amass (passive)→ 156 subdomains
    Merged unique  → 423 subdomains

  ── Phase  2/13  Active DNS Bruteforce ──
    puredns        → 47 new subdomains
    gotator        → 12 new subdomains
    Total unique   → 482 subdomains

  ── Phase  3/13  Infrastructure Mapping ──
    ASN mapping    → 3 ASNs found
    CIDR ranges    → 12 ranges
    Reverse DNS    → added 8 new names

  ── Phase  4/13  WAF Detection & Origin IP ──
    wafw00f        → No WAF detected on main host
    Origin IP      → Multiple IPs mapped

  ── Phase  5/13  DNS Resolution & Live Hosts ──
    dnsx           → 387 resolved
    httpx          → 201 live (200/301/302/403)
    gowitness      → 201 screenshots captured

  ── Phase  6/13  Virtual Host Enumeration ──
    ffuf (vhost)   → 0 new virtual hosts found

  ── Phase  7/13  URL & Endpoint Discovery ──
    waybackurls    → 12,847 URLs
    gau            → 8,421 URLs
    katana         → 3,201 URLs (depth 3)
    gospider       → 1,847 URLs
    hakrawler      → 892 URLs
    Merged unique  → 22,310 URLs

  ── Phase  8/13  JavaScript Analysis ──
    JS files found → 847 .js URLs
    Downloaded     → 523 live JS files
    trufflehog     → 0 secrets found
    Regex extract  → 47 endpoints, 2 internal hosts

  ── Phase  9/13  Directory Fuzzing ──
    ffuf (dir)     → 12 directories found

  ── Phase 10/13  GitHub Intelligence ──
    GitHub search  → 3 potential leaks
    gitleaks       → 0 confirmed secrets

  ── Phase 11/13  Port Scanning ──
    naabu (top 100)→ 22 open ports across 201 hosts

  ── Phase 12/13  Nuclei Vulnerability Scan ──
    nuclei (all)   → 2 critical, 5 high, 14 medium

  ── Phase 13/13  Subdomain Takeover Check ──
    subzy          → 0 vulnerable CNAMEs found
    s3scanner      → 0 exposed buckets

  ✅ Recon complete. Output: targets/example_com/recon/20260807-143022/
  📊 Summary: 482 subdomains · 201 live · 22,310 URLs · 7 nuclei findings
```

<br>

## Read the output

The recon output is a directory tree — not a flat dump. Here's what lives where and how to use each piece:

### `subdomains/` — Your attack surface

```
subdomains/
├── all-subs.txt              482 total, deduplicated
├── subfinder.txt              247 from passive sources
├── crtsh.txt                  312 from certificate transparency
├── bruteforce.txt              47 from DNS brute-force
└── permutations-resolved.txt   12 from permutation engine
```

**How to use it**: Start with `all-subs.txt` — this is the complete list. If a subdomain looks interesting but returns 403, check `bruteforce.txt` — brute-force discoveries are less likely to have been tested by other hunters.

### `live-hosts.txt` — What's actually running

```
https://example.com [200] [Example Domain] [Nginx, React, Fastly]
https://www.example.com [200] [Example Domain] [Nginx, React, Fastly]
https://api.example.com [403] [] [AWS CloudFront]
https://dev.example.com [200] [Dev Portal - Login] [Express, Node.js, MongoDB]
https://admin.example.com [302] [] [nginx]
https://status.example.com [200] [Example Status] [Atlassian StatusPage]
```

Each line: `URL [status] [title] [tech stack]`. **The tech stack column is your first triage signal.** Different tech = different codebase = more likely to have bugs. In this example, `dev.example.com` running Express/MongoDB while the main site is Nginx/React is a **high-priority target**.

**How to use it**: Sort by title and tech stack. Anything that doesn't match the main app's stack gets tested first. Acquisition targets, staging environments, internal tools accidentally exposed — they all show up here as tech stack mismatches.

### `urls/` — Classified, not just collected

This is where BBHUNTER does the work that saves you hours. URLs are not dumped into one file — they're classified by what they're useful for:

```
urls/
├── all-urls.txt              22,310 total, deduplicated
├── api-endpoints.txt          127 endpoints ready for IDOR/Auth testing
├── parameterized.txt          843 URLs with injectable parameters
├── js-files.txt               847 JavaScript bundle URLs
├── admin-internal.txt          14 admin/debug/internal/staging paths
└── idor-candidates.txt         89 URLs containing numeric IDs
```

**How to use each file:**

| File | Feed to | Looking for |
|------|---------|-------------|
| `api-endpoints.txt` | IDOR skills, auth bypass skills | Missing auth, IDOR, mass assignment |
| `parameterized.txt` | XSS skills, SQLi skills, SSTI skills | Injection points with reflected params |
| `js-files.txt` | JS analysis skill | Secrets, undocumented endpoints, feature flags |
| `admin-internal.txt` | Auth bypass skills | Exposed admin panels, debug endpoints |
| `idor-candidates.txt` | IDOR skills | Horizontal/vertical privilege escalation |

### `js/` — Where the hidden surface lives

```
js/
├── files/                    523 downloaded JavaScript bundles
│   ├── a1b2c3d4.js
│   ├── e5f6g7h8.js
│   └── ...
└── secrets.txt                Extracted: 0 keys, 47 endpoints, 2 internal hosts
```

**How to use it**: `secrets.txt` gets the obvious stuff. But the real value is in the downloaded bundles. Feed individual bundles to an LLM with a structured prompt (see the [recon blog post](https://bswxyz.github.io/blog/ai-era-recon/) for the exact prompt). The LLM finds what regex misses — undocumented GraphQL endpoints, feature flags gating admin functionality, hardcoded internal tokens.

### `scans/` — Automated vulnerability findings

```
scans/
├── nuclei-critical.txt        2 findings — review IMMEDIATELY
├── nuclei-high.txt             5 findings — review next
├── sensitive-files.txt         0 .env/.git/actuator exposures
└── github-dorks.txt            3 generated dorks for manual review
```

**How to use it**: Nuclei findings are automated — they need manual validation. Open `nuclei-critical.txt` first. For each finding:
1. Verify it's not a false positive (nuclei does produce them)
2. Reproduce manually in a clean browser session
3. If confirmed, escalate — can you chain it with something else?
4. Only findings that survive adversarial validation (P8→P9→P10) get submitted

### `screenshots/` — Visual triage

```bash
# Open the screenshot gallery in your browser
open targets/example_com/recon/20260807-143022/screenshots/
```

**How to use it**: Scan the thumbnails in 2 minutes. Look for:
- Login panels you haven't seen before
- Directory listings
- Error pages with stack traces
- Jenkins, Grafana, phpMyAdmin, or any admin tool exposed
- Default pages ("Welcome to nginx", "Apache2 Default Page")

### `state.json` — Machine-readable recon state

```json
{
  "target": "example.com",
  "timestamp": "2026-08-07T14:30:22Z",
  "mode": "standard",
  "phases_completed": 13,
  "stats": {
    "subdomains": 482,
    "live_hosts": 201,
    "urls": 22310,
    "api_endpoints": 127,
    "idor_candidates": 89,
    "nuclei_critical": 2,
    "nuclei_high": 5
  }
}
```

**How to use it**: The hunt loop reads this file to know what's available. You can also use it programmatically — check if a recon is stale (older than 7 days), compare stats across runs to see if the target's surface changed, or feed it to dashboards.

<br>

## Hunt from recon results

Recon is preparation. Hunting is where you find bugs. BBHUNTER feeds recon output directly into the hunting layer:

```bash
# Start automated hunting on the recon output
bbhunter hunt example.com
```

What this does:

1. **Reads the latest recon** — loads `state.json` and all classified URL files
2. **Builds a priority queue** — ranks attack surfaces by potential impact:
   - **Tier 0**: Nuclei critical findings → validate immediately
   - **Tier 1**: Exposed secrets from JS → verify each one
   - **Tier 2**: API endpoints → IDOR and auth bypass testing
   - **Tier 3**: Parameterized URLs → XSS, SQLi, SSTI injection
   - **Tier 4**: Subdomain takeover candidates → attempt to claim
3. **Routes to hunt skills** — each surface gets matched to the right skill:
   - `idor-candidates.txt` → IDOR skill
   - `api-endpoints.txt` → API fuzzing skill
   - `parameterized.txt` → XSS + SQLi + SSTI skills
   - `admin-internal.txt` → Auth bypass skill
   - `nuclei-critical.txt` → Adversarial validation gate
4. **Rotates through surfaces** — never tests the same surface twice the same way. Forces novel approaches on revisit.

### Manual hunting (you + AI)

BBHUNTER's real power is in the classified output. Instead of staring at 22,000 URLs, you read the 127 API endpoints and test them manually with AI assistance:

```bash
# Get a summary of what recon found
bbhunter report example.com
```

```
  📊 BBHUNTER REPORT — example.com
  ═══════════════════════════════════════

  Recon: 2026-08-07 14:30 UTC (standard mode)
  Subdomains: 482 · Live: 201 · URLs: 22,310

  🔴 CRITICAL (validate now):
    • Nuclei: CVE-2023-XXXXX on dev.example.com
    • Nuclei: Default admin creds on admin.example.com

  🟡 HIGH PRIORITY:
    • 127 API endpoints ready for IDOR testing
    • 89 IDOR candidates (URLs with numeric IDs)
    • 14 admin/internal/debug paths discovered

  🟢 SURFACE AREA:
    • 847 JS files downloaded for manual analysis
    • 843 parameterized URLs for injection testing
    • 3 GitHub dorks generated

  📁 Full output: targets/example_com/recon/20260807-143022/
```

Now you hunt. Not by guessing — by testing the high-priority surface that BBHUNTER surfaced.

### The JavaScript goldmine

BBHUNTER downloaded 523 JS bundles and extracted the obvious patterns. But the real value requires an LLM. Here's the workflow:

```bash
# 1. Pick the largest bundles first (more code = more likely to have secrets)
cd targets/example_com/recon/20260807-143022/js/files/
ls -S | head -20

# 2. Feed each to an LLM with this prompt:
```

```text
You are analyzing a JavaScript bundle from example.com.
Extract EVERYTHING an attacker could use. Return ONLY JSON.

Schema:
{
  "api_endpoints": ["/api/v2/users", "/internal/admin", ...],
  "graphql_endpoints": ["/graphql", ...],
  "hidden_routes": ["/admin/import", "/debug/state", ...],
  "feature_flags": ["beta_search", "admin_impersonation", ...],
  "api_keys": ["sk_live_...", "AIza...", "ghp_..."],
  "internal_hosts": ["internal-api.target.com", "10.0...", ...],
  "auth_endpoints": ["/oauth/authorize", "/sso/login", ...],
  "comments_of_interest": ["TODO: remove before deploy", ...]
}

Rules:
- "api_endpoints": full paths. Include query params if present.
- "hidden_routes": paths that don't appear in navigation — import tools,
  debug panels, admin-only paths.
- "feature_flags": any boolean toggle. Especially anything containing
  "admin", "internal", "staff", "beta", "superuser".
- "api_keys": any string that looks like a credential.
- "comments_of_interest": comments suggesting something was rushed or hidden.
- If you find nothing for a field, return []. Do not fabricate.
```

In production, JS bundle analysis has found:
- Undocumented `/api/internal-graphql` endpoints with introspection enabled
- Stripe live secret keys in vendor bundles
- Feature flags gating admin impersonation (logic already built, just disabled)
- Internal hostnames not in DNS, not in CT logs, not found by any enum tool

<br>

## Validate and report

Every finding goes through three gates before submission:

```
Finding → P8 Validate → P9 Reproduce → P10 Hostile Triage → Report
```

### P8 — Validate + Escalate

Ask: **Is this real? Can I escalate it further?**

- Confirm the finding in a clean browser session
- Try every parameter permutation — what happens if you pass an array instead of a string?
- Check sibling endpoints — if `/api/v1/users/123` has an IDOR, does `/api/v1/orders/123`?
- Can you chain it? A low-severity info disclosure + an IDOR = account takeover

### P9 — Independent Reproduction

Ask: **Can I reproduce this from scratch without looking at my own notes?**

- Open a fresh incognito window
- Reproduce the bug using only the HTTP requests you'd include in the report
- If you need context that isn't in the report, the report is incomplete

### P10 — Hostile Triager

Ask: **How would a triager kill this report?**

- Is it actually exploitable, or just a misconfiguration?
- Does it affect real user data, or only test/sandbox data?
- Is this 100% in scope?
- Would a reasonable program pay for this? Or is it on the "never pay" list?
- Can I prove impact — not "could potentially," but "here is another user's PII"?

**Only findings that survive P10 get submitted.** One bug = one report. Under 600 words. Impact-first.

### Submit

```bash
# Track the submission
node ~/.bugbounty/metrics/metrics.js log \
  --id EX-001 --target example --title "IDOR in User Export API" \
  --severity CRITICAL --model claude

# Check for duplicates before submitting
node ~/.bugbounty/mcp-servers/h1-bugcrowd/server.js duplicate_check --target example

# Generate a formatted report
bbhunter report example.com --finding EX-001 > report.md
```

<br>

## Deep mode

`--deep` is for targets where standard mode didn't surface enough, or for large scopes where you want maximum coverage:

```bash
bbhunter recon target.com --deep
```

What `--deep` adds:

| Phase | Standard | Deep |
|-------|----------|------|
| DNS Bruteforce | Top 20K wordlist | Top 100K wordlist + permutations |
| Port Scanning | Top 100 ports | Top 1000 ports + service detection |
| Directory Fuzzing | Common wordlist (4.7K) | RAFT large (40K+) per live host |
| URL Crawling | Depth 3 | Depth 5 + more concurrent spiders |
| JS Collection | `.js` filter from URLs | Also checks source maps (`.js.map`) |

**When to use `--deep`:**
- You ran standard and got fewer than 50 live hosts — need to cast a wider net
- The target is a large organization with known acquisitions — need permutation engine
- You have overnight to let it run — deep mode can take 30–60 minutes
- You're the first hunter on a new program — worth the extra coverage

**Cost of `--deep`:**
- Time: 30–60 minutes instead of 15–25
- Noise: More false positives from broader brute-force
- Rate limiting risk: More aggressive scanning may trigger WAF blocks

<br>

## Troubleshooting

### "subfinder: command not found"

The Go tools installed but aren't on your PATH. Add the Go binary directory:

```bash
export PATH="$HOME/go/bin:$PATH"
# Add to your shell profile to make permanent:
echo 'export PATH="$HOME/go/bin:$PATH"' >> ~/.zshrc
```

### "nuclei: no templates found"

Nuclei templates didn't download during install. Run:

```bash
nuclei -update-templates
```

### Pipeline hangs on Phase 7 (URL discovery)

`waybackurls` or `gau` can hang on domains with massive Wayback Machine archives. BBHUNTER has built-in timeouts (120s per tool). If it still hangs, kill with Ctrl+C — the state file saves completed phases so you can resume.

### "Too many open files" on macOS

Default ulimit on macOS is too low for URL crawling. Increase it:

```bash
ulimit -n 4096
```

### Tools produce empty results against my target

This is normal for smaller targets. Not every phase will produce output. A target might have:
- No subdomains on crt.sh (new domain, no certs issued yet)
- No brute-force discoveries (short subdomain names, well-known patterns only)
- No nuclei findings (well-maintained, patched)
- No JS secrets (the obvious ones, anyway — still check the bundles manually)

Empty output from a phase means the target is clean on that dimension, not that the tool failed. Check `state.json` to see which phases ran successfully and which produced zero results.

### "How do I know if recon is complete vs. something crashed?"

Check `state.json`:

```bash
cat targets/example_com/recon/20260807-143022/state.json | jq '.phases_completed'
```

If it says `13`, all phases ran. If it says `7`, Phase 8 crashed. Re-run — BBHUNTER is idempotent and will pick up where it left off.

<br>

---

<p align="center">
  <sub>
    BBHUNTER is built for bug bounty hunters who want to spend less time running tools<br>
    and more time finding bugs. Run responsibly. Stay in scope. PC or GTFO.
  </sub>
</p>
