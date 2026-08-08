#!/usr/bin/env bash
# ============================================================================
# INSTALL-TOOLS — Install all tools needed for recon-to-master pipeline
# ============================================================================
set -euo pipefail

echo "============================================"
echo "  Installing Bug Bounty Recon Toolkit"
echo "============================================"
echo ""

# Check for Go
if ! command -v go &>/dev/null; then
  echo "❌ Go is not installed. Install from https://go.dev/dl/"
  exit 1
fi

# Check for Homebrew
HAS_BREW=false
command -v brew &>/dev/null && HAS_BREW=true

echo "[1/4] ProjectDiscovery Suite (Go)..."
for tool in \
  "github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest" \
  "github.com/projectdiscovery/httpx/cmd/httpx@latest" \
  "github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest" \
  "github.com/projectdiscovery/katana/cmd/katana@latest" \
  "github.com/projectdiscovery/dnsx/cmd/dnsx@latest" \
  "github.com/projectdiscovery/naabu/v2/cmd/naabu@latest" \
  "github.com/projectdiscovery/mapcidr/cmd/mapcidr@latest" \
  "github.com/projectdiscovery/asnmap/cmd/asnmap@latest"; do
  name=$(basename "$tool" | cut -d'@' -f1)
  if command -v "$name" &>/dev/null; then
    echo "  ✅ $name (already installed)"
  else
    echo "  📦 Installing $name..."
    go install -v "$tool" 2>&1 | tail -1 && echo "  ✅ $name" || echo "  ❌ $name failed"
  fi
done

echo ""
echo "[2/4] URL Discovery Tools (Go)..."
for tool in \
  "github.com/tomnomnom/waybackurls@latest" \
  "github.com/lc/gau/v2/cmd/gau@latest" \
  "github.com/tomnomnom/assetfinder@latest" \
  "github.com/tomnomnom/anew@latest" \
  "github.com/tomnomnom/gf@latest" \
  "github.com/tomnomnom/qsreplace@latest" \
  "github.com/hakluke/hakrawler@latest" \
  "github.com/jaeles-project/gospider@latest"; do
  name=$(basename "$tool" | cut -d'@' -f1 | sed 's/\/v[0-9]//g')
  if command -v "$name" &>/dev/null; then
    echo "  ✅ $name (already installed)"
  else
    echo "  📦 Installing $name..."
    go install -v "$tool" 2>&1 | tail -1 && echo "  ✅ $name" || echo "  ❌ $name failed"
  fi
done

echo ""
echo "[3/4] DNS / Fuzzing / Scanning Tools (Go)..."
for tool in \
  "github.com/d3mondev/puredns/v2@latest" \
  "github.com/Josue87/gotator@latest" \
  "github.com/hahwul/dalfox/v2@latest" \
  "github.com/projectdiscovery/interactsh/cmd/interactsh-client@latest" \
  "github.com/projectdiscovery/shuffledns/cmd/shuffledns@latest"; do
  name=$(basename "$tool" | cut -d'@' -f1 | sed 's/\/v[0-9]//g')
  if command -v "$name" &>/dev/null; then
    echo "  ✅ $name (already installed)"
  else
    echo "  📦 Installing $name..."
    go install -v "$tool" 2>&1 | tail -1 && echo "  ✅ $name" || echo "  ❌ $name failed"
  fi
done

echo ""
echo "[4/4] Homebrew Tools..."
if $HAS_BREW; then
  for tool in ffuf sqlmap trufflehog gowitness gitleaks nmap; do
    if command -v "$tool" &>/dev/null; then
      echo "  ✅ $tool (already installed)"
    else
      echo "  📦 Installing $tool..."
      brew install "$tool" 2>&1 | tail -1 && echo "  ✅ $tool" || echo "  ❌ $tool failed"
    fi
  done
else
  echo "  ⚠️  Homebrew not found. Install manually: ffuf, sqlmap, trufflehog, gowitness, gitleaks, nmap"
fi

echo ""
echo "[*] Updating nuclei templates..."
if command -v nuclei &>/dev/null; then
  nuclei -update-templates 2>&1 | tail -1 || true
  echo "  ✅ Templates updated"
fi

echo ""
echo "============================================"
echo "  Installation Complete!"
echo "============================================"
echo ""
echo "Verify with:"
echo "  subfinder -version"
echo "  httpx -version"
echo "  nuclei -version"
echo "  katana -version"
echo ""
echo "Next: run ~/.bugbounty/scripts/recon-to-master.sh <target>"
