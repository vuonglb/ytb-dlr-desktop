#!/usr/bin/env bash
# Chạy ứng dụng desktop từ mã nguồn (macOS / Linux).
#   ./run-desktop.sh        → dev: Vite + Electron, có HMR
#   ./run-desktop.sh prod   → build production rồi mở Electron
set -euo pipefail

DESKTOP_ROOT="$(cd "$(dirname "$0")" && pwd)"
CORE_ROOT="$(cd "$DESKTOP_ROOT/../ytb-dlr-core" && pwd)"
MODE="${1:-dev}"

cd "$DESKTOP_ROOT"

ensure_core() {
  if [[ ! -d "$CORE_ROOT" ]]; then
    echo "Không tìm thấy ytb-dlr-core tại $CORE_ROOT"
    exit 1
  fi
  if [[ ! -f "$CORE_ROOT/dist/index.js" ]]; then
    echo "Đang build @vuonglb/audio-core (lần đầu)..."
    npm --prefix "$CORE_ROOT" ci 2>/dev/null || npm --prefix "$CORE_ROOT" install
    npm --prefix "$CORE_ROOT" run build
  fi
}

ensure_deps() {
  if [[ ! -d node_modules ]]; then
    echo "Đang npm install trong ytb-dlr-desktop..."
    npm install
  fi
}

ensure_bins() {
  local marker=""
  if [[ "$(uname -s)" == "Darwin" ]]; then
    marker="$DESKTOP_ROOT/resources/bin/yt-dlp-dir/yt-dlp_macos"
  else
    marker="$DESKTOP_ROOT/resources/bin/yt-dlp-dir/yt-dlp"
  fi
  if [[ ! -x "$marker" ]] 2>/dev/null && [[ ! -f "$marker" ]]; then
    echo "Đang tải yt-dlp + ffmpeg-static (prepare:bins)..."
    npm run prepare:bins
  fi
}

ensure_core
ensure_deps
ensure_bins

case "$MODE" in
  dev)
    exec npm run dev:desktop
    ;;
  prod | start)
    exec npm start
    ;;
  *)
    echo "Cách dùng: $0 [dev|prod]"
    echo "  dev  — Vite http://localhost:5173 + Electron (mặc định)"
    echo "  prod — build đầy đủ rồi chạy Electron (giống npm start)"
    exit 1
    ;;
esac