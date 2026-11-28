@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo   InspoCatcher - starting local server...
echo   (first run may take a minute to install dependencies)
echo.

rem 双击启动时 PATH 里可能没有 node，退回本机已知的运行时目录
where npm.cmd >nul 2>nul || set "PATH=C:\Users\Administrator\.ai-manager\runtimes\node\24.22.1;%PATH%"

if not exist node_modules (
  echo   [1/2] npm install ...
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 (
    echo   install failed. Check your network, then run again.
    pause
    exit /b 1
  )
)

echo   [2/2] opening http://localhost:3210 ...
start "" cmd /c "timeout /t 7 >nul & start http://localhost:3210"

call npm.cmd run dev

echo.
echo   server stopped.
pause
