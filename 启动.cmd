@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo   InspoCatcher - starting local server...
echo   (first run may take a minute to install dependencies)
echo.

if not exist node_modules (
  echo   [1/2] npm install ...
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 (
    echo   install failed. Check your network, then run again.
    pause
    exit /b 1
  )
)

echo   [2/2] opening http://localhost:3000 ...
start "" cmd /c "timeout /t 7 >nul & start http://localhost:3000"

call npm.cmd run dev

echo.
echo   server stopped.
pause
