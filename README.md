<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.0-blue?style=for-the-badge" alt="Version">
  <img src="https://img.shields.io/badge/tools-21-green?style=for-the-badge" alt="Tools">
  <img src="https://img.shields.io/badge/phases-13-orange?style=for-the-badge" alt="Phases">
  <img src="https://img.shields.io/badge/license-MIT-purple?style=for-the-badge" alt="License">
</p>

<br>
<br>

# &ensp;BBHUNTER
### &ensp;&ensp;One target. One command. Everything else is automatic.

<br>

> Bug bounty recon-to-report pipeline that runs **13 phases** across **21 tools** — from passive subdomain discovery through vulnerability scanning to automated hunting. Give it a domain, get back findings.

<br>

## Install

```bash
curl -sL https://raw.githubusercontent.com/bswxyz/bbhunter/main/install.sh | bash
```

That's it. The installer downloads the repo, installs every tool, downloads wordlists, updates nuclei templates, and puts `bbhunter` on your `$PATH`. Works on macOS. Linux support coming.

<br>

## Use

```bash
# Quick sweep — 5 phases, ~8 minutes
bbhunter recon target.com --fast

# Full pipeline — all 13 phases, ~20 minutes
bbhunter recon target.com

# Exhaustive — all 13 phases, aggressive brute force
bbhunter recon target.com --deep
```

Then:

```bash
bbhunter hunt target.com        # auto-hunt on recon results
bbhunter report target.com      # findings summary
bbhunter status                 # system health check
bbhunter update                 # update all tools + templates
```

<br>

## The Pipeline

| &ensp;#&ensp; | Phase | What It Does | Tools |
|:---:|-------|-------------|-------|
| 1 | **Passive Subdomain Enum** | Discover every subdomain from public sources without touching the target | `subfinder` `assetfinder` `crt.sh` `amass` |
| 2 | **Active DNS Bruteforce** | Brute-force DNS + permutation engine for hidden subdomains | `puredns` `gotator` |
| 3 | **Infrastructure Mapping** | Map ASN → CIDR → IPs → reverse DNS for the full IP picture | `asnmap` `mapcidr` `dnsx` |
| 4 | **WAF Detection & Origin IP** | Identify WAF vendor, discover origin server via favicon hash + historical DNS | `wafw00f` Shodan SecurityTrails |
| 5 | **DNS Resolution & Live Hosts** | Resolve all subdomains, probe HTTP/HTTPS, fingerprint tech stacks | `dnsx` `httpx` `gowitness` |
| 6 | **Virtual Host Enumeration** | Find hosts that only respond to the right Host header | `ffuf` |
| 7 | **URL & Endpoint Discovery** | Collect every URL ever exposed — historical + active + spidered | `waybackurls` `gau` `katana` `gospider` `hakrawler` |
| 8 | **JavaScript Analysis** | Download JS bundles, extract secrets, API keys, internal endpoints | `trufflehog` regex |
| 9 | **Directory Fuzzing** | Discover hidden directories, backup files, exposed configs | `ffuf` |
| 10 | **GitHub Intelligence** | Code search for leaked secrets, dork generation for manual review | `gh` `gitleaks` |
| 11 | **Port Scanning** | Find non-web services on alternative ports | `naabu` `nmap` |
| 12 | **Nuclei Vulnerability Scan** | Scan for CVEs, exposures, misconfigs, default logins | `nuclei` |
| 13 | **Subdomain Takeover** | Check CNAMEs against 70+ vulnerable services | `dnsx` `subzy` `s3scanner` |

<br>

## Output Structure

```
targets/<program>/recon/<timestamp>/
│
├── subdomains/
│   ├── all-subs.txt              All unique subdomains (merged)
│   ├── subfinder.txt             Passive multi-source
│   ├── crtsh.txt                 Certificate transparency logs
│   ├── bruteforce.txt            DNS brute-force hits
│   └── permutations-resolved.txt Pattern-based discoveries
│
├── live-hosts.txt                Every live host with status, title, tech stack
│
├── urls/
│   ├── all-urls.txt              Every URL ever seen on this target
│   ├── api-endpoints.txt         /api /graphql /v1 /v2 — IDOR surface
│   ├── parameterized.txt         Every injectable parameter
│   ├── js-files.txt              JavaScript bundle URLs
│   ├── admin-internal.txt        /admin /internal /debug /staging
│   └── idor-candidates.txt       URLs with numeric IDs
│
├── js/
│   ├── files/                    Downloaded JavaScript bundles
│   └── secrets.txt               Extracted keys, tokens, passwords
│
├── scans/
│   ├── nuclei-critical.txt       Critical CVE / exposure findings
│   ├── nuclei-high.txt           High-severity findings
│   ├── sensitive-files.txt       Exposed .env .git /actuator etc.
│   └── github-dorks.txt          Generated dorks for manual review
│
├── takeover/
│   ├── cname-records.txt         CNAME resolution
│   └── subzy-results.txt         Vulnerable takeover candidates
│
├── fingerprints/
│   ├── tech-stacks.txt           Technology stack distribution
│   ├── asn.txt                   ASN numbers
│   └── waf.txt                   WAF vendor identification
│
├── screenshots/                  Visual triage gallery
└── state.json                    Machine-readable recon state
```

<br>

## System Architecture

```
bbhunter recon target.com
        │
        ▼
┌──────────────────────────────────────────┐
│         13-PHASE RECON PIPELINE           │
│  ┌─────────┐  ┌──────────┐  ┌─────────┐  │
│  │Discover │→│Validate  │→│Collect  │  │
│  │Assets   │  │Live Hosts│  │URLs + JS│  │
│  └─────────┘  └──────────┘  └─────────┘  │
│       │              │             │      │
│       ▼              ▼             ▼      │
│  ┌──────────────────────────────────┐    │
│  │     Automated Classification     │    │
│  │  API · Admin · Auth · Upload ·   │    │
│  │  IDOR · JS · Sensitive Files     │    │
│  └──────────────────────────────────┘    │
│                    │                      │
└────────────────────┼──────────────────────┘
                     ▼
           targets/<program>/recon/<ts>/
                     │
                     ▼
┌──────────────────────────────────────────┐
│            HUNT PRIORITY QUEUE            │
│                                          │
│  TIER 0  Critical nuclei → validate NOW  │
│  TIER 1  Exposed secrets → verify        │
│  TIER 2  API endpoints → IDOR testing    │
│  TIER 3  Parameterized URLs → injection  │
│  TIER 4  Takeover candidates → claim     │
│                                          │
│  Auto-routes to 58 hunt-* skills         │
└──────────────────┬───────────────────────┘
                   ▼
┌──────────────────────────────────────────┐
│       ADVERSARIAL VALIDATION GATE         │
│        P8 Validate → P9 Reproduce         │
│            → P10 Hostile Triage           │
│  Only findings that survive get reported  │
└──────────────────────────────────────────┘
```

<br>

## Requirements

| What | Why |
|------|-----|
| **Go 1.21+** | Compiles the ProjectDiscovery suite and ~15 other tools |
| **Homebrew** (recommended) | Installs ffuf, sqlmap, trufflehog, gitleaks |
| **GitHub Token** (optional) | Powers Phase 10 — GitHub code search for leaked secrets |
| **Chaos API Key** (optional) | More subdomain sources via ProjectDiscovery Chaos |

<br>

## Commands

```bash
bbhunter install          Install all dependencies
bbhunter recon <target>   Run complete recon pipeline
bbhunter hunt <target>    Start automated hunting on recon results
bbhunter report <target>  Generate findings summary
bbhunter status           System health (tools, templates, targets)
bbhunter dashboard        Open MCP server dashboard
bbhunter update           Update all tools + nuclei templates
bbhunter help             Full help
```

<br>

## Walkthrough

New to BBHUNTER? The **[GUIDE.md](GUIDE.md)** runs through a complete engagement against `example.com` — every phase, every output file, how to triage results, how to feed JS bundles to an LLM, and how to go from recon to a validated finding. Start there.

<br>

## Integration

BBHUNTER plugs into the full hunting stack:

| Component | What It Does |
|-----------|-------------|
| **4 MCP Servers** | Evidence vault, H1/Bugcrowd intel, scope monitor, OOB callback server |
| **58 Hunt Skills** | IDOR, XSS, SSRF, SQLi, ATO, RCE, SSTI, GraphQL, JWT, OAuth, WebSocket, file upload, subdomain takeover, and 45 more |
| **Memory System** | Remembers findings, anti-patterns, reusable gadgets across sessions |
| **Evidence Vault** | Structured PoC storage with validation tracking |
| **Hunt Loop** | Auto-rotates through 14 attack surfaces, forces novel approaches on revisit |
| **Adversarial Gate** | P8→P9→P10 validation before any submission |

<br>

## Philosophy

> **"PC or GTFO."** — Proof of concept or it doesn't exist.
>
> Never report a theoretical vulnerability. Never stop at "this looks like it might be vulnerable." Exploit it. Prove the impact. Then report it.
>
> The hunters who earn consistently are not smarter than you — they just have better systems and run them more consistently.

<br>

## License

MIT — [bswxyz](https://github.com/bswxyz)

---

<p align="center">
  <sub>Built for bug bounty hunters. Run responsibly. Stay in scope.</sub>
</p>
