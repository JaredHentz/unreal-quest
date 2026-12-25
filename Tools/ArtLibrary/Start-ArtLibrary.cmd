@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  for /f "delims=" %%D in ('powershell.exe -NoProfile -Command "Get-AppxPackage OpenAI.CodexPrimaryRuntime* | Sort-Object Version -Descending | Select-Object -First 1 -ExpandProperty InstallLocation"') do set "PATH=%%D\dependencies\node\bin;%PATH%"
)
node -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)"
if errorlevel 1 (
  echo Node.js 24 or later is required. See README.md.
  pause
  exit /b 1
)
if not exist node_modules\fastify\package.json (
  call pnpm.cmd install --frozen-lockfile
  if errorlevel 1 goto fail
)
if not exist dist\index.html (
  call pnpm.cmd run build
  if errorlevel 1 goto fail
)
node -e "fetch('http://127.0.0.1:3100/api/openapi.json').then(r=>r.json()).then(v=>process.exit(v.info.title==='Art Library'?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  if not "%~1"=="--no-open" start "" http://127.0.0.1:3100
  exit /b 0
)
if "%~1"=="--no-open" (
  node backend/server.ts
) else (
  node backend/server.ts --open
)
if not errorlevel 1 exit /b 0
:fail
echo Launch failed. Check the messages above and README.md.
pause
exit /b 1
