---
name: validator
description: Use this skill BEFORE writing any bug bounty report to validate whether a finding is real, in-scope, exploitable, and worth reporting. Runs the 7-question gate that filters false positives. Invoke whenever a potential vulnerability is identified, before spending time on a report.
---

# Validator Skill — The 7-Question Gate

Run this gate on every finding BEFORE writing a report. The goal is to kill weak findings
early so the user doesn't waste hours writing reports that get marked Informational/N/A
or harm their reputation with the triage team.

## The 7 Questions (Each Must Pass)

### 1. Is this actually exploitable?
- **Pass:** I have a working PoC that produces the impact end-to-end.
- **Fail:** "If the user clicked here while authenticated and the moon is full..."
- Test: Can a fresh attacker, with no insider knowledge, reproduce this?

### 2. Does this affect REAL data, REAL users, or REAL money?
- **Pass:** Demonstrated impact on production data, real user accounts, or financial flows.
- **Fail:** Only works on test/sandbox environments, mock data, or my own resources.
- Test: If I exploited this against a random victim, would they care?

### 3. Is this 100% in-scope per current program policy?
- **Pass:** Verified against the program's scope page TODAY (not last month's cache).
- **Fail:** "It's a subdomain of an in-scope domain so it's probably fine" — NO.
- Test: Is the exact asset listed, OR does the wildcard pattern unambiguously cover it?

### 4. Would a reasonable program PAY for this?
- **Pass:** Matches a vuln class the program explicitly rewards.
- **Fail:** It's on the "Never Pay" list below.
- Test: Have I seen this same bug class paid in disclosed reports for this program?

### 5. Is the PoC complete and reproducible?
- **Pass:** Exact HTTP requests, exact responses, working steps from clean state.
- **Fail:** "Just intercept the request and modify the X header, you'll see..."
- Test: Could a triager copy-paste my PoC into curl and reproduce immediately?

### 6. Have I ruled out false positive indicators?
Common false-positive signs:
- Endpoint returns sensitive data — but you already had access via UI
- Headers look concerning — but no real attack vector
- Subdomain takeover candidate — but the CNAME isn't actually claimable
- "Reflected" parameter — but no XSS context (just text)
- IDOR "found" — but the IDs were UUIDs, not enumerable
- Stored XSS — but it's only visible to the attacker themselves (self-XSS)

### 7. What is the REALISTIC severity?
Don't pick the severity you want. Pick what a calibrated triager would assign.
- Strip away hopeful language ("attacker COULD chain this with...")
- Focus on what the PoC actually proves
- If the chain isn't built, don't claim it
- If you can't reach impact, severity = lower

## The "Never Submit" List
These almost always come back Informational/N/A and damage your signal:

1. **CORS misconfigurations** — unless paired with concrete data extraction PoC against a logged-in user
2. **Missing security headers** (CSP, X-Frame-Options, HSTS) — informational
3. **Self-XSS** — requires attacker to social-engineer victim into pasting code
4. **Email enumeration** on login/signup forms — usually accepted as design tradeoff
5. **Rate limiting issues** — without account lockout bypass or business logic impact
6. **SSL/TLS version warnings** — unless actively exploitable
7. **Open redirect** — without a chain to ATO, OAuth bypass, or token theft
8. **Clickjacking** on non-sensitive pages — needs sensitive action to be valuable
9. **CSRF on non-sensitive actions** — must affect state with real impact
10. **Subdomain takeover** when the DNS doesn't actually point to a takeable service
11. **Cookie flags missing** (HttpOnly, Secure) — unless paired with real XSS
12. **Verbose error messages** — info disclosure only, not a vuln by itself
13. **HTTP TRACE / OPTIONS enabled** — needs real exploit chain
14. **Username/UUID exposure** — unless enables actual attack
15. **Self-DoS** — DoS on your own session/account
16. **Theoretical race conditions** — without working PoC showing real impact
17. **Default credentials warnings** — without actual access proof
18. **Information disclosure** of public-ish data (server version, framework name)
19. **Cache poisoning theoretical** — without working PoC affecting other users

## Output Format

For each finding, produce:

```
FINDING: [short description]

VALIDATOR RESULTS:
1. Exploitable? [PASS/FAIL] — [reason]
2. Real impact? [PASS/FAIL] — [reason]
3. In scope? [PASS/FAIL] — [reason]
4. Pays? [PASS/FAIL] — [reason]
5. PoC complete? [PASS/FAIL] — [reason]
6. False positive ruled out? [PASS/FAIL] — [reason]
7. Realistic severity? [Critical/High/Medium/Low] — [why]

VERDICT: [SUBMIT / KILL / NEEDS WORK / DOWNGRADE / CHAIN REQUIRED]

NEXT ACTION:
- If SUBMIT: invoke report-writer skill
- If KILL: log to notes/ as "validated false positive" + reason
- If NEEDS WORK: list specific gaps to fill before resubmitting
- If DOWNGRADE: revise severity, may still submit
- If CHAIN REQUIRED: identify the missing chain links to upgrade severity
```

## When to Invoke
- After identifying any potential vulnerability
- Before writing a report
- When user asks "is this worth reporting?"
- When tempted to write up something quickly to "rack up findings"
- ALWAYS before invoking report-writer skill
