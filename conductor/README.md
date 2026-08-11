# The Conductor

Autonomous multi-agent driver for BBHUNTER. One domain in → validated findings out.
It closes the loop the `hunt-loop.js` `hunt` phase left open: instead of a human
running a skill and calling `recordFinding()` by hand, the Conductor dispatches a
**wave of up to 3 hunt agents in parallel**, folds their results into loop state,
runs the validation gate, and drafts reports — stopping for you before anything is
submitted.

## Run it

```bash
bbhunter autopilot example.com                 # full run (uses configured harnesses)
bbhunter autopilot example.com --dry-run       # intake + wiring, spawns NO agents
bbhunter autopilot example.com --model mock     # deterministic, no real agents
bbhunter autopilot example.com \
  --scope example.com,api.example.com \        # explicit in-scope hosts (as DATA)
  --parallel 3 \                                # agents per wave (hard cap 3)
  --checkpoint paranoid \                       # paranoid | normal | yolo
  --skip-recon                                  # reuse/none instead of running recon
```

Or call the CLI directly: `node conductor/cli.js <domain> [flags]`.

## Pipeline

```
intake (scope gate → recon → sibling-predict → SURFACE.md)
  → conduct (parallel hunt waves → anti-convergence → validate gate)
  → draft reports (never auto-submitted)
```

## Files

| File | Role |
|------|------|
| `contract.js`  | The agent contract — scope-as-data, deny-verbs-before-allow. Safety choke point. |
| `runner.js`    | Harness-agnostic runner. Task spec in → result.json out. Registry of CLI lanes. |
| `conductor.js` | The wave dispatcher. Drives the loop primitives in parallel. |
| `validator.js` | 7-Question Gate + adversarial pass. Promotes leads → findings only if they survive. |
| `intake.js`    | Front end: scope, recon, prediction, SURFACE.md. |
| `report.js`    | Back end: one draft report per validated finding. Never submits. |
| `cli.js`       | Stitches intake → conduct → report into one command. |

## Model routing (harness-friendly)

Each stage runs on the harness named in `hunt-loop.js` DEFAULT_CONFIG:

| Stage | Model | Default invocation |
|-------|-------|--------------------|
| recon triage | `deepseek` | wrapper script |
| hunt waves | `codex` | `codex exec` (prompt on stdin) |
| validate | `claude` | `claude -p` (prompt on stdin) |
| report | `claude` | `claude -p` |

**To set your exact commands:** copy `harnesses.json.example` → `harnesses.json`
and edit. The runner merges it over the defaults — no code change. If a configured
command is missing (e.g. the DeepSeek wrapper), the runner falls back to `claude`
and says so, rather than dying.

`--model mock` is a deterministic no-op lane for testing the wiring without spawning
anything.

## Safety

- **Scope is data.** Every agent prompt carries the explicit allowlist; discovered
  hosts are report-only.
- **Deny-by-verb before allow.** `refund/settle/create/delete/...` are forbidden
  before any read-shaped path is permitted.
- **Never auto-submits.** Reports are drafts for your review.
- **Parallelism capped at 3** (CLAUDE.md — more causes compaction crashes).
- **Per-agent working root.** Each agent's `leads/`, `findings/`, `.conductor/`
  writes sit under one grantable path, so a sandbox grant covers all of them.

## Known limits (future work)

- Rate limiting (1 req/s) and the circuit breaker (5x 4xx → stop) are **instructed
  to the agent in the prompt**, not yet hard-enforced by the orchestrator.
- No parent-side `audit.jsonl` of every request yet — agents log to their own
  `.conductor/<agent>/agent.log`.
- Focused-Weirdness re-targeting of anomalies is recorded per surface but not yet
  auto-dispatched as a second wave.
