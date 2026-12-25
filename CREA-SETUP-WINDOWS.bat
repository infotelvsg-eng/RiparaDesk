@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ============================================================
echo   RiparaDesk - Generazione Installer Windows (Setup.exe)
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRORE] Node.js non trovato su questo PC.
  echo Scarica e installa Node.js 22 LTS da: https://nodejs.org/
  echo Poi riavvia il PC ed esegui nuovamente questo file.
  echo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo Node.js rilevato: %NODE_VER%
echo.

echo [1/2] Installazione dipendenze (npm install)...
call npm install
if errorlevel 1 (
  echo.
  echo [ERRORE] "npm install" non e' andato a buon fine.
  echo Controlla il messaggio di errore qui sopra e verifica la connessione Internet.
  echo.
  pause
  exit /b 1
)

echo.
echo [2/2] Creazione del file di setup Windows (npm run dist:win)...
call npm run dist:win
if errorlevel 1 (
  echo.
  echo [ERRORE] La creazione dell'installer non e' andata a buon fine.
  echo Se compare un errore di antivirus o permessi, prova a cliccare destro su questo file
  echo e selezionare "Esegui come amministratore".
  echo.
  pause
  exit /b 1
)

set FOUND_SETUP=
for %%f in ("release\RiparaDesk-Setup-*.exe") do set FOUND_SETUP=%%~ff

if not defined FOUND_SETUP (
  echo.
  echo [ERRORE] Build terminata ma nessun file RiparaDesk-Setup-*.exe trovato nella cartella release\.
  echo.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   COMPLETATO! Installer creato con successo:
echo   %FOUND_SETUP%
echo ============================================================
echo.
explorer.exe /select,"%FOUND_SETUP%"
pause
exit /b 0
