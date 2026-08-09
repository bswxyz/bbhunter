# HackerOne Critical Report Pattern KB

**Purpose:** 992 unique critical disclosed reports distilled into hunting intelligence.
Every session-start injection prints a digest; `kb-lookup.cjs` greps the full KB.

## Files

| File | Contents |
|---|---|
| `raw-corpus.jsonl` | Raw pull: 992 criticals (severity_rating:critical, all time) |
| `patterns.json` | Machine-readable: class counts, top programs, title ngrams |
| `PATTERNS.md` | Distiller output: class distribution + recurring title patterns |
| `KB.md` | Refined: per-class instructive examples, CWE root-cause buckets, cluster programs, fresh disclosures |
| `README.md` | This file |

## How to refresh the corpus (deterministic, no auth)

```bash
# 1. Re-pull (the endpoint is anonymous — no token needed)
node ~/.bugbounty/scripts/corpus-pull2.cjs ~/.bugbounty/targets/_shared/knowledge/critical-reports/raw-corpus.jsonl 25 40

# 2. Re-distill
node ~/.bugbounty/scripts/distill-kb.cjs <raw.jsonl> <kb-dir>

# 3. Re-refine
node ~/.bugbounty/scripts/refine-kb.cjs <kb-dir>
```

## The anonymous hacktivity GraphQL (KEY GADGET — verified 2026-08-09)

HackerOne's own web app (signed-out) reads hacktivity via:

- **Endpoint:** `POST https://hackerone.com/graphql` — NO auth required
- **Index:** `CompleteHacktivityReportIndex` (enum `IndexEnum`)
- **Query shape:** `search(index: CompleteHacktivityReportIndex, query_string: $q, from: $from, size: $size, sort: {field: "disclosed_at", direction: DESC})`
- **Facets (ES query_string syntax):** `severity_rating:critical`, `disclosed_at:>=2026-01-01`, `team:("mozilla")`, `total_awarded_amount:>=1000`
- **Node type:** `HacktivityDocument` — fields: `id` (base64 gid → decode → report number), `severity_rating`, `total_awarded_amount`, `disclosed_at`, `team {handle name}`, `reporter {username}`, `report {title}`, `cve_ids`, `cwe`
- **Other indexes:** `DuplicateDetectorReportsIndex`, `OpportunitiesIndex`, `NotificationsIndex`, `StoredQueriesIndex`
- **Rate:** ~400ms between pages was fine for 40 pages

## Dead end (DON'T retry)

H1 API tokens (`api.hackerone.com/v1/graphql`, `/v1/hackers/me`) 401 for this account
across every auth format (username:token, identifier:value, Bearer, X-Api-Token).
H1 docs say API tokens require a paid/community plan; the starter/free account's
generated token doesn't authenticate. The anonymous endpoint above is strictly better
for corpus work anyway.

## Wiring into the hunting process (2026-08-09)

The KB now flows through every hunt, not just session start:

| Layer | What changed | Where |
|---|---|---|
| Session inject | Step 6 prints the KB digest (classes, top programs, lookup cmd) | `memory/memory.js` |
| Skills | All 52 `hunt-*` skills carry a "2026 Disclosed Pattern Additions" section (fresh disclosures + top-paid examples per class; corpus-signal line where the class has 0 criticals) | `~/.claude/skills/hunt-*/SKILL.md` |
| Hunt loop | `kbClassHint()` matches the selected surface to the KB class that pays (prints on `surface-select` and `status`) | `loop/hunt-loop.js` |
| Refresh | `scripts/refresh-kb.sh` — stale-checked pull→distill→refine; monthly cron at 04:37 on the 1st | `scripts/refresh-kb.sh`, crontab |

**Regenerate skill sections:** `node ~/.bugbounty/scripts/enrich-skills.cjs` (idempotent — skips
skills already carrying the marker). **Refresh the corpus:** `~/.bugbounty/scripts/refresh-kb.sh`
(or `--force`). All cron runs append to `refresh.log`.
