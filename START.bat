@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 20 or newer to run SONAR.
  pause
  exit /b 1
)
if "%SONAR_SETUP%"=="1" goto mongo
if exist "server\.env" goto mongo
if defined MONGODB_URI goto mongo
node local.cjs --open
goto done
:mongo
cd server
if not exist "node_modules\mongoose\package.json" (
  echo Installing SONAR server packages...
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
set "SONAR_OPEN=1"
node src\server.js
:done
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
