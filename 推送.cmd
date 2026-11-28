@echo off
rem Push local main to GitHub using the token in secrets\gh-token.txt
rem Double-click this file after you change code.
chcp 65001 >nul
setlocal

set "DIR=%~dp0"
set "TOKENFILE=%DIR%secrets\gh-token.txt"

if not exist "%TOKENFILE%" (
  echo [X] Missing %TOKENFILE%
  echo     Put your GitHub token ^(ghp_...^) in that file, one line, nothing else.
  pause
  exit /b 1
)

where git >nul 2>nul
if errorlevel 1 set "PATH=%ProgramFiles%\Git\cmd;%LOCALAPPDATA%\Programs\Git\cmd;%PATH%"

echo [1/2] git status
git -C "%DIR%." status --short

echo [2/2] push origin main
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=(Get-Content -Raw '%TOKENFILE%').Trim(); if(-not $t){Write-Host '[X] token file is empty'; exit 1}; git -C '%DIR%' -c ('http.extraHeader=Authorization: Basic '+[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('Lysander014:'+$t))) push origin main"

if errorlevel 1 (
  echo.
  echo [X] Push failed. Common causes:
  echo     - token expired or revoked  ^(make a new one: github.com/settings/tokens^)
  echo     - token missing trailing chars when copied
  echo     - network to github.com blocked  ^(turn on your proxy^)
) else (
  echo.
  echo [OK] Remote is up to date.
)

echo.
pause
