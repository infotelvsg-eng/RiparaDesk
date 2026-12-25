@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title RiparaSoft - Reset Password Amministratore

echo.
echo ====================================================================
echo   RiparaSoft - Reset credenziali amministratore locale
echo ====================================================================
echo.
echo ATTENZIONE: Chiudi prima la finestra del server RiparaSoft se e aperta.
echo Questa operazione azzera solo gli account operatori locali e NON cancella
echo riparazioni, clienti, ricambi, preventivi o appuntamenti.
echo.
pause

where node >nul 2>&1
if errorlevel 1 (
  echo [ERRORE] Node.js non trovato su questo PC.
  pause
  exit /b 1
)

call npx.cmd tsx server.ts --reset-admin
if errorlevel 1 (
  echo.
  echo [ERRORE] Reset non riuscito. Verifica di aver chiuso il server prima di riprovare.
  pause
  exit /b 1
)

echo.
echo Ora avvia RiparaSoft con AVVIA-RIPARADESK.bat e crea le tue credenziali.
echo.
pause
