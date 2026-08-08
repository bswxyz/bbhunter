---
name: session-search
description: Use this skill when the user references something from a past Claude Code session — e.g. "what was that endpoint we found yesterday", "find the JWT we extracted last week", "where's that SSRF lead from the Adobe target". Searches across all past Claude Code session logs.
---

# Session Search Skill

Past Claude Code sessions are a goldmine — endpoints discovered, payloads tried, gadgets
collected, partial findings. This skill makes them searchable.

## When to Invoke
- "What was that endpoint we found in [target]?"
- "Find the JWT/cookie/token we used last [time]"
- "Where's the [vuln type] lead from yesterday?"
- "I remember we tried [thing] — show me what happened"
- "Search my hunt notes for [keyword]"

## How to Search

Claude Code stores session logs as JSONL files. Default location:
```
~/.claude/projects/[project-encoded-path]/
~/.claude/sessions/
```

Plus, your hunting notes are in `~/bug-bounty/targets/[target]/notes/`.

### Search Sources (In Order of Priority)

```bash
# 1. Search hunt notes/findings/leads/gadgets first (most curated)
rg -i "$KEYWORD" ~/bug-bounty/targets/

# 2. Search all Claude session logs
rg -i "$KEYWORD" ~/.claude/projects/ ~/.claude/sessions/ 2>/dev/null

# 3. Search all skill outputs and saved artifacts
rg -i "$KEYWORD" ~/.claude/
```

### Common Search Patterns

```bash
# Find all references to a specific endpoint or path
rg "/api/v[0-9]+/users" ~/bug-bounty/

# Find a bearer token / JWT (looking for the eyJ... start)
rg "eyJ[A-Za-z0-9_-]{40,}" ~/bug-bounty/ ~/.claude/ 2>/dev/null

# Find all targets where you've found XSS
rg -l "stored xss confirmed" ~/bug-bounty/targets/

# Find any session that touched a specific domain
rg -i "target\.com" ~/.claude/projects/

# Find all SSRF leads across all targets
rg -l -i "ssrf" ~/bug-bounty/targets/*/leads/

# Find a specific HTTP request you ran
rg "POST /api/v1/.*impersonate" ~/.claude/ ~/bug-bounty/
```

## Best Practice — When User Asks Vague Questions

If the user says "what was that thing we found about [target] last week":

1. Start with target's notes folder: `~/bug-bounty/targets/[target]/`
2. List recent files modified: `ls -lt ~/bug-bounty/targets/[target]/`
3. Show top hits via ripgrep with surrounding context (`-C 3`)
4. Summarize what you find — don't just dump raw matches

## Output Format

When you find relevant past content:
```
Found 3 mentions of "<keyword>" across past sessions:

1. ~/bug-bounty/targets/adobe/leads/ssrf-pdf-export.md (modified 2 days ago)
   "Found SSRF in /api/v2/pdf/render via url parameter — needs Collaborator confirmation"

2. ~/.claude/projects/adobe/session-2026-04-29.jsonl (29 April)
   Tested with Collaborator URL — DID hit. Need to escalate to AWS metadata.

3. ~/bug-bounty/targets/adobe/findings/ (no findings yet)

Recommended next action: pick up the SSRF in /api/v2/pdf/render and try AWS metadata
extraction now that Collaborator hit confirmed.
```

## When Memory Is Stale

Claude session logs may have been compressed/rotated. If a search yields nothing:
- Check the hunt notes manually
- Ask the user to recall the rough timeframe
- Suggest re-running on the target with fresh eyes
