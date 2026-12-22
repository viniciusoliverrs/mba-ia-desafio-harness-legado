#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT=$(cd "$(dirname "$0")/.." && pwd -P)
BALCAO_DIR="$REPO_ROOT/.balcao"
PIDS_DIR="$BALCAO_DIR/pids"
LOGS_DIR="$BALCAO_DIR/logs"
UPLOAD_DIR="$BALCAO_DIR/uploads"
STATE_FILE="$BALCAO_DIR/state.env"

mkdir -p "$PIDS_DIR" "$LOGS_DIR" "$UPLOAD_DIR"

WORKTREE_ID=$(node -e "const c=require('crypto'); console.log(c.createHash('sha256').update(process.argv[1]).digest('hex').slice(0,8))" "$REPO_ROOT")
DB_NAME="balcao_${WORKTREE_ID}"
CONTAINER_NAME="balcao-db-${WORKTREE_ID}"

DB_PORT=""
API_PORT=""
WEB_PORT=""

if [ -f "$STATE_FILE" ]; then
  # shellcheck disable=SC1090
  source "$STATE_FILE"
fi

find_free_port() {
  local exclude="${1:-}"
  node -e '
    const net = require("net");
    const exclude = new Set((process.argv[1] || "").split(",").filter(Boolean).map(Number));
    function tryPort() {
      const server = net.createServer();
      server.unref();
      server.on("error", () => tryPort());
      server.listen(0, "127.0.0.1", () => {
        const port = server.address().port;
        server.close(() => {
          if (exclude.has(port)) return tryPort();
          console.log(port);
        });
      });
    }
    tryPort();
  ' "$exclude"
}

is_pid_alive() {
  local pid_file="$1"
  if [ -f "$pid_file" ]; then
    local pid
    pid=$(cat "$pid_file" 2>/dev/null || true)
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      return 0
    fi
  fi
  return 1
}

wait_http() {
  local url="$1"
  local label="$2"
  local timeout_sec="${3:-30}"
  node -e '
    const url = process.argv[1];
    const label = process.argv[2];
    const deadline = Date.now() + Number(process.argv[3]) * 1000;
    async function poll() {
      while (Date.now() < deadline) {
        try {
          const res = await fetch(url);
          if (res.ok) process.exit(0);
        } catch {}
        await new Promise((r) => setTimeout(r, 400));
      }
      console.error(`Timeout aguardando ${label} em ${url}`);
      process.exit(1);
    }
    poll();
  ' "$url" "$label" "$timeout_sec"
}

install_if_needed() {
  local dir="$1"
  if [ ! -f "$dir/package.json" ]; then
    return 0
  fi
  if [ ! -d "$dir/node_modules" ] || { [ -f "$dir/package-lock.json" ] && [ "$dir/package-lock.json" -nt "$dir/node_modules/.package-lock.json" ]; }; then
    echo "Instalando dependencias em ${dir#$REPO_ROOT/}..."
    if [ -f "$dir/package-lock.json" ]; then
      (cd "$dir" && npm ci --no-audit --no-fund)
    else
      (cd "$dir" && npm install --no-audit --no-fund)
    fi
  fi
}

# 1. Ativa hook do Git automaticamente
if [ -d "$REPO_ROOT/.githooks" ]; then
  chmod +x "$REPO_ROOT/.githooks/"* 2>/dev/null || true
  git -C "$REPO_ROOT" config core.hooksPath .githooks
fi

# 2. Instala dependencias (sem alterar lockfiles)
install_if_needed "$REPO_ROOT"
install_if_needed "$REPO_ROOT/api"
install_if_needed "$REPO_ROOT/web"

# 3. Garante Postgres isolado da worktree
CONTAINER_STATE=$(docker inspect -f '{{.State.Running}}' "$CONTAINER_NAME" 2>/dev/null || echo "missing")
if [ "$CONTAINER_STATE" = "true" ]; then
  MAPPED_PORT=$(docker port "$CONTAINER_NAME" 5432/tcp 2>/dev/null | head -n 1 | awk -F: '{print $NF}')
  if [ -n "$MAPPED_PORT" ]; then
    DB_PORT="$MAPPED_PORT"
  fi
elif [ "$CONTAINER_STATE" = "false" ]; then
  docker start "$CONTAINER_NAME" >/dev/null
  MAPPED_PORT=$(docker port "$CONTAINER_NAME" 5432/tcp 2>/dev/null | head -n 1 | awk -F: '{print $NF}')
  if [ -n "$MAPPED_PORT" ]; then
    DB_PORT="$MAPPED_PORT"
  fi
else
  DB_PORT=$(find_free_port "")
  docker run -d \
    --name "$CONTAINER_NAME" \
    -e POSTGRES_USER=balcao \
    -e POSTGRES_PASSWORD=balcao \
    -e POSTGRES_DB="$DB_NAME" \
    -p "127.0.0.1:${DB_PORT}:5432" \
    postgres:16 >/dev/null
fi

echo "Aguardando Postgres ($CONTAINER_NAME na porta $DB_PORT)..."
READY=0
for _ in $(seq 1 40); do
  if docker exec "$CONTAINER_NAME" pg_isready -U balcao -d "$DB_NAME" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 0.5
done
if [ "$READY" -ne 1 ]; then
  echo "Erro: Postgres nao ficou pronto a tempo." >&2
  exit 1
fi

# 4. Escolhe portas livres para API e Web (reutilizando se processos ja estao vivos)
API_ALIVE=0
if is_pid_alive "$PIDS_DIR/api.pid" && [ -n "$API_PORT" ]; then
  API_ALIVE=1
else
  API_PORT=$(find_free_port "$DB_PORT")
fi

WEB_ALIVE=0
if is_pid_alive "$PIDS_DIR/web.pid" && [ -n "$WEB_PORT" ]; then
  WEB_ALIVE=1
else
  WEB_PORT=$(find_free_port "${DB_PORT},${API_PORT}")
fi

DATABASE_URL="postgresql://balcao:balcao@127.0.0.1:${DB_PORT}/${DB_NAME}"
DATABASE_URL_TEST="postgresql://balcao:balcao@127.0.0.1:${DB_PORT}/${DB_NAME}_test"

# 5. Gera .env isolados e estado da worktree
cat > "$REPO_ROOT/api/.env" <<EOF
DATABASE_URL=${DATABASE_URL}
DATABASE_URL_TEST=${DATABASE_URL_TEST}
JWT_SECRET=dev-secret
AI_MODE=fake
OPENAI_API_KEY=
UPLOAD_DIR=${UPLOAD_DIR}
PORT=${API_PORT}
CORS_ORIGIN=http://localhost:${WEB_PORT},http://127.0.0.1:${WEB_PORT}
TRIAGE_INTERVAL_MS=2000
EOF

cat > "$REPO_ROOT/web/.env" <<EOF
VITE_API_URL=http://localhost:${API_PORT}
VITE_PORT=${WEB_PORT}
EOF

cat > "$STATE_FILE" <<EOF
WORKTREE_ID=${WORKTREE_ID}
CONTAINER_NAME=${CONTAINER_NAME}
DB_NAME=${DB_NAME}
DB_PORT=${DB_PORT}
API_PORT=${API_PORT}
WEB_PORT=${WEB_PORT}
UPLOAD_DIR=${UPLOAD_DIR}
EOF

# 6. Prisma generate, migrations e seed idempotente
(
  cd "$REPO_ROOT/api"
  npx prisma generate >/dev/null
  npx prisma migrate deploy
  npm run seed
)

spawn_detached() {
  local cwd="$1"
  local log_file="$2"
  local pid_file="$3"
  shift 3
  node -e '
    const fs = require("fs");
    const { spawn } = require("child_process");
    const [cwd, logFile, pidFile, cmd, ...args] = process.argv.slice(1);
    const out = fs.openSync(logFile, "a");
    const child = spawn(cmd, args, {
      cwd,
      detached: true,
      stdio: ["ignore", out, out],
    });
    fs.writeFileSync(pidFile, String(child.pid) + "\n");
    child.unref();
  ' -- "$cwd" "$log_file" "$pid_file" "$@"
}

# 7. Inicia API, worker e front se ainda nao estiverem vivos
if [ "$API_ALIVE" -ne 1 ]; then
  spawn_detached "$REPO_ROOT/api" "$LOGS_DIR/api.log" "$PIDS_DIR/api.pid" \
    ./node_modules/.bin/tsx --env-file=.env src/main.ts
fi
wait_http "http://127.0.0.1:${API_PORT}/api/health" "API" 30

if ! is_pid_alive "$PIDS_DIR/worker.pid"; then
  spawn_detached "$REPO_ROOT/api" "$LOGS_DIR/worker.log" "$PIDS_DIR/worker.pid" \
    ./node_modules/.bin/tsx --env-file=.env src/jobs/triage-worker.ts
  sleep 0.5
  if ! is_pid_alive "$PIDS_DIR/worker.pid"; then
    echo "Erro: worker nao iniciou. Veja $LOGS_DIR/worker.log" >&2
    exit 1
  fi
fi

if [ "$WEB_ALIVE" -ne 1 ]; then
  spawn_detached "$REPO_ROOT/web" "$LOGS_DIR/web.log" "$PIDS_DIR/web.pid" \
    ./node_modules/.bin/vite --port "$WEB_PORT" --strictPort
fi
wait_http "http://localhost:${WEB_PORT}" "Front" 30

echo
echo "Balcao no ar (copia ${WORKTREE_ID}):"
echo "  API:    http://localhost:${API_PORT}"
echo "  Front:  http://localhost:${WEB_PORT}"
echo "  Banco:  ${DB_NAME} (${DATABASE_URL})"
echo "  Anexos: ${UPLOAD_DIR}"
echo "  Logs:   ${LOGS_DIR}"
