@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title RiparaDesk - Aggiornamento e Avvio LAN

echo.
echo ====================================================================
echo   Aggiornamento e Avvio RiparaDesk (LAN)
echo ====================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERRORE] Node.js non trovato. Installa Node.js LTS da https://nodejs.org
  pause
  exit /b 1
)

echo [1/2] Aggiornamento pacchetti...
call npm.cmd install
if errorlevel 1 (
  echo [ERRORE] Installazione non riuscita.
  pause
  exit /b 1
)

echo [2/2] Ricompilazione gestionale...
call npm.cmd run build
if errorlevel 1 (
  echo [ERRORE] Compilazione non riuscita.
  pause
  exit /b 1
)

echo Avvio server RiparaDesk...
call npx.cmd tsx server.ts --prod --open

echo.
echo Il server RiparaDesk e stato chiuso.
pause
