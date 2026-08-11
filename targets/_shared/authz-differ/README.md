# authz-differ

A spec-driven, replay-validated **differential authorization tester** — the portable,
credential-free core of the "Pwning Google" AI-fuzzing method, minus the Google-specific
plumbing that no longer works and can't be run without harvested secrets.

## What it is (and is not)
- **Is:** the reusable harness ideas that actually made that workflow productive:
  spec-driven probing, op_id replay validation, differential (multi-identity) diffing,
  forced-completion coverage, and a noise-killing finding filter.
- **Is not:** a scanner you point at Google/Facebook to print money. It ships with **no
  target and no credentials**. It does nothing until *you* supply a spec + a config with
  auth from **test accounts you own** on a program you're **authorized** to test.

## Files
| file | role |
|------|------|
| `discovery.py` | parse Google discovery docs (or OpenAPI) → `Method` list |
| `store.py`     | op_id persistence + the all-important **replay** primitive |
| `probe.py`     | send one request as one identity; auth from config, never hardcoded |
| `differ.py`    | diff responses across identities → authz findings; kills enum noise |
| `runner.py`    | group orchestration + forced-completion coverage |
| `demo.py`      | offline mock target proving the full loop (no live traffic) |
| `config.example.json` | identity/auth template you fill for your own accounts |

## Verify it works (no network, no target)
```
python3 demo.py
```
Expected: it flags a deliberately-broken `getProfile` endpoint (HIGH cross-user, CRITICAL
unauth), leaves the properly-guarded `getSettings` clean, reports full probe coverage, and
replays the evidence op. That's the whole methodology in miniature.

## Using it against a REAL target (only one you're authorized for)
1. Archive the target's API spec to `./specs/target_discovery.json` (a discovery doc you
   have, an OpenAPI file, or one you build from the app you're authorized to analyze).
2. Copy `config.example.json` → `config.json` and fill `attacker_a` / `attacker_b` with
   session/token from **two different test accounts you own**. Leave `unauth` empty.
3. Keep `"dry_run": true` for a first pass to inspect the requests it *would* send.
4. Wire a small entrypoint that loads the spec + config, groups methods, and calls
   `GroupRunner.run_group(...)` then `.findings()`. (`demo.py` is the reference.)
5. Every finding carries `lower_op`/`higher_op` ids → `Prober.replay(op_id)` to confirm
   it still fires before you write a report. **No replay, no report.**

## Rules baked into the design
- No default target, no default creds, `dry_run` gate.
- `attacker_a` vs `attacker_b` must be **your own** accounts — this tool tests whether B
  can see A's data. Never load a real third party's session.
- The differ only fires when a lower-privilege identity gets **actual sensitive data**,
  not merely a different status code — existence enumeration is not a bug.

## Honest expectations
Saturated targets (Google, Meta) have been differential-IDOR-hunted for over a decade;
expected yield there is low. This harness earns its keep on **large, under-tested,
authorized** surfaces where a tireless spec-driven diff covers more than a human can.
