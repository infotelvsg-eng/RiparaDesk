@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title RiparaDesk - Server LAN Negozio

echo.
echo ====================================================================
echo   Avvio RiparaDesk in rete locale (LAN)
echo ====================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERRORE] Node.js non trovato su questo PC.
  echo.
  echo 1. Scarica e installa Node.js LTS da: https://nodejs.org
  echo 2. Al termine dell'installazione riavvia questo file con doppio clic.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Prima configurazione: installazione componenti in corso...
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo [ERRORE] Installazione dipendenze non riuscita. Verifica la connessione Internet.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo Preparazione versione ottimizzata del gestionale...
  call npm.cmd run build
  if errorlevel 1 (
    echo.
    echo [ERRORE] Compilazione non riuscita.
    pause
    exit /b 1
  )
)

echo Avvio server in corso...
call npx.cmd tsx server.ts --prod --open

echo.
echo Il server RiparaDesk e stato chiuso.
pause
