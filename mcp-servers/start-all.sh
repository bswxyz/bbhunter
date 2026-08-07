#!/bin/bash
# ┌──────────────────────────────────────────────────────────────┐
# │  Bug Bounty MCP Server Manager                              │
# │  3 servers · 15 tools · Claude Code + Codex ready           │
# └──────────────────────────────────────────────────────────────┘
# Usage: ./start-all.sh {start|stop|restart|status|dashboard}

set -e

BUGBOUNTY_DIR="$HOME/.bugbounty"
MCP_DIR="$BUGBOUNTY_DIR/mcp-servers"
PID_DIR="$MCP_DIR/.pids"
LOG_DIR="$MCP_DIR/.logs"
mkdir -p "$PID_DIR" "$LOG_DIR"

SERVERS=(
  "evidence-vault:3100:🔒 Evidence Vault"
  "h1-bugcrowd:3101:🐛 H1/Bugcrowd Intel"
  "scope-monitor:3102:👁️  Scope Monitor"
  "oob-server:3103:📡 OOB Callback Server"
)

# ─── Colors ───────────────────────────────────────────────────
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# ─── Helpers ──────────────────────────────────────────────────

log()  { echo -e "$(date '+%H:%M:%S')  $1"; }
ok()   { echo -e "  ${GREEN}✅${NC} $1"; }
fail() { echo -e "  ${RED}❌${NC} $1"; }
warn() { echo -e "  ${YELLOW}⚠️${NC}  $1"; }
info() { echo -e "  ${BLUE}ℹ️${NC}  $1"; }

pid_for_port() {
  lsof -ti ":$1" 2>/dev/null || true
}

server_pid() {
  local pid_file="$PID_DIR/$1.pid"
  if [ -f "$pid_file" ]; then
    local pid=$(cat "$pid_file")
    if kill -0 "$pid" 2>/dev/null; then
      echo "$pid"
      return 0
    fi
  fi
  return 1
}

health_check() {
  local port=$1
  curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/health" 2>/dev/null || echo "000"
}

# ─── Start ────────────────────────────────────────────────────

start_server() {
  local name=$1 port=$2 label=$3
  local pid_file="$PID_DIR/$name.pid"
  local log_file="$LOG_DIR/$name.log"

  # Check if already running on this port
  local existing_pid=$(pid_for_port "$port")
  if [ -n "$existing_pid" ]; then
    local health=$(health_check "$port")
    if [ "$health" = "200" ]; then
      echo "$existing_pid" > "$pid_file"
      ok "$label — already running (PID $existing_pid, port $port, health $health)"
      return 0
    else
      warn "$label — stale process on port $port (PID $existing_pid, health $health). Killing..."
      kill "$existing_pid" 2>/dev/null || true
      sleep 1
      kill -9 "$existing_pid" 2>/dev/null || true
      sleep 1
    fi
  fi

  # Check old PID file
  if [ -f "$pid_file" ]; then
    local old_pid=$(cat "$pid_file")
    if kill -0 "$old_pid" 2>/dev/null; then
      info "$label — old PID $old_pid still alive. Reusing."
      echo "$old_pid" > "$pid_file"
      return 0
    fi
    rm -f "$pid_file"
  fi

  # Start fresh
  info "Starting $label on port $port..."
  nohup node "$MCP_DIR/$name/server.js" >> "$log_file" 2>&1 &
  local new_pid=$!
  echo "$new_pid" > "$pid_file"

  # Wait for startup
  for i in $(seq 1 10); do
    sleep 0.5
    if kill -0 "$new_pid" 2>/dev/null; then
      local health=$(health_check "$port")
      if [ "$health" = "200" ]; then
        ok "$label — running (PID $new_pid, port $port)"
        return 0
      fi
    else
      fail "$label — process died immediately. Check $log_file"
      echo ""
      echo "  Last 10 lines of log:"
      tail -10 "$log_file" 2>/dev/null | sed 's/^/    /' || echo "    (empty log)"
      echo ""
      return 1
    fi
  done

  # Timed out but process is alive
  if kill -0 "$new_pid" 2>/dev/null; then
    warn "$label — started (PID $new_pid) but health check timed out. May still initialize."
    return 0
  else
    fail "$label — failed to start. Check $log_file"
    return 1
  fi
}

# ─── Stop ─────────────────────────────────────────────────────

stop_server() {
  local name=$1 port=$2 label=$3
  local pid_file="$PID_DIR/$name.pid"

  # Try PID file first
  if [ -f "$pid_file" ]; then
    local pid=$(cat "$pid_file")
    if kill -0 "$pid" 2>/dev/null; then
      info "Stopping $label (PID $pid)..."
      kill "$pid" 2>/dev/null || true
      sleep 3
      kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
      ok "$label — stopped"
    fi
    rm -f "$pid_file"
  fi

  # Also check port for any leftover process
  local port_pid=$(pid_for_port "$port")
  if [ -n "$port_pid" ]; then
    info "Killing leftover process on port $port (PID $port_pid)..."
    kill "$port_pid" 2>/dev/null || true
    sleep 1
    kill -9 "$port_pid" 2>/dev/null || true
  fi
}

# ─── Status ───────────────────────────────────────────────────

status_server() {
  local name=$1 port=$2 label=$3
  local pid_file="$PID_DIR/$name.pid"
  local pid=$(server_pid "$name" 2>/dev/null || echo "")
  local health=$(health_check "$port")

  if [ -n "$pid" ] && [ "$health" = "200" ]; then
    local uptime=$(ps -o etime= -p "$pid" 2>/dev/null | tr -d ' ' || echo "?")
    ok "$label — PID $pid — port $port — health 200 — uptime ${uptime:-?}"
  elif [ -n "$pid" ]; then
    warn "$label — PID $pid — port $port — health $health (degraded)"
  else
    local port_pid=$(pid_for_port "$port")
    if [ -n "$port_pid" ]; then
      warn "$label — unknown PID $port_pid on port $port (PID file missing)"
    else
      fail "$label — not running"
    fi
  fi
}

# ─── Dashboard ────────────────────────────────────────────────

show_dashboard() {
  echo ""
  echo -e "${BOLD}${CYAN}╔══════════════════════════════════════════════════════════╗${NC}"
  echo -e "${BOLD}${CYAN}║${NC}       ${BOLD}Bug Bounty MCP Server Dashboard${NC}                   ${BOLD}${CYAN}║${NC}"
  echo -e "${BOLD}${CYAN}╠══════════════════════════════════════════════════════════╣${NC}"

  local all_ok=true
  for server in "${SERVERS[@]}"; do
    local name="${server%%:*}"
    local rest="${server#*:}"
    local port="${rest%%:*}"
    local label="${rest#*:}"
    local health=$(health_check "$port")
    local pid=$(server_pid "$name" 2>/dev/null || echo "-")

    if [ "$health" = "200" ]; then
      echo -e "${BOLD}${CYAN}║${NC}  ${GREEN}●${NC} $label"
      echo -e "${BOLD}${CYAN}║${NC}    http://127.0.0.1:$port/mcp  |  PID $pid  |  health ✓"
    else
      all_ok=false
      echo -e "${BOLD}${CYAN}║${NC}  ${RED}●${NC} $label — ${RED}OFFLINE${NC}"
      echo -e "${BOLD}${CYAN}║${NC}    http://127.0.0.1:$port/mcp  |  health $health"
    fi
  done

  echo -e "${BOLD}${CYAN}╠══════════════════════════════════════════════════════════╣${NC}"

  # MCP config check
  if [ -f "$HOME/.claude/mcp.json" ]; then
    local mcp_count=$(python3 -c "import json; c=json.load(open('$HOME/.claude/mcp.json')); print(len(c.get('mcpServers',{})))" 2>/dev/null || echo "?")
    echo -e "${BOLD}${CYAN}║${NC}  ${GREEN}●${NC} Claude Code: $mcp_count servers in ~/.claude/mcp.json"
  else
    echo -e "${BOLD}${CYAN}║${NC}  ${YELLOW}●${NC} Claude Code: mcp.json not found"
  fi

  # Codex check
  if [ -f "$HOME/.codex/mcp.json" ]; then
    local codex_count=$(python3 -c "import json; c=json.load(open('$HOME/.codex/mcp.json')); print(len(c.get('mcpServers',{})))" 2>/dev/null || echo "?")
    echo -e "${BOLD}${CYAN}║${NC}  ${GREEN}●${NC} Codex CLI: $codex_count servers in ~/.codex/mcp.json"
  else
    echo -e "${BOLD}${CYAN}║${NC}  ${YELLOW}●${NC} Codex CLI: not configured (run: start-all.sh setup-codex)"
  fi

  # Node version
  local node_ver=$(node -v 2>/dev/null || echo "N/A")
  echo -e "${BOLD}${CYAN}║${NC}  ${BLUE}●${NC} Node $node_ver"

  echo -e "${BOLD}${CYAN}╚══════════════════════════════════════════════════════════╝${NC}"

  if $all_ok; then
    echo -e "  ${GREEN}All systems operational.${NC} Ready to hunt. 🎯"
  else
    echo -e "  ${RED}Some servers are down.${NC} Run: ${BOLD}start-all.sh start${NC}"
  fi
  echo ""

  # Tool summary
  echo -e "${BOLD}Tools available:${NC}"
  echo "  evidence-vault:  vault_create, vault_add, vault_list, vault_export, vault_validate"
  echo "  h1-bugcrowd:     program_scope, search_reports, duplicate_check, program_info, my_submissions"
  echo "  scope-monitor:    watch_program, list_watched, check_now, get_changes, stop_watching"
  echo "  oob-server:       generate_payload, check_callbacks, list_callbacks, clear_callbacks"
  echo ""
}

# ─── Codex Setup ──────────────────────────────────────────────

setup_codex() {
  local codex_mcp="$HOME/.codex/mcp.json"
  local codex_dir="$HOME/.codex"

  mkdir -p "$codex_dir"

  if [ -f "$codex_mcp" ]; then
    warn "Codex MCP config already exists at $codex_mcp"
    read -p "Overwrite? [y/N] " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      info "Skipping Codex setup."
      return 0
    fi
  fi

  # Copy the same MCP config — both Claude Code and Codex use the MCP protocol
  if [ -f "$HOME/.claude/mcp.json" ]; then
    cp "$HOME/.claude/mcp.json" "$codex_mcp"
    ok "Codex MCP config created at $codex_mcp"
    info "Codex CLI will auto-connect to the same 3 MCP servers."
    info "Restart Codex or run: codex mcp reload"
  else
    # Generate fresh
    cat > "$codex_mcp" << 'MCPEOF'
{
  "mcpServers": {
    "evidence-vault": {
      "type": "http",
      "url": "http://127.0.0.1:3100/mcp",
      "description": "Structured PoC evidence storage — stores HTTP request/response, screenshots, exploit scripts, and P8/P9/P10 validation reports"
    },
    "h1-bugcrowd": {
      "type": "http",
      "url": "http://127.0.0.1:3101/mcp",
      "description": "Bug bounty platform intelligence — scope checking, duplicate search, program stats, submission tracking"
    },
    "scope-monitor": {
      "type": "http",
      "url": "http://127.0.0.1:3102/mcp",
      "description": "Continuous scope monitor — tracks program scope changes, alerts on new domains/APIs/assets"
    }
  }
}
MCPEOF
    ok "Codex MCP config created at $codex_mcp (fresh)"
  fi

  echo ""
  info "To use with Codex CLI:"
  echo "    1. Start servers:  $MCP_DIR/start-all.sh start"
  echo "    2. Launch Codex:   codex"
  echo "    3. Tools will be available automatically."
  echo ""
}

# ─── Main ─────────────────────────────────────────────────────

case "${1:-start}" in
  start)
    echo ""
    echo -e "${BOLD}🚀 Starting Bug Bounty MCP Servers...${NC}"
    echo ""
    local failed=0
    for server in "${SERVERS[@]}"; do
      name="${server%%:*}"
      rest="${server#*:}"
      port="${rest%%:*}"
      label="${rest#*:}"
      start_server "$name" "$port" "$label" || ((failed++))
    done
    echo ""
    if [ $failed -eq 0 ]; then
      echo -e "${GREEN}${BOLD}All servers running.${NC}"
      echo ""
      echo "  Claude Code → auto-connects via ~/.claude/mcp.json"
      echo "  Codex CLI   → auto-connects via ~/.codex/mcp.json (run: start-all.sh setup-codex)"
      echo "  Logs: $LOG_DIR"
      echo ""
    else
      echo -e "${RED}${BOLD}$failed server(s) failed to start.${NC} Check logs in $LOG_DIR"
      echo ""
    fi
    ;;

  stop)
    echo ""
    echo -e "${BOLD}🛑 Stopping Bug Bounty MCP Servers...${NC}"
    echo ""
    for server in "${SERVERS[@]}"; do
      name="${server%%:*}"
      rest="${server#*:}"
      port="${rest%%:*}"
      label="${rest#*:}"
      stop_server "$name" "$port" "$label"
    done
    echo ""
    echo -e "${GREEN}All servers stopped.${NC}"
    ;;

  restart)
    echo ""
    echo -e "${BOLD}🔄 Restarting Bug Bounty MCP Servers...${NC}"
    echo ""
    for server in "${SERVERS[@]}"; do
      name="${server%%:*}"
      rest="${server#*:}"
      port="${rest%%:*}"
      label="${rest#*:}"
      stop_server "$name" "$port" "$label"
    done
    echo ""
    sleep 1
    for server in "${SERVERS[@]}"; do
      name="${server%%:*}"
      rest="${server#*:}"
      port="${rest%%:*}"
      label="${rest#*:}"
      start_server "$name" "$port" "$label"
    done
    echo ""
    echo -e "${GREEN}All servers restarted.${NC}"
    ;;

  status)
    echo ""
    echo -e "${BOLD}📊 Bug Bounty MCP Server Status:${NC}"
    echo ""
    for server in "${SERVERS[@]}"; do
      name="${server%%:*}"
      rest="${server#*:}"
      port="${rest%%:*}"
      label="${rest#*:}"
      status_server "$name" "$port" "$label"
    done
    echo ""
    ;;

  dashboard|dash|ds)
    show_dashboard
    ;;

  setup-codex|codex)
    setup_codex
    ;;

  logs)
    echo ""
    echo -e "${BOLD}📋 Recent MCP Server Logs:${NC}"
    echo ""
    for server in "${SERVERS[@]}"; do
      name="${server%%:*}"
      rest="${server#*:}"
      label="${rest#*:}"
      local log_file="$LOG_DIR/$name.log"
      if [ -f "$log_file" ] && [ -s "$log_file" ]; then
        echo -e "  ${BOLD}$label:${NC}"
        tail -5 "$log_file" | sed 's/^/    /'
        echo ""
      else
        echo -e "  ${BOLD}$label:${NC} (no log yet)"
        echo ""
      fi
    done
    ;;

  *)
    echo ""
    echo -e "${BOLD}Bug Bounty MCP Server Manager${NC}"
    echo ""
    echo "Usage: $0 {start|stop|restart|status|dashboard|setup-codex|logs}"
    echo ""
    echo "  start        Start all 3 MCP servers"
    echo "  stop         Stop all MCP servers"
    echo "  restart      Stop + start all servers"
    echo "  status       Quick health check"
    echo "  dashboard    Full dashboard with tools, config, and tips"
    echo "  setup-codex  Create ~/.codex/mcp.json for OpenAI Codex CLI"
    echo "  logs         Show recent server logs"
    echo ""
    echo "Servers:"
    for server in "${SERVERS[@]}"; do
      name="${server%%:*}"
      rest="${server#*:}"
      port="${rest%%:*}"
      label="${rest#*:}"
      echo "  $label → http://127.0.0.1:$port/mcp"
    done
    echo ""
    ;;
esac
