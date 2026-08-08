---
name: hackbot-patterns
description: Arcanum hackbot architecture patterns — micro-scoping, Related Research Terms, automation/AI split, RAG packs, kill switches, DSPy. Use when designing AI agents for specific vulnerability classes or building multi-agent hunting pipelines.
---

# Hackbot Architecture Patterns

Based on https://arcanum-sec.com/blog/hackbots/ — battle-tested patterns for building AI bug bounty agents that actually work.

---

## Pattern 1: Micro-Scoping

### The Rule
**One agent, one vulnerability subtype. Never broader.**

| ❌ Wrong | ✅ Right |
|----------|---------|
| "SQL injection bot" | Error-based SQLi agent, Blind SQLi agent, Union-based SQLi agent |
| "XSS bot" | DOM-based XSS agent, Stored XSS agent, Reflected XSS agent |
| "SSRF bot" | AWS metadata SSRF agent, Internal service SSRF agent, Blind SSRF agent |
| "Auth bot" | JWT attack agent, OAuth misconfig agent, Session fixation agent |

### Why
"Micro-scoped vulnerability agents are the only way I've seen AI hackbots evolve past demos and into tools people actually trust."

A broad agent has too many attack patterns to hold in context. A narrow agent knows its subtype deeply — every bypass, every encoding trick, every framework-specific quirk.

### How to Build
```
Agent: "Union-based SQLi Hunter"
Context:
  - UNION SELECT syntax for MySQL, PostgreSQL, MSSQL, Oracle
  - Column counting techniques (ORDER BY, NULL stacking)
  - Data type coercion tricks per DB engine
  - WAF bypass specific to UNION injection
  - Error suppression techniques
  - Known UNION-based payloads from PayloadsAllTheThings

DOES NOT KNOW: error-based SQLi, blind SQLi, time-based SQLi, stacked queries.
Those are OTHER agents. This agent only does UNION.
```

---

## Pattern 2: Related Research Terms

### The Rule
Seed system prompts with keywords that steer the model's attention. These are NOT instructions — they're mental priming.

### Example: SSRF Agent
```
Related Research Terms:
  - metadata endpoint, link-local, 169.254.169.254
  - AWS IMDSv1, IMDSv2, token-based access
  - GCP metadata, Azure Instance Metadata Service
  - internal service discovery, port scanning via SSRF
  - DNS rebinding, TOCTOU, redirect-based bypass
  - gopher://, dict://, file:// protocol handlers
  - cloud credential exfiltration
  - blind SSRF, out-of-band, collaborator
```

### Example: JWT Agent
```
Related Research Terms:
  - alg:none, RS256→HS256 key confusion
  - kid, jku, x5u header injection
  - weak HMAC secrets, jwt-cracker, john
  - token sidejacking, refresh token reuse
  - JWT in URL, JWT in localStorage vs cookies
  - claim manipulation, role escalation
```

### Why It Works
"These aren't things to act on but rather guide the model to the right mental neighborhood." The model's attention mechanism weights these terms — it "sees" attack patterns it might otherwise miss.

---

## Pattern 3: Examples Beat Instructions

### The Rule
Include up to 10 input/output pairs. A 500-word system prompt + 10 examples outperforms a 2000-word system prompt with no examples.

### Format
```
INPUT: [raw HTTP response, HTML snippet, API response]
OUTPUT: [structured analysis]

Example 1:
INPUT:
HTTP/1.1 200 OK
{"user": {"id": 123, "email": "user@example.com", "role": "user"}}

OUTPUT:
{
  "finding": "IDOR — user ID enumeration",
  "confidence": "high",
  "next_step": "Attempt to access /api/users/124 with same auth token",
  "impact_if_confirmed": "Unauthorized access to other users' PII (email, role)",
  "false_positive_check": "Verify user 124 is NOT the authenticated user's own data"
}
```

---

## Pattern 4: Automation/AI Split

### The Rule
"Automate the predictable. AI for analysis, interpretation, or synthesis. Never swap."

| Scripts Do (Fast, Deterministic) | AI Does (Analysis, Judgment) |
|----------------------------------|------------------------------|
| Directory enumeration | Interpreting unusual response codes |
| Port scanning | Prioritizing interesting services |
| JSON parsing / field extraction | Identifying auth patterns, IDOR surfaces |
| grep for secrets/tokens | Assessing token scope and impact |
| Subdomain enumeration | Choosing which subdomains to investigate |
| HTTP request/response capture | Analyzing auth flow weaknesses |
| Diffing responses (A vs B account) | Deciding if the difference is a vuln |

### Exception
"JavaScript parsing is a particular strength of AI agents." Let AI analyze JS bundles — it finds API endpoints, hardcoded keys, and auth patterns that regex misses.

---

## Pattern 5: RAG Per Agent

### The Rule
Each agent gets a curated knowledge pack. NOT raw web access.

| Agent Type | RAG Pack Contents |
|------------|-------------------|
| Union SQLi | PayloadsAllTheThings UNION payloads, DB-specific syntax sheets, WAF bypass techniques |
| IDOR | 20 HackerOne disclosed IDOR reports, parameter naming patterns, auth check bypass patterns |
| SSRF | Cloud metadata endpoints per provider, bypass techniques, protocol handler reference |
| JWT | jwt.io debugger patterns, known weak secrets, header injection payloads |

**Sources:** HackerOne hacktivity, Bugcrowd crowdstream, Exploit-DB, SecLists, PayloadsAllTheThings, disclosed reports, synthetic data for esoteric vulns.

### Synthetic Data
For rare vuln classes with few public reports: generate synthetic reports that "look like the vulnerability the agent is searching for" to tune the model's attention. Requires manual tuning.

---

## Pattern 6: Kill Switches

### The Rule
"Agents running too long equals hallucinations and token burn."

| Kill Switch | Trigger |
|-------------|---------|
| Time limit | Agent stops after N minutes (set at start) |
| Repetition detector | Same output pattern 3x in a row → kill |
| Token budget | Hard cap per agent per run |
| Confidence threshold | Findings below X% confidence → don't escalate |
| Human review gate | Any finding above "medium" severity → pause for human |

---

## Pattern 7: Data Sanitization

### The Rule
"I run all data through scripts that clean, dedupe, and tag before the model sees anything."

| Step | What |
|------|------|
| Clean | Strip noise (headers, tracking params, session tokens from other tests) |
| Dedupe | Remove duplicate responses, similar error pages |
| Tag | Label each piece of data by source (recon, manual, automated) |
| Structure | JSON or key-value, never raw HTML unless specifically testing that page |

---

## Pattern 8: Human-in-the-Loop

### The Rule
The AI finds leads. The human spots "juicy named functions" and says: "go deeper on this."

### Workflow
```
AI: "Found 50 potential leads on target X"
Human: "This endpoint /api/internal/users has an interesting auth pattern. Focus there."
AI: [Deep dive on that one endpoint]
Human: "The function checkUserAccess() looks suspicious. Audit it."
AI: [Detailed analysis of that function + all callers]
```

The human provides TASTE. The AI provides SPEED.

---

## DSPy — Programmatic Prompt Optimization

### What It Is
A framework for programmatically engineering prompts. Instead of hand-writing prompts, define Signatures (input/output specs), Modules (prompt chains), and Optimizers (auto-tune prompts from examples).

### Link
https://dspy.ai — full documentation
https://ritikjain51.medium.com/dspy-a-framework-for-programming-and-foundation-models-fe9d78d0af03 — intro
https://www.bugcrowd.com/blog/hacking-llm-applications-in-the-trenches-with-dspy/ — Bugcrowd's DSPy article

### When to Use
- When you find yourself tweaking the same prompt over and over
- When you have 20+ examples of successful findings and want the model to generalize
- When you need to auto-optimize prompts across multiple similar targets

### When NOT to Use
- First-time hunting on a new target (you don't have examples yet)
- When the wp2shell prompt structure already works (it was hand-tuned by experts)
- When you need rapid iteration (DSPy adds a framework layer)

---

## Additional Resources from Arcanum

| Resource | Link |
|----------|------|
| Puppeteer MCP | https://github.com/merajmehrabi/puppeteer-mcp-server |
| Playwright MCP | https://github.com/microsoft/playwright-mcp |
| Daniel Miessler (SecLists) | https://x.com/DanielMiessler |
| AIxCC DARPA Challenge | https://aicyberchallenge.com |
| LangChain | https://www.langchain.com |
| n8n (alternative to Claude Code) | https://n8n.io |

---

## Implementation Priority

| Priority | Pattern | Effort | Impact |
|----------|---------|--------|--------|
| **Immediate** | Related Research Terms | 5 min/agent | High — copy-paste into existing prompts |
| **Immediate** | Examples beat instructions | 10 min/agent | High — restructure existing prompts |
| **This week** | Micro-scoping for your top 3 vuln classes | 1 hour | Highest — better than our current "one agent per class" |
| **This week** | Automation/AI split | 30 min | Medium — mostly discipline, not new code |
| **This month** | Kill switches | 1 hour | Medium — prevents token waste |
| **This month** | RAG packs for top agents | 3 hours | High — replaces web search with curated knowledge |
| **Later** | DSPy optimization | Days | Variable — only when you have 20+ examples |
