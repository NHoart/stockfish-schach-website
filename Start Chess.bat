@echo off
setlocal
cd /d "%~dp0"
title Schach gegen Stockfish

echo.
echo   Starte lokalen Schach-Server (ohne Python, ohne Installation) ...
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"

if errorlevel 1 (
  echo.
  echo   Der Server konnte nicht gestartet werden.
  echo   Bitte die Meldung oben lesen und das Fenster mit einer Taste schliessen.
  echo.
  pause
)

endlocal
