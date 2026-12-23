@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 20 or newer to run SONAR.
  pause
  exit /b 1
)
set "SONAR_ADMIN=1"
if exist "server\.env" goto start
if defined MONGODB_URI goto start
node admin-setup.cjs
if errorlevel 1 (
  pause
  exit /b 1
)
:start
call START.bat
