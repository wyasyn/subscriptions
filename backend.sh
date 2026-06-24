#!/usr/bin/env bash
#
# Control script for the Subscription Tracker backend.
#
# Usage:
#   ./backend.sh start     # build (if needed) and start the API in the background
#   ./backend.sh dev       # start in watch mode (foreground, hot reload)
#   ./backend.sh stop      # stop the running API
#   ./backend.sh restart   # stop then start
#   ./backend.sh status    # show whether it's running
#   ./backend.sh logs      # tail the background server log
#
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
PID_FILE="$BACKEND_DIR/.server.pid"
LOG_FILE="$BACKEND_DIR/server.log"

# Match the running node process even if PID file is stale/missing.
PROCESS_MATCH="dist/main.js"

color() { printf '\033[%sm%s\033[0m\n' "$1" "$2"; }
info()  { color "0;36" "$*"; }
ok()    { color "0;32" "$*"; }
warn()  { color "0;33" "$*"; }
err()   { color "0;31" "$*" >&2; }

running_pid() {
  # Prefer the PID file; fall back to a process scan.
  if [[ -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      echo "$pid"
      return 0
    fi
  fi
  pgrep -f "$PROCESS_MATCH" 2>/dev/null | head -1
}

ensure_build() {
  if [[ ! -f "$BACKEND_DIR/dist/main.js" ]]; then
    info "No build found — running 'npm run build'…"
    ( cd "$BACKEND_DIR" && npm run build ) || { err "Build failed."; exit 1; }
  fi
}

cmd_start() {
  local pid
  pid="$(running_pid)"
  if [[ -n "$pid" ]]; then
    warn "Backend already running (pid $pid). Use './backend.sh restart' to reload."
    exit 0
  fi

  ensure_build
  info "Starting backend…"
  ( cd "$BACKEND_DIR" && nohup node dist/main.js > "$LOG_FILE" 2>&1 & echo $! > "$PID_FILE" )
  sleep 2

  pid="$(running_pid)"
  if [[ -n "$pid" ]]; then
    ok "Backend started (pid $pid)."
    info "API:    http://localhost:${PORT:-3000}/api/v1"
    info "Swagger http://localhost:${PORT:-3000}/docs"
    info "Logs:   ./backend.sh logs"
  else
    err "Backend failed to start. Recent log:"
    tail -n 20 "$LOG_FILE" 2>/dev/null
    exit 1
  fi
}

cmd_dev() {
  if [[ -n "$(running_pid)" ]]; then
    warn "A backend is already running. Stop it first with './backend.sh stop'."
    exit 1
  fi
  info "Starting backend in watch mode (Ctrl+C to stop)…"
  cd "$BACKEND_DIR" && exec npm run start:dev
}

cmd_stop() {
  local pid
  pid="$(running_pid)"
  if [[ -z "$pid" ]]; then
    warn "Backend is not running."
    rm -f "$PID_FILE"
    return 0
  fi

  info "Stopping backend (pid $pid)…"
  kill "$pid" 2>/dev/null
  # Wait up to 10s for graceful shutdown, then force kill.
  for _ in $(seq 1 10); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if kill -0 "$pid" 2>/dev/null; then
    warn "Graceful stop timed out — forcing."
    kill -9 "$pid" 2>/dev/null
  fi
  # Sweep any stragglers that share the entrypoint.
  pkill -9 -f "$PROCESS_MATCH" 2>/dev/null
  rm -f "$PID_FILE"
  ok "Backend stopped."
}

cmd_status() {
  local pid
  pid="$(running_pid)"
  if [[ -n "$pid" ]]; then
    ok "Backend is running (pid $pid)."
  else
    warn "Backend is not running."
  fi
}

cmd_logs() {
  if [[ ! -f "$LOG_FILE" ]]; then
    warn "No log file yet ($LOG_FILE)."
    exit 0
  fi
  tail -n 50 -f "$LOG_FILE"
}

case "${1:-}" in
  start)   cmd_start ;;
  dev)     cmd_dev ;;
  stop)    cmd_stop ;;
  restart) cmd_stop; cmd_start ;;
  status)  cmd_status ;;
  logs)    cmd_logs ;;
  *)
    echo "Usage: $0 {start|dev|stop|restart|status|logs}"
    exit 1
    ;;
esac
