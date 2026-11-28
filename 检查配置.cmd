@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  set "NODE=C:\Users\Administrator\.ai-manager\runtimes\node\24.22.1\node.exe"
) else (
  set "NODE=node"
)
"%NODE%" check-config.mjs
echo.
pause
