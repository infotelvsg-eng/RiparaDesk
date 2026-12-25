#!/bin/bash
cd "$(dirname "$0")" || exit 1

echo ""
echo "===================================================================="
echo "  Avvio RiparaDesk in rete locale (LAN)"
echo "===================================================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRORE] Node.js non trovato su questo Mac."
  echo "Installa Node.js LTS da https://nodejs.org e poi riapri questo file."
  read -r -p "Premi Invio per chiudere..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Prima configurazione: installazione componenti in corso..."
  npm install || {
    echo "[ERRORE] Installazione dipendenze non riuscita."
    read -r -p "Premi Invio per chiudere..."
    exit 1
  }
fi

if [ ! -f "dist/index.html" ]; then
  echo "Preparazione versione ottimizzata del gestionale..."
  npm run build || {
    echo "[ERRORE] Compilazione non riuscita."
    read -r -p "Premi Invio per chiudere..."
    exit 1
  }
fi

npx tsx server.ts --prod --open
