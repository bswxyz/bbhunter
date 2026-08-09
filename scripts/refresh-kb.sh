#!/usr/bin/env bash
# refresh-kb.sh — re-pull + re-distill + re-refine the H1 critical-report corpus.
# Skips when the corpus is fresh (<30 days old); --force re-pulls regardless.
# Every run is appended to targets/_shared/knowledge/critical-reports/refresh.log
set -euo pipefail

BB="$HOME/.bugbounty"
KB="$BB/targets/_shared/knowledge/critical-reports"
RAW="$KB/raw-corpus.jsonl"
LOG="$KB/refresh.log"

need_refresh() {
  [ "${1:-}" = "--force" ] && return 0
  [ ! -f "$RAW" ] && return 0
  find "$RAW" -mtime +30 | grep -q . && return 0
  return 1
}

if ! need_refresh "${1:-}"; then
  LAST="$(stat -f '%Sm' -t '%Y-%m-%d' "$RAW" 2>/dev/null || echo 'unknown')"
  echo "$(date -u +%FT%TZ) — corpus fresh (last pull $LAST), skipping" >> "$LOG"
  echo "Corpus is fresh (last pull $LAST) — nothing to do. Use --force to re-pull."
  exit 0
fi

echo "$(date -u +%FT%TZ) — pull (critical, all time)..." >> "$LOG"
node "$BB/scripts/corpus-pull2.cjs" "$RAW" 25 40 >> "$LOG" 2>&1
echo "$(date -u +%FT%TZ) — distill..." >> "$LOG"
node "$BB/scripts/distill-kb.cjs" "$RAW" "$KB" >> "$LOG" 2>&1
echo "$(date -u +%FT%TZ) — refine..." >> "$LOG"
node "$BB/scripts/refine-kb.cjs" "$KB" >> "$LOG" 2>&1
echo "$(date -u +%FT%TZ) — DONE ($(wc -l < "$RAW") raw reports)" >> "$LOG"

echo "KB refreshed: $(wc -l < "$RAW") raw reports. Log: $LOG"
