@echo off
chcp 65001 >nul
echo [West VPN] Removing autostart...

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"

if exist "%STARTUP%\West VPN Core.lnk" (
    del "%STARTUP%\West VPN Core.lnk"
    echo Removed startup shortcut
) else (
    echo Startup shortcut not found
)

echo Removing supervisor task...
schtasks /Delete /TN "West VPN Supervisor" /F >nul 2>&1

if %ERRORLEVEL% EQU 0 (
    echo Removed supervisor task
) else (
    echo Supervisor task not found or already removed
)

echo.
echo West VPN autostart removed.
pause
