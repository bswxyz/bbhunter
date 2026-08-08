#!/usr/bin/env bash
# ============================================================================
# RECON-TO-MASTER — Complete 13-Phase Bug Bounty Recon Pipeline
# ============================================================================
# One command. Every phase. Full automation.
#
# Usage:
#   ./recon-to-master.sh <target.com> [--program <name>] [--fast] [--deep]
#
# Modes:
#   --fast   : Phases 1,2,5,12 only (5 min recon)
#   --deep   : All 13 phases + brute force + full port scan (hours)
#   (default): All 13 phases, moderate brute force
#
# Output: targets/<program>/recon/<date>/
# ============================================================================

# NOTE: NOT using set -euo pipefail — recon tools frequently return non-zero
# and we handle failures explicitly with || true throughout
set -uo pipefail

# ── Arg parsing ──────────────────────────────────────────────────────────
TARGET="${1:?Usage: $0 <target.com> [--program <name>] [--fast|--deep]}"
PROGRAM="${TARGET%%.*}"
MODE="standard"
shift 2>/dev/null || true

while [[ $# -gt 0 ]]; do
  case "$1" in
    --program) PROGRAM="$2"; shift 2 ;;
    --fast)    MODE="fast"; shift ;;
    --deep)    MODE="deep"; shift ;;
    *) shift ;;
  esac
done

# ── Setup ────────────────────────────────────────────────────────────────
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
BASE_DIR="$HOME/.bugbounty/targets/$PROGRAM"
RECON_DIR="$BASE_DIR/recon/$TIMESTAMP"
WORDLIST_DIR="${WORDLIST_DIR:-$HOME/wordlists}"
THREADS=50

mkdir -p "$RECON_DIR"/{subdomains,urls,js,ports,scans,takeover,fingerprints,logs}
LOG="$RECON_DIR/logs/pipeline.log"
exec > >(tee -a "$LOG") 2>&1

# ── Color output ─────────────────────────────────────────────────────────
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

banner() {
  echo -e "\n${CYAN}══════════════════════════════════════════════════════════════${NC}"
  echo -e "${CYAN}  $1${NC}"
  echo -e "${CYAN}══════════════════════════════════════════════════════════════${NC}"
}

phase() {
  echo -e "\n${GREEN}[PHASE $1]${NC} ${YELLOW}$2${NC} — $(date +%H:%M:%S)"
}

count() {
  if [[ -f "$1" && -s "$1" ]]; then
    wc -l < "$1" 2>/dev/null || echo "0"
  else
    echo "0"
  fi
}

# ── Tool check ───────────────────────────────────────────────────────────

# Timeout wrapper (macOS compatible - no gtimeout needed)
_run_timeout() {
  local t="$1"; shift
  perl -e "alarm $t; exec @ARGV" "$@" 2>/dev/null
  return $?
}

check_tool() {
  command -v "$1" &>/dev/null && echo "  ✅ $1" || echo "  ❌ $1 (missing — skipping)"
  return 0
}

banner "RECON-TO-MASTER"
echo -e "Target:    ${GREEN}$TARGET${NC}"
echo -e "Program:   ${YELLOW}$PROGRAM${NC}"
echo -e "Mode:      ${YELLOW}$MODE${NC}"
echo -e "Output:    ${CYAN}$RECON_DIR${NC}"
echo ""
echo "Tools check:"
check_tool subfinder
check_tool amass
check_tool assetfinder
check_tool dnsx
check_tool httpx
check_tool katana
check_tool waybackurls
check_tool gau
check_tool nuclei
check_tool ffuf
check_tool naabu
check_tool sqlmap
check_tool dalfox
check_tool anew
check_tool puredns
check_tool gotator
check_tool mapcidr
check_tool gowitness
check_tool trufflehog
check_tool gitleaks
echo ""

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 1: PASSIVE SUBDOMAIN ENUMERATION
# ═══════════════════════════════════════════════════════════════════════════
phase 1 "Passive Subdomain Enumeration (no traffic to target)"

SUBS_FILE="$RECON_DIR/subdomains/all-subs.txt"

# 1a — subfinder (multi-source passive)
if command -v subfinder &>/dev/null; then
  echo "[1a] subfinder..."
  subfinder -d "$TARGET" -all -silent -o "$RECON_DIR/subdomains/subfinder.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/subdomains/subfinder.txt") subdomains"
fi

# 1b — assetfinder
if command -v assetfinder &>/dev/null; then
  echo "[1b] assetfinder..."
  assetfinder --subs-only "$TARGET" > "$RECON_DIR/subdomains/assetfinder.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/subdomains/assetfinder.txt") subdomains"
fi

# 1c — crt.sh (certificate transparency — no API key needed)
echo "[1c] crt.sh..."
curl -sL -m 30 --retry 1 --retry-delay 3 "https://crt.sh/?q=%25.${TARGET}&output=json" 2>/dev/null \
  | jq -r '.[].name_value' 2>/dev/null \
  | sed 's/\*\.//g' \
  | sed 's/^www\.//g' \
  | sort -u > "$RECON_DIR/subdomains/crtsh.txt" || true
echo "      → $(count "$RECON_DIR/subdomains/crtsh.txt") subdomains"

# 1d — amass (passive only)
if command -v amass &>/dev/null; then
  echo "[1d] amass (passive)..."
  amass enum -passive -d "$TARGET" -o "$RECON_DIR/subdomains/amass.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/subdomains/amass.txt") subdomains"
fi

# 1e — GitHub subdomains (if github-subdomains is installed)
if command -v github-subdomains &>/dev/null && [[ -n "${GITHUB_TOKEN:-}" ]]; then
  echo "[1e] github-subdomains..."
  github-subdomains -d "$TARGET" -t "$GITHUB_TOKEN" -o "$RECON_DIR/subdomains/github.txt" 2>/dev/null || true
fi

# Merge all
cat "$RECON_DIR/subdomains/"*.txt 2>/dev/null \
  | grep -E "^[a-zA-Z0-9._-]+\.${TARGET}$" \
  | sort -u > "$SUBS_FILE"

TOTAL_SUBS=$(count "$SUBS_FILE")
echo -e "\n${GREEN}[✓] Phase 1 complete: $TOTAL_SUBS unique subdomains${NC}"

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 2: ACTIVE SUBDOMAIN ENUMERATION & BRUTEFORCE
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 2 "Active Subdomain Bruteforce & Permutation"

# 2a — DNS bruteforce with puredns
if command -v puredns &>/dev/null && [[ -f "$WORDLIST_DIR/dns/subdomains-top1million-20000.txt" ]]; then
  echo "[2a] puredns bruteforce..."
  puredns bruteforce "$WORDLIST_DIR/dns/subdomains-top1million-20000.txt" "$TARGET" \
    -r <(curl -s https://public-dns.info/nameservers.txt | head -200) \
    --write "$RECON_DIR/subdomains/bruteforce.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/subdomains/bruteforce.txt") found via brute"
fi

# 2b — Permutation engine (gotator)
if command -v gotator &>/dev/null; then
  echo "[2b] gotator permutations..."
  cat "$SUBS_FILE" | gotator -silent -perm <(echo -e "dev\nstaging\ntest\nqa\napi\nadmin\nportal\ninternal\nvpn\nmail\nremote\nbeta\nprod\nuat") \
    -mindup -fast 2>/dev/null > "$RECON_DIR/subdomains/permutations.txt" || true
  # Resolve permutations
  if command -v dnsx &>/dev/null && [[ -s "$RECON_DIR/subdomains/permutations.txt" ]]; then
    dnsx -l "$RECON_DIR/subdomains/permutations.txt" -silent -a -resp 2>/dev/null \
      | cut -d' ' -f1 > "$RECON_DIR/subdomains/permutations-resolved.txt" || true
    echo "      → $(count "$RECON_DIR/subdomains/permutations-resolved.txt") resolved permutations"
  fi
fi

# 2c — Merge all subs again
cat "$SUBS_FILE" \
    "$RECON_DIR/subdomains/bruteforce.txt" 2>/dev/null \
    "$RECON_DIR/subdomains/permutations-resolved.txt" 2>/dev/null \
  | grep -E "^[a-zA-Z0-9._-]+\.${TARGET}$" \
  | sort -u > "$RECON_DIR/subdomains/all-subs-enriched.txt"

cp "$RECON_DIR/subdomains/all-subs-enriched.txt" "$SUBS_FILE"
echo -e "\n${GREEN}[✓] Phase 2 complete: $(count "$SUBS_FILE") total subdomains${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 3: INFRASTRUCTURE MAPPING (ASN / CIDR / IPs)
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 3 "Infrastructure Mapping (ASN, CIDR, IP blocks)"

# 3a — asnmap
if command -v asnmap &>/dev/null; then
  echo "[3a] asnmap..."
  asnmap -d "$TARGET" -silent 2>/dev/null > "$RECON_DIR/fingerprints/asn.txt" || true
  echo "      → $(count "$RECON_DIR/fingerprints/asn.txt") ASNs found"
fi

# 3b — Get CIDR blocks
if command -v asnmap &>/dev/null && [[ -s "$RECON_DIR/fingerprints/asn.txt" ]]; then
  echo "[3b] CIDR expansion..."
  while read asn; do
    asnmap -a "$asn" -silent 2>/dev/null >> "$RECON_DIR/fingerprints/cidr.txt" || true
  done < "$RECON_DIR/fingerprints/asn.txt"
  echo "      → $(count "$RECON_DIR/fingerprints/cidr.txt") CIDR blocks"
fi

# 3c — Reverse DNS on IP ranges
if command -v dnsx &>/dev/null && [[ -s "$RECON_DIR/fingerprints/cidr.txt" ]]; then
  echo "[3c] Reverse DNS..."
  if command -v mapcidr &>/dev/null; then
    mapcidr -l "$RECON_DIR/fingerprints/cidr.txt" 2>/dev/null \
      | dnsx -silent -ptr -resp 2>/dev/null > "$RECON_DIR/fingerprints/rdns.txt" || true
  fi
  echo "      → $(count "$RECON_DIR/fingerprints/rdns.txt") reverse DNS records"
fi

echo -e "\n${GREEN}[✓] Phase 3 complete${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 4: WAF DETECTION & ORIGIN IP DISCOVERY
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 4 "WAF Detection & Origin IP Discovery"

# 4a — WAF detection on main domain
if command -v wafw00f &>/dev/null; then
  echo "[4a] WAF detection..."
  wafw00f "https://$TARGET" -o "$RECON_DIR/fingerprints/waf.txt" 2>/dev/null || true
fi

# 4b — Favicon hash (find origin IP via Shodan)
echo "[4b] Favicon hash..."
FAVICON_URL=$(curl -sL "https://$TARGET" | grep -oE '<link[^>]*rel="[^"]*icon[^"]*"[^>]*href="([^"]+)"' | grep -oE 'href="[^"]+"' | head -1 | sed 's/href="//;s/"//')
if [[ -n "$FAVICON_URL" ]]; then
  [[ "$FAVICON_URL" == /* ]] && FAVICON_URL="https://$TARGET$FAVICON_URL"
  curl -sL "$FAVICON_URL" -o /tmp/favicon.ico 2>/dev/null || true
  if [[ -f /tmp/favicon.ico ]]; then
    FAVICON_HASH=$(python3 -c "import hashlib; print(hashlib.md5(open('/tmp/favicon.ico','rb').read()).hexdigest())" 2>/dev/null || true)
    echo "      Favicon hash: $FAVICON_HASH"
    echo "      Shodan search: https://www.shodan.io/search?query=http.favicon.hash%3A$FAVICON_HASH"
    echo "$FAVICON_HASH" > "$RECON_DIR/fingerprints/favicon-hash.txt"
  fi
fi

# 4c — Historical DNS (SecurityTrails, if API key)
echo "[4c] Origin IP hints saved to $RECON_DIR/fingerprints/origin-ip-notes.txt"
cat > "$RECON_DIR/fingerprints/origin-ip-notes.txt" << 'ORIGIN_NOTES'
=== Manual Origin IP Discovery ===
1. SecurityTrails historical DNS: https://securitytrails.com/domain/TARGET
2. Censys: https://search.censys.io/search?resource=hosts&sort=RELEVANCE&per_page=25&q=TARGET
3. Shodan: ssl.cert.subject.cn:"TARGET"
4. ViewDNS: https://viewdns.info/iphistory/?domain=TARGET
5. Netlas: https://app.netlas.io/responses/?q=domain:TARGET
ORIGIN_NOTES

echo -e "\n${GREEN}[✓] Phase 4 complete${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 5: DNS RESOLUTION & LIVE HOST DETECTION
# ═══════════════════════════════════════════════════════════════════════════
phase 5 "DNS Resolution & Live Host Detection"

LIVE_FILE="$RECON_DIR/live-hosts.txt"

# 5a — DNS resolution
echo "[5a] DNS resolution..."
if command -v dnsx &>/dev/null; then
  dnsx -l "$SUBS_FILE" -silent -a -resp -o "$RECON_DIR/subdomains/resolved.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/subdomains/resolved.txt") resolved"
else
  # dnsx fallback: use dig
  while read sub; do
    ips=$(dig +short +tries=1 +time=3 "$sub" 2>/dev/null | grep -E '^[0-9.]+' | paste -sd, -)
    [[ -n "$ips" ]] && echo "$sub [$ips]" >> "$RECON_DIR/subdomains/resolved.txt"
  done < "$SUBS_FILE"
fi

# 5b — HTTP/HTTPS probing with tech detection
echo "[5b] HTTP probing (httpx — ports 80,443,8080,8443,3000,8000,8888)..."
if command -v httpx &>/dev/null; then
  httpx -l "$SUBS_FILE" \
    -silent \
    -ports 80,443,8080,8443,3000,8000,8888,9090 \
    -status-code -title -tech-detect -content-length -cdn \
    -web-server -location \
    -threads $THREADS \
    -o "$LIVE_FILE" 2>/dev/null || true
else
  # httpx fallback
  while read sub; do
    resp=$(curl -sL -m 5 -o /tmp/bb_body -w "%{http_code}|%{url_effective}" "https://$sub" 2>/dev/null)
    code=$(echo "$resp" | cut -d'|' -f1)
    if [[ "$code" != "000" ]]; then
      title=$(grep -oE '<title[^>]*>[^<]*</title>' /tmp/bb_body 2>/dev/null | head -1 | sed 's/<[^>]*>//g' || echo "")
      echo "$sub [$code] [$title]" >> "$LIVE_FILE"
    fi
  done < "$RECON_DIR/subdomains/resolved.txt"
fi
echo "      → $(count "$LIVE_FILE") live hosts"

# 5c — Screenshots (if gowitness installed)
if command -v gowitness &>/dev/null && [[ -s "$LIVE_FILE" ]]; then
  echo "[5c] Screenshots..."
  awk '{print $1}' "$LIVE_FILE" | gowitness file -f - -P "$RECON_DIR/screenshots/" --no-http 2>/dev/null || true
  echo "      → screenshots saved"
fi

# 5d — Technology categorization
echo "[5d] Tech stack summary..."
awk '{for(i=1;i<=NF;i++) if($i~/^\[/) print $i}' "$LIVE_FILE" 2>/dev/null \
  | tr -d '[]' | sort | uniq -c | sort -rn > "$RECON_DIR/fingerprints/tech-stacks.txt"
echo "      → tech stacks: $(count "$RECON_DIR/fingerprints/tech-stacks.txt") unique"

echo -e "\n${GREEN}[✓] Phase 5 complete: $(count "$LIVE_FILE") live hosts${NC}"

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 6: VIRTUAL HOST ENUMERATION
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 6 "Virtual Host Enumeration"

# Get IPs from resolved hosts
cut -d' ' -f1 "$RECON_DIR/subdomains/resolved.txt" 2>/dev/null | head -20 > "$RECON_DIR/subdomains/top-ips.txt"

if command -v ffuf &>/dev/null && [[ -s "$RECON_DIR/subdomains/top-ips.txt" ]]; then
  echo "[6a] VHost fuzzing..."
  while read ip; do
    ffuf -u "http://$ip" \
      -w "$SUBS_FILE" \
      -H "Host: FUZZ.${TARGET}" \
      -mc 200,301,302,401,403 \
      -t 20 -silent \
      -o "$RECON_DIR/subdomains/vhost-${ip//./-}.json" 2>/dev/null || true
  done < <(head -5 "$RECON_DIR/subdomains/top-ips.txt")
  echo "      → vhost scan complete"
fi

echo -e "\n${GREEN}[✓] Phase 6 complete${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 7: URL & ENDPOINT DISCOVERY
# ═══════════════════════════════════════════════════════════════════════════
phase 7 "URL & Endpoint Discovery"

URLS_FILE="$RECON_DIR/urls/all-urls.txt"

# 7a — waybackurls (historical, timeout 120s)
echo "[7a] waybackurls (timeout 120s)..."
if command -v waybackurls &>/dev/null; then
  _run_timeout 120 sh -c "echo '$TARGET' | waybackurls" 2>/dev/null | anew "$URLS_FILE" || true
  echo "      → $(count "$URLS_FILE") URLs so far"
fi

# 7b — gau (Google, AlienVault, Wayback; timeout 120s)
echo "[7b] gau (timeout 120s)..."
if command -v gau &>/dev/null; then
  _run_timeout 120 sh -c "echo '$TARGET' | gau --subs" 2>/dev/null | anew "$URLS_FILE" || true
  echo "      → $(count "$URLS_FILE") URLs so far"
fi

# 7c — katana (active JS-aware crawling; timeout 180s)
echo "[7c] katana crawling (timeout 180s)..."
if command -v katana &>/dev/null; then
  # Get alive URLs with 200/30x
  grep -E '\[200\]|\[301\]|\[302\]' "$LIVE_FILE" 2>/dev/null | awk '{print $1}' | head -20 \
    | _run_timeout 180 katana -silent -d 3 -jc -kf all -em js,png,jpg,css,gif,svg,ico,woff,woff2 \
      -o "$RECON_DIR/urls/katana.txt" 2>/dev/null || true
  cat "$RECON_DIR/urls/katana.txt" 2>/dev/null | anew "$URLS_FILE" || true
  echo "      → $(count "$URLS_FILE") URLs so far"
fi

# 7d — gospider (timeout 120s per host)
if command -v gospider &>/dev/null; then
  echo "[7d] gospider (timeout 120s/host)..."
  while read host; do
    _run_timeout 120 gospider -s "https://$host" -o "$RECON_DIR/urls/gospider" -t 10 --quiet 2>/dev/null || true
  done < <(grep -E '\[200\]' "$LIVE_FILE" 2>/dev/null | awk '{print $1}' | head -5)
  find "$RECON_DIR/urls/gospider" -name "*.txt" -exec cat {} \; 2>/dev/null | anew "$URLS_FILE" || true
  echo "      → $(count "$URLS_FILE") URLs so far"
fi

# 7e — hakrawler (timeout 120s per host)
if command -v hakrawler &>/dev/null; then
  echo "[7e] hakrawler (timeout 120s/host)..."
  while read host; do
    _run_timeout 120 sh -c "echo 'https://$host' | hakrawler -d 2 -u -quiet" 2>/dev/null >> "$RECON_DIR/urls/hakrawler.txt" || true
  done < <(grep -E '\[200\]' "$LIVE_FILE" 2>/dev/null | awk '{print $1}' | head -5)
  cat "$RECON_DIR/urls/hakrawler.txt" 2>/dev/null | anew "$URLS_FILE" || true
fi

TOTAL_URLS=$(count "$URLS_FILE")
echo -e "\n${GREEN}[✓] Phase 7 complete: $TOTAL_URLS unique URLs${NC}"

# ── URL Classification ──────────────────────────────────────────────────
echo "[7f] Classifying URLs..."
# API endpoints
grep -E '/api/|/v[0-9]+/|/graphql|/rest/|/gql' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/api-endpoints.txt"
# Parameterized URLs (injection candidates)
grep -E '\?.*=' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/parameterized.txt"
# JS files
grep -E '\.js(\?|$)' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/js-files.txt"
# Admin / internal paths
grep -E '/admin|/internal|/debug|/test|/staging|/dev|/management|/console|/dashboard' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/admin-internal.txt"
# Auth endpoints
grep -E '/oauth|/login|/auth|/sso|/saml|/oidc|/callback|/token' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/auth-paths.txt"
# Upload endpoints
grep -E 'upload|file|attachment|document|image|avatar|photo|media' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/upload-endpoints.txt"
# Sensitive extensions
grep -E '\.(env|bak|old|backup|sql|zip|tar|gz|log|config|conf|yml|yaml|json|xml|ini)$' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/sensitive-extensions.txt"
# IDOR candidates (numeric IDs in path)
grep -E '/[0-9]{3,}(/|\.|\?|$)' "$URLS_FILE" 2>/dev/null | sort -u > "$RECON_DIR/urls/idor-candidates.txt"

echo "      api:       $(count "$RECON_DIR/urls/api-endpoints.txt") URLs"
echo "      params:    $(count "$RECON_DIR/urls/parameterized.txt") URLs"
echo "      js:        $(count "$RECON_DIR/urls/js-files.txt") URLs"
echo "      admin/int: $(count "$RECON_DIR/urls/admin-internal.txt") URLs"
echo "      auth:      $(count "$RECON_DIR/urls/auth-paths.txt") URLs"
echo "      upload:    $(count "$RECON_DIR/urls/upload-endpoints.txt") URLs"
echo "      sensitive: $(count "$RECON_DIR/urls/sensitive-extensions.txt") URLs"
echo "      idor:      $(count "$RECON_DIR/urls/idor-candidates.txt") URLs"

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 8: JAVASCRIPT ANALYSIS & SECRET EXTRACTION
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 8 "JavaScript Analysis & Secret Extraction"

# 8a — Download JS files
echo "[8a] Downloading JS files..."
JS_DIR="$RECON_DIR/js/files"
mkdir -p "$JS_DIR"
head -100 "$RECON_DIR/urls/js-files.txt" 2>/dev/null | while read url; do
  fname=$(basename "$(echo "$url" | cut -d'?' -f1)")
  curl -sL -m 10 "$url" -o "$JS_DIR/$fname" 2>/dev/null || true
done
echo "      → $(find "$JS_DIR" -type f 2>/dev/null | wc -l) JS files downloaded"

# 8b — Manual regex for secrets
echo "[8b] Secret pattern scanning..."
SECRETS_FILE="$RECON_DIR/js/secrets.txt"
{
  echo "=== API Keys ==="
  grep -rohE '(api[_-]?key|apiKey|API_KEY)["'\''\s:=]+[A-Za-z0-9_\-]{20,}' "$JS_DIR" 2>/dev/null | head -20 || true

  echo "=== Access Tokens ==="
  grep -rohE '(access[_-]?token|accessToken|ACCESS_TOKEN)["'\''\s:=]+[A-Za-z0-9_\-\.]{20,}' "$JS_DIR" 2>/dev/null | head -20 || true

  echo "=== AWS Keys ==="
  grep -rohE 'AKIA[0-9A-Z]{16}' "$JS_DIR" 2>/dev/null | head -20 || true

  echo "=== Private Keys ==="
  grep -rohE '\-\-\-\-\-BEGIN (RSA )?PRIVATE KEY\-\-\-\-\-' "$JS_DIR" 2>/dev/null | head -10 || true

  echo "=== Internal Endpoints (in JS) ==="
  grep -rohE '["'\''](https?:)?//[a-zA-Z0-9._-]+\.(com|net|org|io|dev|app|local|internal)/[a-zA-Z0-9/_-]+["'\'']' "$JS_DIR" 2>/dev/null \
    | sort -u | head -50 || true

  echo "=== WebSocket Endpoints ==="
  grep -rohE '["'\'']wss?://[a-zA-Z0-9._-]+(:[0-9]+)?/[a-zA-Z0-9/_-]+["'\'']' "$JS_DIR" 2>/dev/null \
    | sort -u | head -20 || true

  echo "=== GraphQL Queries ==="
  grep -rohE '(query|mutation)\s+\w+\s*[\({]' "$JS_DIR" 2>/dev/null | sort -u | head -30 || true
} > "$SECRETS_FILE"
echo "      → $(count "$SECRETS_FILE") lines in secrets report"

# 8c — trufflehog (if installed)
if command -v trufflehog &>/dev/null; then
  echo "[8c] trufflehog..."
  trufflehog filesystem "$JS_DIR" --only-verified --json 2>/dev/null \
    > "$RECON_DIR/js/trufflehog.json" || true
  echo "      → trufflehog scan complete"
fi
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 9: DIRECTORY & SENSITIVE FILE DISCOVERY
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 9 "Directory & Sensitive File Discovery"

# Common wordlist for directory fuzzing
DIR_WORDLIST="${WORDLIST_DIR}/web/common.txt"
[[ ! -f "$DIR_WORDLIST" ]] && DIR_WORDLIST="${WORDLIST_DIR}/directory-list-2.3-medium.txt"
[[ ! -f "$DIR_WORDLIST" ]] && DIR_WORDLIST="${WORDLIST_DIR}/raft-large-directories.txt"

if command -v ffuf &>/dev/null && [[ -f "$DIR_WORDLIST" ]]; then
  echo "[9a] Directory fuzzing..."
  # Target top 5 live hosts
  grep -E '\[200\]' "$LIVE_FILE" 2>/dev/null | awk '{print $1}' | head -5 | while read host; do
    echo "      → fuzzing $host..."

    # Standard dir fuzzing
    ffuf -u "https://$host/FUZZ" \
      -w "$DIR_WORDLIST" \
      -mc 200,201,204,301,302,307,401,403 \
      -t 30 -ac -silent \
      -o "$RECON_DIR/scans/dirs-${host//\//-}.json" 2>/dev/null || true

    # API discovery wordlist
    if [[ -f "$WORDLIST_DIR/web/api-endpoints.txt" ]]; then
      ffuf -u "https://$host/FUZZ" \
        -w "$WORDLIST_DIR/web/api-endpoints.txt" \
        -mc 200,201,301,302 \
        -t 20 -silent \
        -o "$RECON_DIR/scans/api-${host//\//-}.json" 2>/dev/null || true
    fi
  done
  echo "      → directory fuzzing complete"
fi

# 9b — Sensitive file probe on all live hosts
echo "[9b] Sensitive file probe..."
SENSITIVE_PATHS=(
  "/.env" "/.git/config" "/.git/HEAD" "/.svn/entries" "/.DS_Store"
  "/robots.txt" "/sitemap.xml" "/crossdomain.xml" "/phpinfo.php"
  "/wp-config.php" "/wp-config.bak" "/.htaccess" "/.htpasswd"
  "/server-status" "/server-info" "/actuator" "/actuator/health"
  "/actuator/env" "/actuator/mappings" "/actuator/beans"
  "/console" "/_ah/admin" "/phpmyadmin" "/.well-known/security.txt"
  "/debug/vars" "/metrics" "/status" "/health" "/info"
)

# Probe each path on each host
awk '{print $1}' "$LIVE_FILE" 2>/dev/null | head -20 | while read host; do
  for path in "${SENSITIVE_PATHS[@]}"; do
    code=$(curl -sL -m 5 -o /dev/null -w "%{http_code}" "https://$host$path" 2>/dev/null)
    if [[ "$code" != "404" && "$code" != "000" ]]; then
      echo "  $host$path → $code" >> "$RECON_DIR/scans/sensitive-files.txt"
    fi
  done
done
echo "      → $(count "$RECON_DIR/scans/sensitive-files.txt" 2>/dev/null) sensitive file hits"

echo -e "\n${GREEN}[✓] Phase 9 complete${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 10: GITHUB & SOURCE CODE INTELLIGENCE
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 10 "GitHub & Source Code Intelligence"

# 10a — GitHub code search via API
if [[ -n "${GITHUB_TOKEN:-}" ]]; then
  echo "[10a] GitHub code search..."
  for query in "password" "api_key" "secret" "token" "BEGIN RSA" "$TARGET"; do
    gh search code "$query $TARGET" --json path,repository --limit 20 2>/dev/null \
      | jq -r '.[] | "\(.repository.nameWithOwner)/\(.path)"' 2>/dev/null \
      >> "$RECON_DIR/scans/github-hits.txt" || true
  done
  echo "      → $(count "$RECON_DIR/scans/github-hits.txt" 2>/dev/null) GitHub hits"
fi

# 10b — GitLeaks on discovered repos
if command -v gitleaks &>/dev/null; then
  echo "[10b] gitleaks..."
  gitleaks detect --source . --report-path "$RECON_DIR/scans/gitleaks.json" --no-git 2>/dev/null || true
fi

# 10c — GitHub dorks
echo "[10c] GitHub dorks (saved for manual review)..."
cat > "$RECON_DIR/scans/github-dorks.txt" << GHDORKS
=== Run these on github.com ===
org:$PROGRAM password
org:$PROGRAM api_key
org:$PROGRAM "Authorization: Bearer"
org:$PROGRAM .env
org:$PROGRAM "BEGIN RSA PRIVATE KEY"
"$TARGET" password
"$TARGET" api_key
"$TARGET" secret
"$TARGET" "s3.amazonaws.com"
"$TARGET" "connectionString"
"$TARGET" "jdbc:"
"$TARGET" filename:.npmrc _auth
"$TARGET" filename:.env
"api.$TARGET" filename:config
"$TARGET" "TODO" filename:".env"
GHDORKS

echo -e "\n${GREEN}[✓] Phase 10 complete${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 11: PORT SCANNING & SERVICE FINGERPRINTING
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 11 "Port Scanning & Service Fingerprinting"

# 11a — Fast top-ports scan
if command -v naabu &>/dev/null; then
  echo "[11a] naabu — top 1000 ports..."
  # Get IPs from resolved hosts
  cut -d'[' -f2 "$RECON_DIR/subdomains/resolved.txt" 2>/dev/null \
    | tr -d ']' | tr ',' '\n' | sort -u | head -50 \
    | naabu -silent -top-ports 1000 -rate 2000 \
      -exclude-ports 80,443,8080,8443 \
      -o "$RECON_DIR/ports/open-ports.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/ports/open-ports.txt") open non-web ports"
fi

# 11b — Service fingerprint on interesting ports
if [[ -s "$RECON_DIR/ports/open-ports.txt" ]]; then
  echo "[11b] Service fingerprinting..."
  cut -d':' -f1 "$RECON_DIR/ports/open-ports.txt" 2>/dev/null | sort -u | while read ip; do
    nmap -sV -sC --version-intensity 5 -p "$(grep "$ip:" "$RECON_DIR/ports/open-ports.txt" | cut -d':' -f2 | paste -sd,)" "$ip" \
      -oN "$RECON_DIR/ports/nmap-${ip//./-}.txt" 2>/dev/null || true
  done
  echo "      → service fingerprint complete"
fi

echo -e "\n${GREEN}[✓] Phase 11 complete${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 12: AUTOMATED VULNERABILITY SCANNING (NUCLEI)
# ═══════════════════════════════════════════════════════════════════════════
phase 12 "Automated Vulnerability Scanning (Nuclei)"

if command -v nuclei &>/dev/null; then
  echo "[12a] Nuclei — critical only..."
  nuclei -l "$LIVE_FILE" \
    -severity critical \
    -silent -stats \
    -o "$RECON_DIR/scans/nuclei-critical.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/scans/nuclei-critical.txt") critical findings"

  echo "[12b] Nuclei — high severity..."
  nuclei -l "$LIVE_FILE" \
    -severity high \
    -silent -stats \
    -o "$RECON_DIR/scans/nuclei-high.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/scans/nuclei-high.txt") high findings"

  echo "[12c] Nuclei — medium (exposures, misconfigs)..."
  nuclei -l "$LIVE_FILE" \
    -severity medium \
    -tags exposure,misconfig,takeover,default-login \
    -silent -stats \
    -o "$RECON_DIR/scans/nuclei-medium.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/scans/nuclei-medium.txt") medium findings"

  # CVE scan
  echo "[12d] Nuclei — CVE scan..."
  nuclei -l "$LIVE_FILE" \
    -tags cve \
    -severity critical,high \
    -silent -stats \
    -o "$RECON_DIR/scans/nuclei-cve.txt" 2>/dev/null || true
  echo "      → $(count "$RECON_DIR/scans/nuclei-cve.txt") CVE matches"
else
  echo "  ❌ nuclei not installed — skipping vulnerability scan"
fi

echo -e "\n${GREEN}[✓] Phase 12 complete${NC}"

# ═══════════════════════════════════════════════════════════════════════════
# PHASE 13: SUBDOMAIN TAKEOVER DETECTION
# ═══════════════════════════════════════════════════════════════════════════
if [[ "$MODE" != "fast" ]]; then
phase 13 "Subdomain Takeover Detection"

# 13a — CNAME extraction
echo "[13a] CNAME resolution..."
if command -v dnsx &>/dev/null; then
  dnsx -l "$SUBS_FILE" -silent -cname -resp 2>/dev/null > "$RECON_DIR/takeover/cname-records.txt" || true
  echo "      → $(count "$RECON_DIR/takeover/cname-records.txt") CNAME records"
fi

# 13b — subzy takeover check
if command -v subzy &>/dev/null; then
  echo "[13b] subzy..."
  subzy run --targets "$SUBS_FILE" --hide-fails 2>/dev/null \
    > "$RECON_DIR/takeover/subzy-results.txt" || true
  echo "      → $(count "$RECON_DIR/takeover/subzy-results.txt" 2>/dev/null) takeover candidates"
fi

# 13c — S3 bucket check
echo "[13c] S3 bucket check..."
if command -v s3scanner &>/dev/null; then
  grep -E '\.s3\.|\.s3-|s3\.amazonaws\.com' "$RECON_DIR/takeover/cname-records.txt" 2>/dev/null \
    | s3scanner -o "$RECON_DIR/takeover/s3-buckets.txt" 2>/dev/null || true
fi

echo -e "\n${GREEN}[✓] Phase 13 complete${NC}"
fi

# ═══════════════════════════════════════════════════════════════════════════
# SUMMARY & NEXT STEPS
# ═══════════════════════════════════════════════════════════════════════════
banner "RECON COMPLETE — SUMMARY"

cat << SUMMARY

  Target:             $TARGET
  Program:            $PROGRAM
  Mode:               $MODE
  Output directory:   $RECON_DIR

  ─── Discovery ───
  Subdomains found:   $(count "$SUBS_FILE")
  Live hosts:         $(count "$LIVE_FILE")
  URLs collected:     $(count "$URLS_FILE")
  JS files:           $(count "$RECON_DIR/urls/js-files.txt")
  API endpoints:      $(count "$RECON_DIR/urls/api-endpoints.txt")
  Parameterized URLs: $(count "$RECON_DIR/urls/parameterized.txt")

  ─── Vulnerability Surface ───
  Nuclei critical:    $(count "$RECON_DIR/scans/nuclei-critical.txt")
  Nuclei high:        $(count "$RECON_DIR/scans/nuclei-high.txt")
  Nuclei medium:      $(count "$RECON_DIR/scans/nuclei-medium.txt")
  Nuclei CVE:         $(count "$RECON_DIR/scans/nuclei-cve.txt")
  Sensitive files:    $(count "$RECON_DIR/scans/sensitive-files.txt")
  Secrets found:      $(count "$RECON_DIR/js/secrets.txt")

  ─── Report ───
  Tech stacks:        $RECON_DIR/fingerprints/tech-stacks.txt
  Live hosts:         $LIVE_FILE
  All URLs:           $URLS_FILE
  Secrets:            $RECON_DIR/js/secrets.txt

  ─── Next Commands ───
  # Load into memory for this target
  node ~/.bugbounty/memory/memory.js inject $PROGRAM

  # Start hunting on top-priority assets
  node ~/.bugbounty/loop/hunt-loop.js start $PROGRAM

  # Review screenshots
  open $RECON_DIR/screenshots/

  # Deep-dive on JS secrets
  less $RECON_DIR/js/secrets.txt

  # Check nuclei findings
  less $RECON_DIR/scans/nuclei-critical.txt

SUMMARY

# Write recon state for hunt loop
cat > "$RECON_DIR/state.json" << STATE
{
  "target": "$TARGET",
  "program": "$PROGRAM",
  "mode": "$MODE",
  "timestamp": "$TIMESTAMP",
  "subdomains": $(count "$SUBS_FILE"),
  "live_hosts": $(count "$LIVE_FILE"),
  "urls": $(count "$URLS_FILE"),
  "nuclei_critical": $(count "$RECON_DIR/scans/nuclei-critical.txt"),
  "nuclei_high": $(count "$RECON_DIR/scans/nuclei-high.txt"),
  "secrets": $(count "$RECON_DIR/js/secrets.txt"),
  "complete": true
}
STATE

echo -e "\n${GREEN}══════════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ✅ RECON-TO-MASTER PIPELINE COMPLETE${NC}"
echo -e "${GREEN}  All outputs → $RECON_DIR${NC}"
echo -e "${GREEN}══════════════════════════════════════════════════════════════${NC}"
