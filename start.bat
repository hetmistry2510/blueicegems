@echo off
setlocal
cd /d "%~dp0."

echo Starting Gateway of Diamonds...
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

if not exist "backend\node_modules\" (
  echo Installing backend packages...
  pushd "%~dp0backend"
  call npm install
  if errorlevel 1 (
    popd
    echo Backend install failed.
    pause
    exit /b 1
  )
  popd
)

call "%~dp0stop.bat" quiet
ping 127.0.0.1 -n 2 >nul

echo Starting the API...
start "Gateway Backend" /D "%~dp0backend" cmd /k "title Gateway Backend & npm run dev"

echo Starting the site...
where python >nul 2>&1
if not errorlevel 1 (
  start "Gateway Frontend" /D "%~dp0." cmd /k "title Gateway Frontend & python -m http.server 8123"
  goto :waitapi
)
where py >nul 2>&1
if not errorlevel 1 (
  start "Gateway Frontend" /D "%~dp0." cmd /k "title Gateway Frontend & py -3 -m http.server 8123"
  goto :waitapi
)
start "Gateway Frontend" /D "%~dp0." cmd /k "title Gateway Frontend & npx --yes serve -p 8123 --no-clipboard ."

:waitapi
echo Waiting for the site...
set TRIES=0
:waitloop
set /a TRIES+=1
curl.exe -sf http://127.0.0.1:8080/health >nul 2>&1
if errorlevel 1 goto :waitmore
curl.exe -sf -o nul http://127.0.0.1:8123/index.html
if not errorlevel 1 goto :open
:waitmore
if %TRIES% GEQ 30 goto :open
ping 127.0.0.1 -n 2 >nul
goto :waitloop

:open
echo.
echo Site:  http://localhost:8123
echo API:   http://localhost:8080
echo.
echo Leave the two server windows open. Use stop.bat to shut them down.
start "" http://localhost:8123
exit /b 0
