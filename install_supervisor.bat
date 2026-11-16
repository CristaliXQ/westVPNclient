@echo off
chcp 65001 >nul
echo [West VPN] Installing supervisor task...

set "SCRIPT_DIR=%~dp0"
set "WATCHDOG=%SCRIPT_DIR%core\watchdog.bat"

if not exist "%WATCHDOG%" (
    echo ERROR: watchdog.bat not found
    pause
    exit /b 1
)

echo Creating scheduled task: West VPN Supervisor
echo   Runs every 1 minute
echo   Executes: %WATCHDOG%

schtasks /Create /TN "West VPN Supervisor" /TR "\"%WATCHDOG%\"" /SC MINUTE /MO 1 /F /RU "%USERNAME%"

if %ERRORLEVEL% EQU 0 (
    echo OK: Supervisor task created
    echo.
    echo To uninstall: run uninstall_autostart.bat
) else (
    echo ERROR: Failed to create task
    echo Try running as Administrator
    pause
    exit /b 1
)
