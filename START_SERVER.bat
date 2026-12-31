@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto missing_node
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22 || (a===22 && b>=13) ? 0 : 1)"
if errorlevel 1 goto old_node
if not exist ".env" goto missing_env
if not exist "node_modules\mysql2" call npm install --omit=dev --no-audit --no-fund
if not exist "node_modules\mysql2" goto missing_driver
set "DB_MODE=mysql"
if /i "%~1"=="admin" goto admin
echo Starting Nadeuri with MySQL...
node --env-file=.env apps/api/src/server.js --open
goto done
:admin
node --env-file=.env scripts/admin-create.js
:done
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" echo Stopped with exit code %RESULT%. Please capture the message above.
pause
exit /b %RESULT%
:missing_env
echo .env not found. Follow docs\mysql-setup.md first.
pause
exit /b 1
:missing_driver
echo mysql2 could not be installed. Check the internet connection and try again.
pause
exit /b 1
:missing_node
echo Node.js not found. Install Node.js 22.13 or newer and reopen this window.
pause
exit /b 1
:old_node
echo Node.js 22.13 or newer is required. Current version:
node -v
pause
exit /b 1
