# Target Directory Template

When you start a new bug bounty target, create this structure:

```
targets/<program-slug>/
├── CLAUDE.md           ← Program profile, scope, reward structure
├── SURFACE.md          ← Attack surfaces mapped and prioritized
├── anti-patterns.md    ← Dead ends — logged so you never retest
├── notes/              ← Observations, recon intel, tech stack, session logs
│   ├── 00-phase1-map.md
│   ├── 01-mapping-prompt.md
│   ├── 02-recon-intel.md
│   └── ...
├── leads/              ← Potential vulns worth deeper investigation
│   └── 01-something-interesting.md
├── gadgets/            ← Reusable primitives (tokens, endpoints, patterns)
│   └── 01-useful-primitive.md
├── findings/           ← CONFIRMED vulnerabilities with complete PoC
│   └── 01-finding-name.md
├── reports/            ← Formatted reports ready for submission
│   └── 01-finding-name.md
├── exploit/            ← Exploit scripts, probe containers, fuzzers
└── submission-package/ ← Dockerfile + code for reproducible demo
```

## File Templates

### CLAUDE.md

```markdown
# <Program Name> — Target Profile

## Program
- **Name:** <Program Name>
- **Page:** <VRP URL>
- **Max payout:** $<amount>
- **Scope:** <summary>

## Reward Structure
<copy from program page>

## Products in Scope
<list with tiers>

## Attack Patterns (Ranked by Payout)
<what works on this program>

## Methodology
<program-specific recon and testing>

## Anti-Patterns (Avoid)
<what doesn't work on this program>
```

### Lead Format

```markdown
# LEAD <N>: <Title>

**Status:** <UNKNOWN | TESTING | CONFIRMED | DEAD>
**Severity:** <S0 | S1a | S1c | S1f | S2>
**Est. Bounty:** $<range>

## Starting Permission
<what permission does the attacker start with>

## The Chain
<step-by-step exploitation path>

## What Needs Testing
1. [ ] Step 1
2. [ ] Step 2

## Related
- <links to similar findings, research, prior art>
```

### Finding Format

```markdown
# FINDING: <Title>

**Status:** CONFIRMED — Exploit chain verified end-to-end
**Severity:** <severity>
**Date:** <YYYY-MM-DD>

## Exploit Chain (Verified)

<diagram or step-by-step>

## Verified Results

| Step | Value |
|------|-------|
| ... | ... |

## PoC

<code block>

## Requirements

- <permission 1>
- <permission 2>

## Impact

<concrete impact statement>

## Google's Position (if known)

<wont-fix, fixed, acknowledged, etc.>
```
