---
name: ai-hunting
description: AI-assisted bug bounty hunting — prompts, systems, models, and tooling. Invoke to: craft AI prompts for hunting, set up AI tooling, build an automated pipeline, or consult the AI bug bounty research knowledge base. Covers wp2shell methodology, focused weirdness, adversarial validation, model routing, and harness design.
---

# AI Bug Bounty Hunting

When invoked, this skill provides:
1. Research-backed AI prompt patterns for bug bounty
2. System design and harness architecture
3. Model selection and routing guidance
4. Tooling setup and MCP configuration
5. Target-specific prompt crafting

---

## Knowledge Base

The full curated research lives at:
**https://github.com/bswxyz/ai-bug-bounty-research**

Key files for reference:
- `01-creators.md` — 15+ researchers, post links, methodology summaries
- `02-prompts-and-techniques.md` — Verbatim prompts (wp2shell) + reconstructions
- `03-systems-and-architecture.md` — @mdp_sec 5-phase pipeline deep dive
- `04-models-and-tools.md` — Model comparison + GitHub repos + MCP configs
- `05-patterns-and-insights.md` — Unifying principles, unspoken truths
- `06-underdogs.md` — Under-2000-follower creators worth following
- `07-article-blueprint.md` — Article structure + Grok synthesis prompt
- `prompts/wp2shell-verbatim.md` — Adam Kues' full prompt + adaptation guide
- `prompts/focused-weirdness-reconstructed.md` — Reverse-engineered @mdp_sec prompt
- `tools/setup-commands.md` — Copy-paste install/config commands

---

## Core Principles

### The Thesis
**The prompt is 5%. The harness is 95%.**

Every high-performing AI bug bounty system spends 80%+ of its value on tooling, state management, and adversarial validation. The model finds leads. The harness proves them.

### The Unifying Principle
Every top performer does ONE thing: **refuses to accept the model's first "nothing here / I'm done" signal.**

| System | Persistence Mechanism |
|--------|----------------------|
| Adam Kues | 6-hour floor + anti-convergence + "do not return" |
| @mdp_sec | 5-phase pipeline, 83% findings from post-linear "focused weirdness" |
| @aituglo | "keep going" loop + human triage (50 leads → 1-2 real) |

### The Three Pillars
Every production AI bug bounty system needs:
1. **Persistence** — prevents the model from stopping (time floor, loop, multi-phase)
2. **Validation** — catches hallucinations before they become reports (adversarial review, reproduction, hostile triage)
3. **Memory** — prevents starting from zero (prior findings, operation maps, session state)

---

## Key Creators & Their Contributions

### Tier 1 — Proven Bounties
- **@mdp_sec** (1.4k followers) — $104,238 in 166 days, 243 reports, ~95% automated. 5-phase pipeline. 100 Chrome profiles. Post: https://x.com/mdp_sec/status/2085187655101530370
- **Adam Kues / Searchlight** — wp2shell: pre-auth WordPress RCE via GPT-5.6 Sol in ~10 hours. Prompt verbatim available.
- **@ClovisMint** (8.4k) — $130K+ from AI product vulns (Meta AI, prompt injection → ATO)
- **CTBB Podcast** (@ctbbpodcast) — Covered wp2shell. Discussion on AI impact on bounty economics.

### Tier 2 — Real Methodology
- **@lostsec_ / Coffin** (30k) — Claude Code + DeepSeek V4 Flash setup. YouTube walkthrough. **User knows him personally — DM for exclusive content.**
- **@aituglo** (2k) — "Keep going" loop pioneer. Most honest about pain points: dupes, model switching, triage overhead. Switched Claude → Codex.
- **@medusa_0xf** (9k) — Documents model refusal/safety-router friction for legitimate pentesting.

### Tier 3 — Meta/Commentary
- **@Rhynorater** (38k) — CTBB host. AI removes friction, doesn't replace judgment.
- **@rez0__** (73k) — "Codex is cracked." Symlink trick for multi-platform skills.
- **@S1r1u5_** — AI overconfidence critique. "Researcher with taste + AI."

### Underdogs
- **@horizonfps** — Open-sourced 103-tool MCP server
- **@nice_hacker_** — BAC/PII via public redmind AI skill, paid bounty
- **@elkrispis** — OpenCode + DeepSeek, ~10¢/day intensive use
- **@hieund1994** (~30 followers) — CodeBrain memory + Claude Code experiment

---

## Prompt Patterns

### Pattern 1: wp2shell Research Prompt (Adam Kues — VERBATIM)

The full prompt is in the GitHub repo at `prompts/wp2shell-verbatim.md`. Key techniques:
1. **Anti-convergence registry** — group agents by research idea, throttle dominant approaches
2. **Diverse portfolio + explicit surface list** — name 10+ attack surfaces, keep multiple routes alive
3. **No git history** — force first-principles analysis, prevent CVE/diff cheating
4. **6-hour minimum + anti-early-exit** — override the #1 AI failure mode
5. **Concrete win condition** — "read /flag", not "find bugs"
6. **Root agent synthesis loop** — active research management
7. **Adversarial double-check** — every finding sanity-checked by independent agents

### Pattern 2: Focused Weirdness (Reconstructed from @mdp_sec)

See `prompts/focused-weirdness-reconstructed.md` in the repo. Core structure:
- Context: operation map, live sessions, broad test results, prior findings
- Task: re-examine anomalous behavior. Follow the weird.
- For each: reproduce → find exact condition → escalate → record → self-disprove
- Stop only when every anomaly has a recorded outcome
- 83% of findings originate from this phase (not linear testing)

### Pattern 3: "Keep Going" Loop (@aituglo)

Simplest entry point:
```
while True:
    AI.hunt(target)
    if enough_leads:
        human_triage(50_leads → 1-2 real bugs)
```
Key insight: "You'd never manage a real intern that way." But for AI, it works.
Important: @aituglo switched from Claude to Codex because Claude refuses to keep going.

### Pattern 4: Adversarial Validation (P8/P9/P10 — @mdp_sec)

- **P8 (Validator):** Validates finding + tries every safe escalation path
- **P9 (Independent Reproducer):** Reproduces from scratch, fixes proof, checks screenshots
- **P10 (Hostile Triager):** Does NOT believe the report. Can pass, downgrade, or reject. Cannot invent angles to save weak reports.

### Pattern 5: Model Routing (@mdp_sec)

```
RECON:           Grok (speed)
PRIMARY DRIVER:  Codex / GPT-5.6 Sol (sustained agentic work)
REVIEWER:        Claude Opus (hallucination detection, structured validation)
COST VOLUME:     DeepSeek V4 Flash (high-volume phases)
```

---

## Model Consensus (August 2026)

| Use Case | Model | Why |
|----------|-------|-----|
| Deep code audit, multi-agent chains | GPT-5.6 Sol Ultra / Codex | Sustained multi-agent, low refusal rate |
| Validation, "2nd eyes" | Claude Opus 4.6/4.8 | Structured reasoning, hallucination detection |
| Cost-sensitive volume, recon | DeepSeek V4 Flash | ~10¢/day for heavy use |
| Fast browser driving, recon | Grok | Speed |
| Harness (tool ecosystem) | Claude Code | Best MCP + skills ecosystem |
| Harness (agentic runs) | Codex CLI | Better for long-horizon autonomous work |

**The Shift (Summer 2026):** Multiple top hunters independently abandoned Claude as primary driver.
- @aituglo: "Claude is getting worse… it doesn't want to work… GPT keeps going without flinching."
- @rez0__: "codex is cracked."
- @mdp_sec: "codex is the driver. claude is 2nd eyes."

---

## Tooling & Setup

### Quick Install (Level 1 — Tonight)
```bash
# Claude Code
npm install -g @anthropic-ai/claude-code

# Skill pack
git clone https://github.com/elementalsouls/Claude-BugHunter.git ~/Claude-BugHunter

# Burp MCP (requires Burp Suite Pro with MCP Server extension)
claude mcp add burp --transport sse --url http://127.0.0.1:9876/

# Caido MCP (alternative)
git clone https://github.com/c0tton-fluff/caido-mcp-server.git

# Multi-platform symlink (@rez0__ trick)
ln -s ~/.claude/claude.md ~/.codex/agent.md
ln -s ~/.claude/skills ~/.codex/skills
```

### Other Skill Packs
- `github.com/shuvonsec/claude-bug-bounty` — MCP clients included
- `github.com/Rifteo/skills/tree/main/redmind` — Proven (found paid BAC/PII)
- `github.com/elementalsouls/Claude-OSINT` — 90+ recon modules

### Cost-Optimized Stack
Claude Code harness + DeepSeek V4 Flash for heavy lifting. ~10¢/day intensive use (@elkrispis).

---

## How to Help the User

When this skill is invoked, assess what phase they're in and respond accordingly:

### If They Need Setup Help
- Guide through tooling installation step by step
- Ask what proxy they use (Burp Pro, Burp Community, Caido, other)
- Ask if Claude Code and/or Codex CLI are installed
- Verify each installation before moving to the next
- Don't move to hunting until tooling is confirmed working

### If They Need a Target-Specific Prompt
- Ask for: program name, tech stack, API type (REST/GraphQL/both), auth mechanism, what they already know
- Craft a prompt adapting the wp2shell structure:
  1. Concrete win condition specific to the target
  2. Explicit attack surface list matching the tech stack
  3. Anti-convergence heuristics
  4. Appropriate time floor
  5. Adversarial double-check requirement
- Include the "keep going" loop wrapper
- Suggest model routing (primary driver + reviewer)

### If They Need System Building Advice
- Reference @mdp_sec's 5-phase pipeline
- Start with Level 1 (tonight), progress through levels
- Emphasize: build the harness, not just the prompt
- Track what works and what doesn't — build memory

### If They Need Article Help
- Reference the article blueprint in the GitHub repo
- Help with specific sections
- Ensure all claims are attributed to specific creators with post links
- Push for including their own testing results

### If They Hit a Problem
- Model refusing? → Route to Codex/GPT-5.6. Claude increasingly refuses security work.
- Model stopping early? → Add time floor. Wrap in loop. Switch to Codex.
- Too many false positives? → Add adversarial validation (P8/P9/P10).
- Dupes on popular targets? → Hunt less popular targets. Go deeper than AI's first pass.
- High API costs? → Route volume phases to DeepSeek V4 Flash.

---

## The Dupe Problem (Critical Warning)

@aituglo documented this: when multiple hunters point the same AI models at the same scope, everyone finds the same bugs.

**Implications:**
- The edge is NOT running AI on popular targets
- Test programs others aren't testing
- Go deeper than the AI's first pass
- Find the bugs the AI missed, not the ones it found
- Programs are cutting low/medium payouts and gating high payouts behind VIP/private access

---

## What NOT to Do

- ❌ Don't hunt for "the one magic prompt" — it doesn't exist. Build the system.
- ❌ Don't submit AI findings without adversarial validation. P10 (hostile triage) everything.
- ❌ Don't use Claude as primary driver for long autonomous runs. It refuses too much.
- ❌ Don't target the same programs everyone else is targeting with AI. Dupe land.
- ❌ Don't trust AI output without live verification. The wp2shell prompt still needed Kues to verify SQLi on a real install.
- ❌ Don't publish findings without confirming they're in scope and actually exploitable.
