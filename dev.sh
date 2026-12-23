#!/usr/bin/env bash
# Run after installing the dependencies in README.md.
set -eu
cd "$(dirname "$0")"
if [ -x .venv312/bin/python ]; then
  PYTHON="${PYTHON:-$PWD/.venv312/bin/python}"
else
  PYTHON="${PYTHON:-python}"
fi
if [ ! -x frontend/node_modules/.bin/vite ]; then
  echo "请按 README.md 安装前端依赖。"
  exit 1
fi
port="${BACKEND_PORT:-8000}"
export API_TARGET="http://127.0.0.1:$port"
(cd backend && exec "$PYTHON" -m uvicorn app.main:app --host 127.0.0.1 --port "$port") &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
sleep 1
kill -0 "$server" 2>/dev/null || { echo "后端未启动，请查看上方日志。"; exit 1; }
cd frontend
npm run dev -- --port "${FRONTEND_PORT:-5173}" --strictPort
