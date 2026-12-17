#!/usr/bin/env bash
# Guia — inicializador Linux/macOS (equivalente ao iniciar-guia.bat)
set -e
cd "$(dirname "$0")"
echo "Guia — iniciando..."
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js não encontrado. Instale a versão LTS em https://nodejs.org e rode de novo."
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "Primeira vez: instalando dependências..."
  npm install
  npx playwright install chromium || true
fi
npm run server &
MOTOR=$!
sleep 2
npm run dev -- --port 5174 --strictPort &
PORTAL=$!
sleep 3
URL="http://localhost:5174"
if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true;
elif command -v open >/dev/null 2>&1; then open "$URL" || true; fi
echo "Guia aberto: $URL (login admin/admin, troque a senha). Ctrl+C encerra."
trap 'kill $MOTOR $PORTAL 2>/dev/null || true' INT TERM
wait
