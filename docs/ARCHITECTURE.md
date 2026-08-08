# BBHUNTER — System Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         CLAUDE CODE HARNESS                         │
│                        (Master Agent — CLAUDE.md)                    │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
          ┌────────────────────┼────────────────────┐
          │                    │                    │
          ▼                    ▼                    ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│  91 HUNT SKILLS  │ │   MEMORY SYSTEM  │ │   METRICS/LOGGING│
│  (vuln-class per) │ │  (cross-session) │ │  (bounty tracking)│
└──────────────────┘ └──────────────────┘ └──────────────────┘
          │                    │                    │
          └────────────────────┼────────────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                        BBHUNTER CLI (v1.0)                           │
│                    "One target. One command."                        │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│   ┌─────────┐   ┌─────────┐   ┌─────────┐   ┌─────────┐            │
│   │ RECON   │──▶│  HUNT   │──▶│VALIDATE │──▶│ REPORT  │            │
│   │13 phases│   │66 vulns │   │P8/P9/P10│   │H1/BC/ITI│            │
│   └─────────┘   └─────────┘   └─────────┘   └─────────┘            │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                          MCP SERVER MESH                             │
├──────────────┬──────────────┬──────────────┬─────────────────────────┤
│ Evidence     │ H1/Bugcrowd  │ Scope        │ OOB Server              │
│ Vault        │ API Bridge   │ Monitor      │ (SSRF callbacks)        │
│ (store PoCs) │ (programs,   │ (watch for   │ (port 3103,             │
│              │  duplicates) │  new assets) │  generate payloads)     │
└──────────────┴──────────────┴──────────────┴─────────────────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      TARGET FILE STRUCTURE                            │
│                                                                      │
│   targets/<program>/                                                 │
│   ├── CLAUDE.md          ← Program profile, scope, reward table      │
│   ├── SURFACE.md         ← Attack surfaces mapped & prioritized      │
│   ├── anti-patterns.md   ← Dead ends — don't retest                  │
│   ├── notes/             ← Observations, recon intel, session logs   │
│   ├── leads/             ← Potential vulns worth deeper investigation │
│   ├── gadgets/           ← Reusable primitives (tokens, patterns)    │
│   ├── findings/          ← Confirmed vulnerabilities with full PoC    │
│   ├── reports/           ← Formatted reports ready for submission    │
│   ├── exploit/           ← Exploit scripts, probe containers, fuzzers │
│   └── submission-package/← Dockerfile, index.js for demo env         │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

## Data Flow

```
Target Domain
    │
    ▼
┌─────────────┐     ┌──────────────┐     ┌──────────────┐
│ 21 Recon    │────▶│ AI-Powered   │────▶│ Adversarial  │
│ Tools       │     │ Hunting      │     │ Validation   │
│ (subfinder, │     │ (66 vuln     │     │ (P8: escalate│
│  httpx,     │     │  classes,    │     │  P9: repro   │
│  nuclei,    │     │  3 AI models)│     │  P10: kill)  │
│  katana...) │     │              │     │              │
└─────────────┘     └──────────────┘     └──────────────┘
                                               │
                                               ▼
                                        ┌──────────────┐
                                        │ 7-Question   │
                                        │ Gate → Pass? │
                                        └──────┬───────┘
                                           Yes │     │ No
                                               ▼     ▼
                                        ┌─────────┐ ┌──────────┐
                                        │ SUBMIT  │ │anti-     │
                                        │ to VRP  │ │patterns  │
                                        └─────────┘ └──────────┘
```

## Model Routing

| Phase | Model | Role | Why |
|-------|-------|------|-----|
| Recon / Volume | DeepSeek V4 | Broad surface scanning, file enumeration | Speed + context window |
| Primary Hunting | GPT-5.6 / Codex | Deep code analysis, exploit chain reasoning | Code understanding |
| Validation | Claude Opus | Adversarial gate (P8/P9/P10), hostile triage | Critical thinking, refuses hallucinations |

## The 7-Question Gate

Before ANY submission, every finding must survive:

1. **Is this actually exploitable?** Not just misconfigured — actually weaponizable.
2. **Does this affect real data?** Not just test data, not just your own account.
3. **Is this 100% in scope?** Per the program's published policy.
4. **Would a reasonable program pay for this?** Or is it on the "never pay" list?
5. **Complete, reproducible PoC?** Exact HTTP requests, not descriptions.
6. **False positives ruled out?** Read-only? Sandboxed? Unexploitable?
7. **Realistic severity?** Not what you wish — what it actually is.

## Anti-Patterns Log

Dead ends that consumed significant time. Logged so you NEVER retest them:

- `roles/editor` (2026) ≠ `roles/editor` (pre-2024) — stripped of `getAccessToken`, `signJwt`
- Any role with "admin" → PE from admin = $0 (Google: "intended behavior")
- GKE metadata concealment bypass — known since 2018, documented mitigation
- `iam.serviceAccounts.actAs` kills privilege delta on Cloud Build chains
