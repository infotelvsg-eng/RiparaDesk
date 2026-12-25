#!/bin/bash
cd "$(dirname "$0")" || exit 1

echo ""
echo "===================================================================="
echo "  RiparaSoft - Reset credenziali amministratore locale"
echo "===================================================================="
echo ""
echo "ATTENZIONE: Chiudi prima il server RiparaSoft se e in esecuzione."
echo "Questa operazione azzera solo gli account operatori locali e NON"
echo "cancella riparazioni, clienti, ricambi, preventivi o appuntamenti."
echo ""
read -r -p "Premi Invio per continuare (oppure CTRL+C per annullare)..."

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRORE] Node.js non trovato su questo Mac."
  read -r -p "Premi Invio per chiudere..."
  exit 1
fi

npx tsx server.ts --reset-admin || {
  echo "[ERRORE] Reset non riuscito. Verifica di aver chiuso il server."
  read -r -p "Premi Invio per chiudere..."
  exit 1
}

echo "Ora avvia RiparaSoft con AVVIA-RIPARADESK.command e imposta username e password."
read -r -p "Premi Invio per chiudere..."
