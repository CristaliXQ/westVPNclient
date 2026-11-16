@echo off
chcp 65001 >nul
setlocal

REM West VPN Supervisor - checks service health every 60s
REM Restarts if port 10850 is not responding

set "CORE_DIR=%~dp0"
set "SCRIPT_DIR=%~dp0.."

REM Check if service is responding
curl -s --max-time 3 --noproxy '*' http://127.0.0.1:10850/status >nul 2>&1

if %ERRORLEVEL% NEQ 0 (
    echo [%DATE% %TIME%] Service not responding, restarting...
    cd /d "%CORE_DIR%"
    start "" pythonw.exe restart_helper.py
    echo [%DATE% %TIME%] Restart initiated
) else (
    REM Service is alive, no action needed
)
