# Adversarial Validation — The P8/P9/P10 Gate

Every finding MUST survive this three-stage validation before submission.
No exceptions. No shortcuts.

---

## P8 — Validate + Escalate

**Goal:** Confirm the bug is real AND find the maximum possible impact.

### Checklist
- [ ] Re-run the exact exploit steps from scratch
- [ ] Try to escalate: can you go from read → write? Single user → all users? Service → project?
- [ ] Test alternative attack paths (different methods, content types, parameters)
- [ ] Check if the same bug exists on sibling endpoints
- [ ] Document the MAXIMUM confirmed impact (not what you wish)

### Escalation Chain Template
```
Starting permission: <lowest permission needed>
  → Step 1: <exploit step>
  → Step 2: <escalation step>
  → Step N: <final impact>
Ending permission: <what you can now do>
PE Delta: <starting → ending gap — bigger = higher payout>
```

---

## P9 — Independent Reproduction

**Goal:** A stranger with the same starting permissions can reproduce this 100%.

### Checklist
- [ ] Spin up a FRESH environment (new project, new account, clean state)
- [ ] Follow the steps EXACTLY as written in the finding
- [ ] Do NOT use any undocumented knowledge or assumptions
- [ ] Every step produces the claimed result
- [ ] If any step fails, the finding is NOT ready

### Common P9 Failures
- "I had an extra permission I forgot about"
- "I was using a cached/privileged session"
- "The config I assumed was default was actually custom"
- "The timing was different than I described"

---

## P10 — Hostile Triage

**Goal:** Kill your own finding before Google's triager does.

### The Hostile Triage Mindset
You are NOT the researcher. You are a Google VRP triager with a quota of 15 bugs to review in 60 minutes. Your job is to CLOSE bugs, not reward them. What kills this finding?

### Kill Attempts
1. **"This is documented behavior."** — Check Google's docs. Is the behavior described anywhere?
2. **"This requires an unrealistic configuration."** — Would a real customer do this?
3. **"The permissions required already grant this power."** — Is the PE delta actually zero?
4. **"This is a duplicate of [known issue]."** — Has this class been reported before?
5. **"The impact doesn't match the severity claim."** — Are you overstating?
6. **"This requires user interaction / unlikely conditions."** — How exploitable is it really?
7. **"There's a simpler explanation."** — Is this actually a bug or just how it works?

### P10 Verdict
- **PASS** — Survived all kill attempts. Ready for submission.
- **FIX** — Kill attempt succeeded. Fix the finding or reclassify.
- **KILL** — Bug is dead. Log to anti-patterns. Move on.

---

## The 7-Question Pre-Submission Gate

1. Is this actually exploitable, not just misconfigured?
2. Does this affect real user data, money, or accounts — not just test data?
3. Is this 100% in scope per the program policy?
4. Would a reasonable program pay for this? Or is it on the "never pay" list?
5. Do I have a complete, reproducible PoC with exact HTTP requests?
6. Have I ruled out false positive indicators (read-only, sandboxed, unexploitable)?
7. What is the realistic severity — not what I wish it was, what it actually is?

**If any answer is "no" or "not sure" — do not submit. Keep digging.**
