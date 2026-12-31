@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto missing_node
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22 || (a===22 && b>=13) ? 0 : 1)"
if errorlevel 1 goto old_node
set "DB_MODE=memory"
set "LOCAL_CATALOG=demo"
if /i "%~1"=="empty" set "LOCAL_CATALOG=empty"
set "SAMPLE_TAGS="
if /i "%~1"=="tags" set "SAMPLE_TAGS=--sample-tags"
echo Starting Nadeuri local preview...
if exist ".env" (
  node --env-file=.env apps/api/src/server.js --local-accounts --auto-port --open %SAMPLE_TAGS%
) else (
  node apps/api/src/server.js --local-accounts --auto-port --open %SAMPLE_TAGS%
)
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" echo Startup failed with exit code %RESULT%. Please capture the error above.
pause
exit /b %RESULT%
:missing_node
echo Node.js not found. Install Node.js 22.13 or newer and reopen this window.
pause
exit /b 1
:old_node
echo Node.js 22.13 or newer is required. Current version:
node -v
pause
exit /b 1
