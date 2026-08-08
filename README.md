<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=42&duration=3000&pause=500&color=00FF41&center=true&vCenter=true&width=800&height=100&lines=BBHUNTER;One+target.+One+command.;Everything+else+is+automatic." />
    <source media="(prefers-color-scheme: light)" srcset="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=42&duration=3000&pause=500&color=059142&center=true&vCenter=true&width=800&height=100&lines=BBHUNTER;One+target.+One+command.;Everything+else+is+automatic." />
    <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=42&duration=3000&pause=500&color=00FF41&center=true&vCenter=true&width=800&height=100&lines=BBHUNTER;One+target.+One+command.;Everything+else+is+automatic." alt="BBHUNTER" />
  </picture>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.0-00FF41?style=for-the-badge&logo=gnubash&logoColor=white" alt="Version">
  <img src="https://img.shields.io/badge/tools-21-00FF41?style=for-the-badge&logo=githubactions&logoColor=white" alt="Tools">
  <img src="https://img.shields.io/badge/skills-91-00FF41?style=for-the-badge&logo=openai&logoColor=white" alt="Skills">
  <img src="https://img.shields.io/badge/phases-13-00FF41?style=for-the-badge&logo=clockify&logoColor=white" alt="Phases">
  <img src="https://img.shields.io/badge/vulns-66-00FF41?style=for-the-badge&logo=shield&logoColor=white" alt="Vulns">
  <img src="https://img.shields.io/badge/license-MIT-purple?style=for-the-badge" alt="License">
</p>

<br>

> ### 🤖 AI-Powered Bug Bounty Hunting System
> **Reconnaissance → Hunting → Validation → Report.**<br>
> 21 recon tools. 91 AI hunting skills. 66 vulnerability classes.<br>
> 13-phase automated pipeline. 3-model routing. 7-question validation gate.<br>
> **Give it a domain. Get back findings.**

<br>

---

## ⚡ Install

```bash
curl -sL https://raw.githubusercontent.com/bswxyz/bbhunter/main/install.sh | bash
```

That's it. The installer downloads the repo, installs every tool, pulls wordlists, updates nuclei templates, and puts `bbhunter` on your `$PATH`. **macOS. 60 seconds.**

```bash
bbhunter install     # install all dependencies
bbhunter update      # update all tools + templates
bbhunter status      # system health check
bbhunter dashboard   # open MCP dashboard
```

---

## 🎯 Use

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
bbhunter hunt target.com        # AI-powered hunting on recon results
bbhunter report target.com      # findings summary with severity breakdown
```

---

## ⚙️ The Pipeline

| # | Phase | What It Does | Tools |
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

---

## 🧠 AI Hunting — 66 Vulnerability Classes

Every vuln class has a dedicated AI skill. Claude Code loads the skill → model hunts with methodology tuned for that specific bug class.

<details>
<summary><b>Click to expand — full skill catalog</b></summary>

<br>

| Category | Skills |
|----------|--------|
| **Injection** | `hunt-sqli` `hunt-nosqli` `hunt-ssti` `hunt-xxe` `hunt-html-injection` `hunt-ldap` |
| **Auth & Session** | `hunt-ato` `hunt-auth-bypass` `hunt-oauth` `hunt-jwt-crypto` `hunt-saml` `hunt-session` `hunt-mfa-bypass` `hunt-forgot-password` |
| **Access Control** | `hunt-idor` `hunt-cors` `hunt-csrf` `hunt-clickjacking` |
| **Server-Side** | `hunt-rce` `hunt-ssrf` `hunt-lfi` `hunt-deserialization` `hunt-file-upload` `hunt-race-condition` |
| **Client-Side** | `hunt-xss` `hunt-dom` |
| **Infrastructure** | `hunt-http-smuggling` `hunt-cache-poison` `hunt-host-header` `hunt-websocket` `hunt-graphql` `hunt-grpc` `hunt-tls-network` |
| **Cloud & CI/CD** | `hunt-cloud-misconfig` `hunt-k8s` `hunt-cicd` `cloud-iam-deep` |
| **Platform-Specific** | `hunt-nextjs` `hunt-nodejs` `hunt-laravel` `hunt-springboot` `hunt-aspnet` `hunt-sharepoint` |
| **AI/ML** | `hunt-llm-injection` `hunt-llm-ai` `hunt-rag-vector` `ai-hunting` |
| **Recon & Intel** | `recon-bb` `recon-to-master` `recon-scope-triage` `web2-recon` `offensive-osint` `osint-methodology` `hunt-subdomain` `hunt-shadow-api` `hunt-source-leak` `js-analyzer` |
| **Offensive Ops** | `enterprise-vpn-attack` `m365-entra-attack` `okta-attack` `vmware-vcenter-attack` `wp2shell-hunt` `apk-redteam-pipeline` `ios-redteam-pipeline` `supply-chain-attack-recon` |
| **Meta & Pipeline** | `bb-methodology` `bb-local-toolkit` `bug-bounty` `redteam-mindset` `hackbot-patterns` `triage-validation` `validator` `adversarial-validate` `evidence-hygiene` `report-writer` `report-writing` `bugcrowd-reporting` `redteam-report-template` `session-search` `mid-engagement-ir-detection` |

</details>

---

## 🏗️ Architecture

```
                     ┌──────────────────────────┐
                     │    CLAUDE CODE HARNESS     │
                     │   (Master Agent File)      │
                     └─────────────┬──────────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              │                    │                    │
              ▼                    ▼                    ▼
     ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
     │ 91 AI SKILLS │   │   MEMORY     │   │   METRICS    │
     │ (hunt-*)     │   │ (cross-sess) │   │ (bounty log) │
     └──────────────┘   └──────────────┘   └──────────────┘
              │                    │                    │
              └────────────────────┼────────────────────┘
                                   │
                                   ▼
     ┌─────────────────────────────────────────────────────────┐
     │                   BBHUNTER CLI v1.0                      │
     │                                                         │
     │  ┌────────┐    ┌────────┐    ┌────────┐    ┌────────┐  │
     │  │ RECON  │───▶│  HUNT  │───▶│VALIDATE│───▶│ REPORT │  │
     │  │13 phase│    │66 vulns│    │P8/P9/10│    │H1/BC   │  │
     │  └────────┘    └────────┘    └────────┘    └────────┘  │
     └─────────────────────────────────────────────────────────┘
                                   │
                                   ▼
     ┌─────────────────────────────────────────────────────────┐
     │                    MCP SERVER MESH                       │
     │                                                         │
     │  ┌──────────┐ ┌───────────┐ ┌──────────┐ ┌──────────┐  │
     │  │ Evidence │ │H1/Bugcrowd│ │  Scope   │ │   OOB    │  │
     │  │  Vault   │ │ API Bridge│ │ Monitor  │ │  Server  │  │
     │  └──────────┘ └───────────┘ └──────────┘ └──────────┘  │
     └─────────────────────────────────────────────────────────┘
```

---

## 🧪 The Validation Gate

Every finding must survive **three hostile validation stages** before submission:

| Gate | Name | Question |
|:----:|------|----------|
| **P8** | Validate + Escalate | Can you escalate this further? What's the MAXIMUM impact? |
| **P9** | Independent Repro | Can a stranger reproduce this 100% from the steps alone? |
| **P10** | Hostile Triage | You are Google's triager. Find a reason to CLOSE this bug. |

**Then the 7-Question Gate:**
1. Is this actually exploitable, not just misconfigured?
2. Does this affect real user data, money, or accounts?
3. Is this 100% in scope per the program policy?
4. Would a reasonable program pay for this?
5. Do I have a complete, reproducible PoC with exact HTTP requests?
6. Have I ruled out false positive indicators?
7. What is the realistic severity — not what I wish?

**"PC or GTFO."** — Proof of Concept or it doesn't exist.

---

## 📁 Output Structure

```
targets/<program>/
├── CLAUDE.md              ← Program profile, scope, reward table
├── SURFACE.md             ← Attack surfaces mapped and prioritized
├── anti-patterns.md       ← Dead ends logged — NEVER retest these
├── notes/                 ← Recon intel, tech stack, session logs
├── leads/                 ← Potential vulns worth deeper investigation
├── gadgets/               ← Reusable primitives (tokens, patterns)
├── findings/              ← CONFIRMED vulnerabilities with full PoC
├── reports/               ← Formatted reports ready for submission
├── exploit/               ← Exploit scripts, probe containers, fuzzers
└── submission-package/    ← Dockerfile + code for reproducible demo
```

---

## 🧬 Model Routing

| Phase | Model | Role | Why |
|-------|-------|------|-----|
| **Recon / Volume** | DeepSeek V4 | Broad scanning, file enumeration | Speed + context window |
| **Primary Hunting** | GPT-5.6 / Codex | Deep code analysis, exploit chains | Code understanding |
| **Validation (P8-P10)** | Claude Opus | Adversarial gate, hostile triage | Critical thinking, refuses hallucinations |

---

## 🛡️ Anti-Patterns — Never Retest These

> Dead ends that consumed hours. Logged once, skipped forever.

- **Any role with "admin" → PE** = $0. Google considers it "intended behavior."
- **`roles/editor` changed in 2024** — stripped of `getAccessToken`, `signJwt`, `signBlob`. Editor 2026 ≠ Editor pre-2024.
- **GKE metadata concealment bypass** — known since 2018. Workload Identity Federation is the documented mitigation.
- **Cloud Build → compute SA token via metadata** — requires `actAs`. If you have actAs, you already have the SA. Delta = zero.
- **Open redirects without chain** — phishing alone = low or $0.

---

## 📊 What Google Pays For

| Finding | Bounty | Class | Year |
|---------|--------|-------|------|
| **StubZero** | $500K | API fuzzing → internal RPC → RCE | 2025 |
| **Looker RCE** | $148K | Directory deletion → config injection → RCE | 2025 |
| **LeakyLooker** | Undisclosed | Cross-tenant SQL injection | 2026 |
| **ConfusedFunction** | $10K+ | `cloudfunctions.developer` (NON-admin!) → compute SA | 2024 |
| **HTTP Smuggling** | $8,500 | HTTP request smuggling on Google infra | 2024 |

### The Formula
```
Bounty = privilege escalation delta × product tier × report quality

API bugs > IAM bugs
Cross-tenant > single-tenant
Product logic > platform generics
Non-admin entry > admin entry
```

---

## 🔒 Two-Repo Strategy

This is the **public repo** — methodology, tools, skills, and templates. No real target data.

```
bbhunter/          ← PUBLIC  (you are here)     bbhunter-private/  ← PRIVATE
├── bbhunter                                    ├── (everything from public)
├── skills/                                     ├── targets/<program>/
├── engine/                                     │   ├── findings/    ← REAL
├── methodology/                                │   ├── exploits/    ← REAL
├── targets/_templates/                         │   ├── leads/       ← REAL
└── docs/                                       │   └── gadgets/     ← REAL
                                                └── credentials/
```

**Never push real target data, findings, or exploit scripts to the public repo.**

---

## 🚀 Quick Start

```bash
# 1. Clone
git clone https://github.com/bswxyz/bbhunter.git
cd bbhunter

# 2. Install everything
./install.sh

# 3. Start MCP servers
engine/mcp-servers/start-all.sh start

# 4. Check health
bbhunter status

# 5. Hunt
bbhunter recon target.com --fast
bbhunter hunt target.com
bbhunter report target.com
```

---

## 🤝 Contributing

This is a **hunter's toolkit built by hunters.** If you've got a skill, gadget, methodology, or anti-pattern worth sharing:

1. Fork the repo
2. Add your contribution
3. Submit a PR

**What we want:** New hunting skills, methodology improvements, tool integrations, automation scripts.
**What we don't want:** Target-specific data, credentials, real findings.

---

<p align="center">
  <b>PC or GTFO.</b> 🏴‍☠️
</p>

<p align="center">
  <sub>Built with ❤️‍🔥 by hunters, for hunters. MIT License.</sub>
</p>
