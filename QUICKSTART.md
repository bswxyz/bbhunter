# Bug Bounty Hunting — Quick Start

Paste this at the start of any hunting session.

---

## Start the Environment

```bash
# 1. Launch all MCP servers (4 servers, 20 tools)
~/.bugbounty/mcp-servers/start-all.sh start

# 2. Check everything is healthy
~/.bugbounty/mcp-servers/start-all.sh dashboard
```

---

## Inject Target Memory

```bash
# Load everything we know about this target
node ~/.bugbounty/memory/memory.js inject <target-name>
```

This dumps: previous findings, past sessions, reusable gadgets, anti-patterns (dead ends — DON'T retest).

---

## Start Hunting

```bash
# Initialize the autonomous hunt loop
node ~/.bugbounty/loop/hunt-loop.js start <target-name>

# Advance to first surface
node ~/.bugbounty/loop/hunt-loop.js next

# Check status anytime
node ~/.bugbounty/loop/hunt-loop.js status
```

**Then in Claude Code:** start hunting on the selected surface and approach.

The hunt loop auto-rotates through 14 attack surfaces, forces novel approaches on revisit, and auto-transitions into Focused Weirdness after broad testing.

---

## When You Find Something

```bash
# 1. Vault the evidence IMMEDIATELY
node ~/.bugbounty/evidence/vault.js create \
  --target <target> --id <id> --title "<title>" \
  --severity CRITICAL --vuln-class <class> \
  --endpoint "<method> <url>"

# 2. Log it to private memory
node ~/.bugbounty/memory/memory.js log-finding \
  --target <target> --title "<title>" \
  --severity CRITICAL --vuln-class <class>

# 3. Track in metrics
node ~/.bugbounty/metrics/metrics.js log \
  --id <id> --target <target> --title "<title>" \
  --severity CRITICAL --model claude
```

---

## Before Submitting — Adversarial Validation

```
/adversarial-validate
```

Or manually run the P8 → P9 → P10 gate:

| Stage | What | Verdict |
|-------|------|---------|
| **P8** | Validate + Escalate — find the REAL impact ceiling | pass/downgrade |
| **P9** | Independent Reproduction — clean session, no original proof | reproduce/fail |
| **P10** | Hostile Triager — try to KILL the report | pass/downgrade/block/reject |

Only findings that survive P10 get submitted.

---

## When You Hit a Dead End

```bash
# Log anti-patterns so we never retest them
node ~/.bugbounty/memory/memory.js log-pattern \
  --name "<pattern name>" --category anti-pattern \
  --description "<why it's a dead end>"

# Log reusable gadgets
node ~/.bugbounty/memory/memory.js log-pattern \
  --name "<gadget name>" --category gadget \
  --description "<what it gives you>"

# Record session
node ~/.bugbounty/memory/memory.js log-session \
  --target <target> --duration <minutes> \
  --leads <tested> --found <confirmed> --dead <dead-ends>
```

---

## MCP Tools — Available in Every Session

| Server | Tools | Use For |
|--------|-------|---------|
| **evidence-vault** | `vault_create`, `vault_add`, `vault_list`, `vault_export`, `vault_validate` | Store PoC evidence, validation reports |
| **h1-bugcrowd** | `program_scope`, `search_reports`, `duplicate_check`, `program_info`, `my_submissions` | Check scope, search for dupes, track submissions |
| **scope-monitor** | `watch_program`, `list_watched`, `check_now`, `get_changes`, `stop_watching` | Monitor program scope for new assets |
| **oob-server** | `generate_payload`, `check_callbacks`, `list_callbacks`, `clear_callbacks` | Detect blind SSRF, XXE, SQLi via callbacks |

---

## Browser Profiles (for multi-role testing)

```bash
# Create isolated profiles
node ~/.bugbounty/profiles.js create admin-<target> --target <target> --role admin
node ~/.bugbounty/profiles.js create user-<target> --target <target> --role user

# List profiles
node ~/.bugbounty/profiles.js list

# Launch a profile
node ~/.bugbounty/profiles.js launch admin-<target>
```

---

## Metrics & Reporting

```bash
# Generate performance report
node ~/.bugbounty/metrics/metrics.js report

# Update submission status
node ~/.bugbounty/metrics/metrics.js update --id <id> --status bounty-paid --bounty 5000

# Log model performance
node ~/.bugbounty/metrics/metrics.js model --model claude --target <t> --outcome found
```

---

## Hunt Loop Phases

```
init → recon → surface-select → hunt → focused-weirdness → validate → record → complete
```

- **hunt**: Broad testing on current surface with novel approach
- **focused-weirdness**: AUTO after all surfaces tested — revisit anomalies. Where 83% of findings come from.
- **validate**: P8 → P9 → P10 gate
- **record**: Update state, check win conditions, pick next surface

---

## Quick Reference Card

```bash
# Dashboard
~/.bugbounty/mcp-servers/start-all.sh dashboard

# Memory
node ~/.bugbounty/memory/memory.js inject <target>
node ~/.bugbounty/memory/memory.js stats
node ~/.bugbounty/memory/memory.js search <query>

# Hunt
node ~/.bugbounty/loop/hunt-loop.js start <target>
node ~/.bugbounty/loop/hunt-loop.js status
node ~/.bugbounty/loop/hunt-loop.js next
node ~/.bugbounty/loop/hunt-loop.js stop

# Evidence
node ~/.bugbounty/evidence/vault.js create --target <t> --id <id> --title "<t>" --severity <s>
node ~/.bugbounty/evidence/vault.js list
node ~/.bugbounty/evidence/vault.js export --target <t> --id <id>

# Metrics
node ~/.bugbounty/metrics/metrics.js log --id <id> --target <t> --title "<t>" --severity <s>
node ~/.bugbounty/metrics/metrics.js report

# Server control
~/.bugbounty/mcp-servers/start-all.sh start|stop|restart|status|logs
```

---

## Model Routing

| Phase | Model | Why |
|-------|-------|-----|
| Recon, volume scanning | DeepSeek V4 | Cheap, fast |
| Primary hunting, code analysis | Codex / GPT-5.6 Sol | Sustained multi-agent, low refusal |
| Validation, adversarial review | Claude Opus | Structured reasoning, catches hallucinations |

---

## 7-Question Gate — Before ANY Submission

1. Is this actually exploitable, not just misconfigured?
2. Does this affect real user data, money, or accounts?
3. Is this 100% in scope per the program policy?
4. Would a reasonable program pay for this?
5. Do I have a complete, reproducible PoC with exact HTTP requests?
6. Have I ruled out false positive indicators?
7. What is the realistic severity — not what I wish it was?

**If any answer is "no" or "not sure" — do not report.**
