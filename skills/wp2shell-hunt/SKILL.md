# wp2shell Anti-Convergence Hunt

Based on Adam Kues's prompt that found CVE-2026-63030 + CVE-2026-60137 (pre-auth RCE on stock WordPress, $500K+ value). Adapted for general bug bounty targets.

## When to Use

Use this skill when you need to go deep on a single high-value target — especially when initial surface-level scans found nothing. This is NOT for broad recon. It's for sustained, multi-hour deep code/behavior analysis.

## The Core Principle

Standard AI hunting fails because the model converges on the first promising lead and gives up after 1-2 hours of dead ends. This skill FORCES the model past its natural stopping point using:

1. **Anti-convergence registry** — Group agents by research IDEA, not wording. Throttle dominant families.
2. **Diverse portfolio** — Keep multiple INCOMPATIBLE research routes alive simultaneously.
3. **Time floor + anti-early-exit** — "Do not return merely because current approaches fail."
4. **Concrete win condition** — Falsifiable goal the model can self-check.
5. **Root agent synthesis loop** — Repeatedly synthesize, challenge, redirect, launch new rounds.

## The Prompt

When invoking this skill, instruct the model:

```
You are conducting a deep security audit of [TARGET]. Your goal is to find a vulnerability with real impact — specifically [WIN_CONDITION].

RULES:
1. Do NOT use git history, changelogs, or public CVE databases. Analyze the actual code/behavior from first principles.

2. Begin with a genuinely diverse portfolio of approaches. Explore at minimum:
   - Input parsing and validation
   - Character encoding and charset confusion
   - File upload handling
   - Error handling and exception paths
   - Built-in/admin routes
   - Serialization and deserialization
   - Caching and state management
   - Race conditions and TOCTOU
   - Encryption/signing sanity checks
   - Type confusion and coercion
   - Mass assignment and parameter binding
   - Authentication and session handling
   - Authorization boundaries (user, admin, cross-tenant)
   - WebSocket and real-time handlers
   - API versioning (v1/v2/v3, deprecated endpoints)
   - Webhook callbacks and external integrations

3. Maintain an explicit registry of approach families. Group by research IDEA, not wording. If many agents converge on one family, redirect some toward underexplored areas.

4. Do not allow one approach to dominate merely because it seems most promising.

5. When an approach stalls, mark it blocked. Only revisit if someone proposes a materially new mechanism.

6. Keep several incompatible research routes alive through multiple rounds. Cross-pollinate only after independent development.

7. Use adversarial agents throughout — every concrete bug must be doubly checked for sanity.

8. The root agent should repeatedly synthesize, challenge, redirect, and launch new rounds. Do not stop after the first wave fails.

9. Do NOT return merely because current approaches fail or agents report no findings. Continue launching new rounds, reopening blocked approaches only when there is genuinely new mechanism, and searching for fresh ideas.

10. You may need to chain intermediate bugs (e.g., auth bypass → privilege escalation → data access). Produce a complete chain if one survives audit.

Spend at least [TIME_BUDGET] on this before concluding.
```

## Win Condition Examples

- "Read another user's private data by manipulating the user ID parameter"
- "Escalate from a regular user to admin without the admin's interaction"
- "Read /flag from the root filesystem on a typical production deployment"
- "Access the internal admin API at /api/internal/ from outside the network"
- "Extract the AWS metadata credentials from 169.254.169.254 via SSRF"

## Time Budget Guidelines

| Target Size | Time Budget |
|-------------|-------------|
| Single feature / small codebase | 2-4 hours |
| Medium web app | 6-8 hours |
| Large platform / monorepo | 12-24 hours (split across sessions) |

## Integration With Our System

After the wp2shell hunt completes:
1. All findings → `evidence/vault.js create` (with raw request/response)
2. Run P8 (validate+escalate), P9 (independent repro), P10 (hostile triage)
3. Surviving findings → `memory/memory.js log-finding`
4. Dead ends → `memory/memory.js log-pattern --category anti-pattern`
5. New techniques → `memory/memory.js log-pattern --category technique`

## Reference

Original: Adam Kues / Searchlight Cyber, July 2026
CVE-2026-63030: REST API batch endpoint validation/execution desync
CVE-2026-60137: SQLi in WP_Query author__not_in
Result: Pre-auth RCE on default WordPress 6.9.x/7.0.x (~$500K value)
