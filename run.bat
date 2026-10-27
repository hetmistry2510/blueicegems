@echo off
setlocal enabledelayedexpansion
title Aurum ERP Launcher

:: Always run from the project root directory
cd /d "%~dp0"

echo ======================================================
echo             Starting Aurum ERP Project
echo ======================================================
echo.

:: 1. Check for Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in your PATH!
    echo Please install Node.js from https://nodejs.org/ and try again.
    echo.
    pause
    exit /b 1
)

:: 2. Check backend configuration (.env)
if not exist "backend\.env" (
    if exist ".env" (
        echo [INFO] Copying root .env to backend\.env...
        copy /y ".env" "backend\.env" >nul
    ) else if exist "backend\.env.example" (
        echo [WARNING] backend\.env not found! Copying from backend\.env.example...
        copy /y "backend\.env.example" "backend\.env" >nul
        echo [NOTE] Remember to update your Supabase/Spaces keys in backend\.env if needed.
    )
)

:: 3. Check backend dependencies (node_modules)
if not exist "backend\node_modules" (
    echo [INFO] Backend dependencies not found. Installing packages with npm...
    cd backend
    call npm install
    cd /d "%~dp0"
    if %errorlevel% neq 0 (
        echo [ERROR] Failed to install backend dependencies!
        pause
        exit /b 1
    )
)

:: 4. Clean up any existing processes on ports 8080 & 8123
echo [INFO] Checking ports 8080 and 8123...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8080,8123 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id `$_.OwningProcess -Force -ErrorAction SilentlyContinue }; exit 0" >nul 2>&1

:: 5. Determine frontend server command (Python or Node npx fallback)
set FRONTEND_CMD=
where python >nul 2>nul
if %errorlevel% equ 0 (
    set "FRONTEND_CMD=python -m http.server 8123"
) else (
    where npx >nul 2>nul
    if %errorlevel% equ 0 (
        set "FRONTEND_CMD=npx --yes serve -p 8123 ."
    )
)

if "%FRONTEND_CMD%"=="" (
    echo [ERROR] Neither Python nor npx was found to serve the frontend!
    echo Please ensure Python or Node.js is installed.
    pause
    exit /b 1
)

:: 6. Launch Backend in separate window
echo [INFO] Launching Backend API on http://localhost:8080 ...
start "Aurum ERP - Backend (Port 8080)" cmd /k "title Aurum ERP - Backend (Port 8080) && cd /d ""%~dp0backend"" && npm run dev"

:: 7. Launch Frontend in separate window
echo [INFO] Launching Frontend Server on http://localhost:8123 ...
start "Aurum ERP - Frontend (Port 8123)" cmd /k "title Aurum ERP - Frontend (Port 8123) && cd /d ""%~dp0"" && %FRONTEND_CMD%"

:: 8. Wait 3 seconds for services to initialize
echo [INFO] Waiting for servers to initialize...
ping 127.0.0.1 -n 4 >nul

:: 9. Open default browser
echo [INFO] Opening browser at http://localhost:8123 ...
start http://localhost:8123

echo.
echo ======================================================
echo              Aurum ERP is Now Running!
echo ======================================================
echo   Frontend App:   http://localhost:8123
echo   Backend API:    http://localhost:8080
echo   Health Check:   http://localhost:8080/health
echo ======================================================
echo.
echo Leave the server windows open while working.
echo.

:MENU
echo Options:
echo   [1] Reopen Frontend in browser (http://localhost:8123)
echo   [2] Open API Health Check (http://localhost:8080/health)
echo   [3] Stop all servers and exit
echo   [4] Close this launcher window (keeps servers running)
echo.
set /p choice="Enter choice [1-4]: "

if "%choice%"=="1" (
    start http://localhost:8123
    goto MENU
)
if "%choice%"=="2" (
    start http://localhost:8080/health
    goto MENU
)
if "%choice%"=="3" (
    call "%~dp0stop.bat"
    exit /b 0
)
if "%choice%"=="4" (
    exit /b 0
)

echo Invalid choice, please try again.
goto MENU
