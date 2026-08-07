#!/usr/bin/env bash
# ============================================================================
# BBHUNTER — One-Command Installer
# ============================================================================
# Usage:
#   curl -sL https://raw.githubusercontent.com/bswxyz/bbhunter/main/install.sh | bash
# ============================================================================
set -euo pipefail

BOLD="\033[1m"
GREEN="\033[0;32m"
CYAN="\033[0;36m"
YELLOW="\033[1;33m"
RED="\033[0;31m"
NC="\033[0m"

echo ""
echo -e "${CYAN}${BOLD}  ╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}${BOLD}  ║   🎯  BBHUNTER  —  Bug Bounty Automation    ║${NC}"
echo -e "${CYAN}${BOLD}  ║        One-Command Installer                 ║${NC}"
echo -e "${CYAN}${BOLD}  ╚══════════════════════════════════════════════╝${NC}"
echo ""

BB_DIR="$HOME/.bugbounty"
REPO="https://github.com/bswxyz/bbhunter.git"

# ── Prerequisites ─────────────────────────────────────────────────────────
echo -e "${BOLD}[1/5] Checking prerequisites...${NC}"

# Go
if ! command -v go &>/dev/null; then
  echo -e "  ${RED}❌ Go not found. Install from https://go.dev/dl/${NC}"
  echo -e "  ${YELLOW}   Or: brew install go${NC}"
  exit 1
fi
echo -e "  ${GREEN}✅${NC} Go $(go version | awk '{print $3}')"

# Git
if ! command -v git &>/dev/null; then
  echo -e "  ${RED}❌ Git not found. Install: brew install git${NC}"
  exit 1
fi
echo -e "  ${GREEN}✅${NC} Git"

# Homebrew (optional but recommended)
if command -v brew &>/dev/null; then
  echo -e "  ${GREEN}✅${NC} Homebrew"
else
  echo -e "  ${YELLOW}⚠️${NC}  Homebrew not found — some tools will be skipped"
fi

# ── Clone/Update Repo ─────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}[2/5] Installing BBHUNTER...${NC}"

if [[ -d "$BB_DIR/.git" ]]; then
  echo "  Updating existing installation..."
  cd "$BB_DIR"
  git pull --rebase origin main 2>/dev/null || echo "  (update skipped — local changes present)"
else
  if [[ -d "$BB_DIR" ]]; then
    echo "  Backing up existing $BB_DIR to $BB_DIR.bak..."
    mv "$BB_DIR" "$BB_DIR.bak.$(date +%s)"
  fi
  git clone --depth 1 "$REPO" "$BB_DIR"
  echo -e "  ${GREEN}✅${NC} Repository cloned to $BB_DIR"
fi

# ── Create Directories ────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}[3/5] Setting up directories...${NC}"

mkdir -p "$BB_DIR"/{targets,credentials,cache,oob-logs}
mkdir -p "$HOME/wordlists"/{dns,web,fuzz}
echo -e "  ${GREEN}✅${NC} Directories created"

# ── Symlink to PATH ──────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}[4/5] Adding bbhunter to PATH...${NC}"

if [[ -w /opt/homebrew/bin ]]; then
  ln -sf "$BB_DIR/bbhunter" /opt/homebrew/bin/bbhunter
  echo -e "  ${GREEN}✅${NC} Symlinked to /opt/homebrew/bin/bbhunter"
elif [[ -w /usr/local/bin ]]; then
  ln -sf "$BB_DIR/bbhunter" /usr/local/bin/bbhunter
  echo -e "  ${GREEN}✅${NC} Symlinked to /usr/local/bin/bbhunter"
else
  echo -e "  ${YELLOW}⚠️${NC}  Could not auto-symlink. Run manually:"
  echo "     sudo ln -sf ~/.bugbounty/bbhunter /usr/local/bin/bbhunter"
fi

# ── Install Tools ─────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}[5/5] Installing tools (this may take a few minutes)...${NC}"

# Core Go tools (essential)
echo "  Installing core tools via Go..."
for pkg in \
  "github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest" \
  "github.com/projectdiscovery/httpx/cmd/httpx@latest" \
  "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest" \
  "github.com/projectdiscovery/katana/cmd/katana@latest" \
  "github.com/projectdiscovery/dnsx/cmd/dnsx@latest" \
  "github.com/tomnomnom/waybackurls@latest" \
  "github.com/lc/gau/v2/cmd/gau@latest" \
  "github.com/tomnomnom/assetfinder@latest" \
  "github.com/tomnomnom/anew@latest" \
  "github.com/hahwul/dalfox/v2@latest"; do
  name=$(basename "$pkg" | cut -d'@' -f1 | sed 's/\/v[0-9]//g')
  go install "$pkg" 2>/dev/null && echo -e "    ${GREEN}✅${NC} $name" || echo -e "    ${YELLOW}⚠️${NC}  $name (failed — may need manual install)"
done

# Extended tools
echo "  Installing extended tools via Go..."
for pkg in \
  "github.com/projectdiscovery/naabu/v2/cmd/naabu@latest" \
  "github.com/projectdiscovery/mapcidr/cmd/mapcidr@latest" \
  "github.com/d3mondev/puredns/v2@latest" \
  "github.com/sensepost/gowitness@latest" \
  "github.com/hakluke/hakrawler@latest" \
  "github.com/jaeles-project/gospider@latest"; do
  name=$(basename "$pkg" | cut -d'@' -f1 | sed 's/\/v[0-9]//g')
  go install "$pkg" 2>/dev/null && echo -e "    ${GREEN}✅${NC} $name" || echo -e "    ${YELLOW}⚠️${NC}  $name (non-critical — skipped)"
done

# Brew tools
if command -v brew &>/dev/null; then
  echo "  Installing tools via Homebrew..."
  for tool in ffuf sqlmap trufflehog gitleaks; do
    brew install "$tool" 2>/dev/null && echo -e "    ${GREEN}✅${NC} $tool" || echo -e "    ${YELLOW}⚠️${NC}  $tool (non-critical — skipped)"
  done
fi

# Nuclei templates
echo "  Updating nuclei templates..."
nuclei -update-templates 2>/dev/null && echo -e "    ${GREEN}✅${NC} nuclei templates" || echo -e "    ${YELLOW}⚠️${NC}  nuclei templates (run 'nuclei -update-templates' later)"

# Wordlists
echo "  Downloading wordlists..."
curl -sL "https://raw.githubusercontent.com/danielmiessler/SecLists/master/Discovery/DNS/subdomains-top1million-20000.txt" \
  -o "$HOME/wordlists/dns/subdomains-top1million-20000.txt" 2>/dev/null && echo -e "    ${GREEN}✅${NC} DNS wordlist (20K)" || true
curl -sL "https://raw.githubusercontent.com/danielmiessler/SecLists/master/Discovery/Web-Content/common.txt" \
  -o "$HOME/wordlists/web/common.txt" 2>/dev/null && echo -e "    ${GREEN}✅${NC} Web wordlist (4.7K)" || true
curl -sL "https://raw.githubusercontent.com/danielmiessler/SecLists/master/Discovery/Web-Content/api/objects.txt" \
  -o "$HOME/wordlists/web/api-endpoints.txt" 2>/dev/null && echo -e "    ${GREEN}✅${NC} API wordlist (3.1K)" || true

# ── Done ──────────────────────────────────────────────────────────────────
echo ""
echo -e "${GREEN}${BOLD}  ╔══════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}${BOLD}  ║   ✅  BBHUNTER INSTALLED!                     ║${NC}"
echo -e "${GREEN}${BOLD}  ╚══════════════════════════════════════════════╝${NC}"
echo ""
echo -e "  Try it out:"
echo -e "    ${CYAN}bbhunter status${NC}"
echo -e "    ${CYAN}bbhunter recon example.com --fast${NC}"
echo ""
echo -e "  Full docs: ${CYAN}https://github.com/bswxyz/bbhunter${NC}"
echo ""
