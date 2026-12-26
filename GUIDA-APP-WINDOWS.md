# RiparaDesk — Guida App Windows (Setup.exe + Aggiornamenti Online)

Il progetto è configurato come applicazione desktop Windows nativa (Electron + NSIS Installer + `electron-updater`) con database SQLite integrato, server di rete locale (LAN) e rilevamento diretto di tutte le stampanti Windows.

## Dove vengono salvati i dati su Windows
Tutti i dati (`gestionale.db`, allegati, firme e backup) vengono salvati in:
`%APPDATA%\RiparaDesk\database`

Questa cartella è separata dalla cartella di installazione del programma: **gli aggiornamenti online e le reinstallazioni non cancellano mai le tue schede, i clienti o le impostazioni**.

---

## Opzione 1 (Consigliata): Compilazione automatica e aggiornamenti online con GitHub
1. Carica il progetto in un repository GitHub (pubblico o privato).
2. Aggiorna il numero di versione in `package.json` (es. `"version": "1.0.0"` → `"1.0.1"`).
3. Crea e invia un tag di rilascio:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
4. GitHub Actions (`.github/workflows/build-windows.yml`) compilerà automaticamente su Windows:
   - `RiparaDesk-Setup-1.0.0.exe` (installer Windows guidato in italiano)
   - `latest.yml` e `.blockmap` (file per gli aggiornamenti online automatici)
5. Scarica `RiparaDesk-Setup-1.0.0.exe` dalla pagina **Releases** di GitHub e installalo sui PC del laboratorio.
6. Ad ogni versione futura (es. `v1.0.1`), i PC già installati riceveranno automaticamente l'avviso in app per **scaricare e installare l'aggiornamento con un clic**.

---

## Opzione 2: Compilazione diretta su un PC Windows
Requisito: **Node.js 22 LTS** installato sul PC Windows.

**Modo più semplice (consigliato):**
1. Estrai tutto il progetto in una cartella semplice (es. `C:\RiparaDesk`).
2. Fai doppio clic su **`CREA-SETUP-WINDOWS.bat`** (evita automaticamente i blocchi di PowerShell, esegue `npm install` + `npm run dist:win` e apre la cartella `release\` con il file `RiparaDesk-Setup-1.0.0.exe` pronto).

**Oppure da Prompt dei comandi (`cmd`) o PowerShell:**
```powershell
npm install
npm run dist:win
```

Al termine troverai l'installer pronto in `release\RiparaDesk-Setup-1.0.0.exe`.

> **Nota PowerShell:** se PowerShell blocca `npm` con l'errore *"esecuzione di script disabilitata nel sistema"*, usa `CREA-SETUP-WINDOWS.bat` oppure il **Prompt dei comandi (cmd)** invece di PowerShell.

---

## Aggiornamenti su un tuo server HTTPS personalizzato (alternativa a GitHub)
In `electron-builder.yml` puoi sostituire la sezione `publish` con:
```yaml
publish:
  - provider: generic
    url: https://aggiornamenti.tuodominio.it/riparadesk/
```
e caricare in quella cartella HTTPS i file generati in `release/` (`RiparaDesk-Setup-*.exe`, `latest.yml`, `*.blockmap`).
