# Report Template

Every report must be concise, technical, and impact-first. No hype, no flavor text.

**Rules:**
- Under 600 words per report
- Never say "could potentially" — prove it or don't write it
- Never exaggerate severity — one inflated report damages credibility for all future reports
- One bug = one report. Never blend multiple bugs into one submission
- Reread every report for accuracy, not for tone

---

```

**Title:** [Vuln Type] in [Endpoint] allows [Impact]

**Severity:** [Critical/High/Medium/Low] — [CVSS if relevant]

**Endpoint:** POST /api/v1/users/profile

**Summary:**
1-2 sentences. What the bug is and what an attacker can do with it.

**Steps to Reproduce:**
1. Authenticate as any user
2. Send the following request:
   ```
   POST /api/v1/users/profile HTTP/1.1
   Host: target.com
   Authorization: Bearer <token>
   Content-Type: application/json

   {"user_id": 12345}
   ```
3. Observe the response:
   ```json
   {
     "name": "Other User",
     "email": "other@example.com",
     "phone": "+1-555-0123"
   }
   ```

**Impact:**
Concrete, specific impact. Example:
"An unauthenticated attacker can read the PII (name, email, phone) of all
2.3M users by iterating the user_id parameter from 1 to 2300000."

NOT:
"Could potentially expose user data."

**PoC:**
[Exact HTTP request/response, or code snippet that demonstrates the bug]

**Remediation:**
[Optional — 1-2 sentences on the fix]
```

---

## Google VRP Specific Notes

### What Google Pays For

| Finding | Bounty | Class |
|---------|--------|-------|
| StubZero (Arvin Shivram) | $500K total | API fuzzing → internal RPC → RCE |
| Looker RCE (RyotaK) | $148K | Directory deletion → config injection → RCE |
| LeakyLooker (Liv Matan) | Undisclosed | Cross-tenant SQL injection in Looker Studio |
| ConfusedFunction | $10K+ | cloudfunctions.developer → compute SA (NON-admin!) |
| HTTP Smuggling (Paolo) | $8,500 | HTTP smuggling on Google infra |

### Winning Formula
1. **API-level bugs, not IAM-level** — Auth bypass, IDOR, RCE, not PE from admin
2. **Cross-tenant access** — S0 = $151K max
3. **Product-specific logic bugs** — Directory deletion, SQL injection, config injection
4. **Internal API access** — protobuf fuzzing, debug endpoints, clients6.google.com proxy
5. **NON-admin entry points** — "developer", "viewer", "user" roles that escalate

### What Gets Rejected
- Any role with "admin" or "editor" in the name → PE = $0
- "Wacky configurations" — even valid bugs pay less if no real customer uses that config
- Requiring prior access or unusual user interaction
- Low exploitability (< 100 customers in vulnerable state vs 100K)
- Submitting without proving the PE delta
