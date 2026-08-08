---
name: report-writer
description: Use this skill when writing a bug bounty report for submission to HackerOne, Bugcrowd, Intigriti, Immunefi, or any program. Generates a concise, technical, impact-first report with reproducible PoC. Invoke whenever the user asks to write up a finding, draft a report, or submit a bug.
---

# Report Writer Skill

## Hard Rules
- **One bug = one report.** Never blend multiple findings into one submission.
- **Under 600 words.** Triagers read fast. Long reports get skimmed and dropped.
- **No "could potentially."** If you can't prove it, don't write it.
- **No flavor text.** No "I'm pleased to report" / "interesting finding" / "rabbit hole"
  language. Triagers care about: what, where, how, impact.
- **Impact first.** The reader should understand the business impact in the first 2 sentences.
- **Read it for accuracy, not tone.** Then read it again.

## Severity Calibration (Be Honest, Not Hopeful)
| Severity | Use When | Common Mistakes |
|----------|----------|-----------------|
| Critical | Unauth RCE, mass PII leak, full ATO any user, payment bypass at scale | Inflating an authed RCE on attacker's own account |
| High | Authed RCE, ATO via specific chain, SSRF to cloud metadata, SQLi w/ data | Calling a stored XSS critical without ATO chain |
| Medium | IDOR on sensitive data, stored XSS w/ session impact, auth bypass to limited data | Calling a low-impact IDOR medium |
| Low | Reflected XSS, info disclosure, misconfigs with proof of concrete impact | Reporting CORS / missing headers as low |
| Informational | Don't submit. Don't waste triager bandwidth. | Submitting these and damaging your signal |

If you're tempted to round UP, round down instead. Inflated reports kill your signal-to-noise
ratio with the triage team — every future report from you is read with suspicion.

## Mandatory Report Structure

```markdown
# [Vulnerability Type] in [Endpoint/Feature] allows [Concrete Impact]

## Summary
[1-2 sentences. State the bug class, the affected functionality, and what an attacker can do.
Example: "A missing authorization check on POST /api/v1/users/{id}/profile allows any
authenticated user to modify the profile of any other user, including their email address,
which can be chained with the password reset flow to take over arbitrary accounts."]

## Severity
[Critical / High / Medium / Low] — CVSS:X.X (vector if relevant)

## Affected Endpoint
- URL: `https://target.com/api/v1/users/{id}/profile`
- Method: POST
- Authentication: Required (any authenticated user)
- Affected parameter: `id` in path

## Steps to Reproduce
1. Register two accounts: Account A (attacker) and Account B (victim).
2. Note Account B's user ID: 12345
3. Authenticate as Account A.
4. Send the following request:

   ```http
   POST /api/v1/users/12345/profile HTTP/1.1
   Host: target.com
   Authorization: Bearer <Account A's token>
   Content-Type: application/json

   {"email": "attacker@evil.com"}
   ```

5. Observe response: HTTP 200 with success body.
6. Account B's email is now `attacker@evil.com`.
7. Trigger password reset from login page using `attacker@evil.com`.
8. Reset link arrives at attacker mailbox. Account takeover complete.

## Impact
[Concrete, specific. Numbers if possible.]
"An attacker can take over any of the X million users on the platform by knowing only
their user ID, which is exposed publicly via [other endpoint]. This results in full account
takeover including access to private messages, billing information, and connected services."

## Proof of Concept
[HTTP request/response, video, or screenshot. Real data only.]

## Suggested Fix
[Brief. Triage team usually knows what to do — this is courtesy.]
"Add authorization check that the authenticated user matches the {id} in the path,
or has admin role."

## References
[Optional. CWE, related CVEs, related disclosed reports.]
- CWE-639: Authorization Bypass Through User-Controlled Key
```

## Pre-Submission Checklist
Before submitting, verify ALL:
- [ ] Title is specific and describes impact (not "XSS found" — "Stored XSS in profile bio leads to admin ATO")
- [ ] PoC works on a fresh session (don't rely on my browser state)
- [ ] All sensitive data in screenshots is redacted EXCEPT the data needed to prove the bug
- [ ] Severity matches actual impact, not desired payout
- [ ] No second bug is hidden inside this one — separate them
- [ ] No theoretical language ("could", "might", "potentially") — only proven facts
- [ ] Steps to reproduce work for someone with no prior context
- [ ] In-scope verified against current program policy

## Common Failures to Avoid
- **Mixing bugs:** "I also noticed CSRF here, and missing rate limit there..." — make these separate reports or skip.
- **Over-explaining:** Triagers know what XSS is. Don't lecture. Show the bug.
- **Hyperbolic impact:** "Complete catastrophic compromise" when it's an authed self-XSS.
- **Missing exploit chain:** A "low" by itself can be a "high" with the chain spelled out.
- **No real impact demonstration:** Showing `<script>alert(1)</script>` triggers — but who cares? Show stealing the session, exfiling tokens, or hitting an admin endpoint.

## Platform-Specific Notes
- **HackerOne:** Use markdown. Severity dropdown. Attach files for video PoC.
- **Bugcrowd:** Similar markdown. Use their VRT classification.
- **Intigriti:** Strict structure preferred. CVSS required for high+.
- **Immunefi:** Web3 — must include exploit smart contract or detailed transaction simulation.
- **Meta (self-hosted):** They want concrete user impact framing. Tie to their products.

## When the User Asks to Write a Report
1. Ask if they have the finding details documented (in findings/ folder)
2. If yes, read those files
3. Generate the report following this structure
4. Save to reports/ folder with filename: `[severity]-[short-title].md`
5. Read it back to the user for accuracy check before submission
