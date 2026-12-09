#!/bin/bash
set -e
cd "$(dirname "$0")"
echo "=== КИНОКВИЗ Studio (macOS / Linux) ==="
if command -v python3 >/dev/null 2>&1; then
  exec python3 kinokviz_mac_server.py --root "$(pwd)" --port 8765
elif command -v node >/dev/null 2>&1; then
  exec node server.js --port 8765
else
  echo "Не найден python3 или node. Установите Python 3 (python.org) или Node.js."
  read -p "Нажмите Enter..."
  exit 1
fi
