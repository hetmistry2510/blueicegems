@echo off
setlocal
title Stop Aurum ERP

echo ======================================================
echo             Stopping Aurum ERP Servers
echo ======================================================
echo.

echo [INFO] Stopping processes listening on ports 8080 and 8123...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8080,8123 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id `$_.OwningProcess -Force -ErrorAction SilentlyContinue }; exit 0" >nul 2>&1

echo [INFO] Closing server console windows if open...
taskkill /fi "WINDOWTITLE eq Aurum ERP - Backend (Port 8080)*" /f >nul 2>&1
taskkill /fi "WINDOWTITLE eq Aurum ERP - Frontend (Port 8123)*" /f >nul 2>&1

echo.
echo ======================================================
echo           All Aurum ERP servers stopped!
echo ======================================================
echo.
ping 127.0.0.1 -n 3 >nul
exit /b 0
