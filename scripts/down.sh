#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
BALCAO_DIR="$REPO_ROOT/.balcao"
PIDS_DIR="$BALCAO_DIR/pids"
STATE_FILE="$BALCAO_DIR/state.env"

WORKTREE_ID=$(node -e "const c=require('crypto'); console.log(c.createHash('sha256').update(process.argv[1]).digest('hex').slice(0,8))" "$REPO_ROOT")
CONTAINER_NAME="balcao-db-${WORKTREE_ID}"

if [ -f "$STATE_FILE" ]; then
  # shellcheck disable=SC1090
  source "$STATE_FILE"
fi

kill_tree() {
  local pid="$1"
  local child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill "$pid" 2>/dev/null || true
}

stop_service() {
  local name="$1"
  local pid_file="$PIDS_DIR/${name}.pid"
  if [ -f "$pid_file" ]; then
    local pid
    pid=$(cat "$pid_file" 2>/dev/null || true)
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill -- "-$pid" 2>/dev/null || true
      kill_tree "$pid"
      for _ in $(seq 1 20); do
        if ! kill -0 "$pid" 2>/dev/null; then
          break
        fi
        sleep 0.2
      done
      if kill -0 "$pid" 2>/dev/null; then
        kill -9 -- "-$pid" 2>/dev/null || true
        kill -9 "$pid" 2>/dev/null || true
      fi
    fi
    rm -f "$pid_file"
  fi
}

stop_service "web"
stop_service "worker"
stop_service "api"

if docker inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
  docker rm -f -v "$CONTAINER_NAME" >/dev/null 2>&1 || true
fi

rm -f "$STATE_FILE"

echo "Balcao derrubado (copia ${WORKTREE_ID})."
