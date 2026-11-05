@echo off
setlocal
cd /d "%~dp0."

if /I not "%~1"=="quiet" echo Stopping Gateway of Diamonds...

taskkill /F /T /FI "WINDOWTITLE eq Gateway Backend*" >nul 2>&1
taskkill /F /T /FI "WINDOWTITLE eq Gateway Frontend*" >nul 2>&1
taskkill /F /T /FI "WINDOWTITLE eq Aurum ERP - Backend*" >nul 2>&1
taskkill /F /T /FI "WINDOWTITLE eq Aurum ERP - Frontend*" >nul 2>&1
taskkill /F /T /FI "WINDOWTITLE eq Aurum ERP Launcher*" >nul 2>&1

call :killport 8080
call :killport 8123

if /I not "%~1"=="quiet" (
  echo Stopped.
  pause
)
exit /b 0

:killport
for /f "tokens=5" %%P in ('netstat -ano ^| find ":%~1 " ^| find "LISTENING"') do call :killtree %%P
exit /b 0

:killtree
powershell -NoProfile -Command "$names=@('cmd.exe','node.exe','python.exe','py.exe'); $cur=Get-CimInstance Win32_Process -Filter 'ProcessId=%~1' -ErrorAction SilentlyContinue; while ($cur) { $parent=Get-CimInstance Win32_Process -Filter ('ProcessId='+$cur.ParentProcessId) -ErrorAction SilentlyContinue; if (-not $parent -or $names -notcontains $parent.Name) { break }; $cur=$parent }; if ($cur) { taskkill /F /T /PID $cur.ProcessId | Out-Null }"
exit /b 0
