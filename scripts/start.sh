#!/usr/bin/env bash
# AI Document Intelligence System - Local Development Runner (Linux / macOS)
# Boots both FastAPI and Next.js concurrently with graceful shutdown.

set -e

echo "=========================================================="
echo "  AI-Powered Document Intelligence System - Local Runner"
echo "=========================================================="

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Trap Ctrl+C (SIGINT/SIGTERM) to clean up background processes
cleanup() {
    echo ""
    echo "[*] Shutting down services..."
    if [ -n "$BACKEND_PID" ]; then
        kill "$BACKEND_PID" 2>/dev/null || true
    fi
    echo "[✓] All processes stopped cleanly."
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

# 1. Start Python FastAPI backend in background
echo "[*] Launching Python FastAPI backend on http://127.0.0.1:8000..."
python -m uvicorn python_service.main:app --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

# 2. Wait for backend health
echo "[*] Waiting for backend health endpoint..."
for i in {1..15}; do
    if curl -s http://127.0.0.1:8000/api/v1/health > /dev/null 2>&1; then
        echo "[✓] FastAPI backend is LIVE at http://127.0.0.1:8000"
        break
    fi
    sleep 1
done

# 3. Start Next.js
echo "=========================================================="
echo "  Interactive UI:  http://localhost:3000"
echo "  API Backend:     http://localhost:8000"
echo "  API Docs:        http://localhost:8000/docs"
echo "=========================================================="
echo "Press Ctrl+C to terminate both servers."

npm run dev
