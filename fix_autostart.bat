@echo off
chcp 65001 >nul
echo [West VPN] Fixing autostart shortcut...

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "SCRIPT_DIR=%~dp0"
set "VBS_PATH=%SCRIPT_DIR%start_service.vbs"

if not exist "%VBS_PATH%" (
    echo ERROR: start_service.vbs not found in %SCRIPT_DIR%
    pause
    exit /b 1
)

echo Creating: %STARTUP%\West VPN Core.lnk
echo   Target: C:\Windows\System32\wscript.exe
echo   Args: "%VBS_PATH%"

powershell -NoProfile -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$s = $ws.CreateShortcut('%STARTUP%\West VPN Core.lnk');" ^
  "$s.TargetPath = 'C:\Windows\System32\wscript.exe';" ^
  "$s.Arguments = '\"%VBS_PATH%\"';" ^
  "$s.WorkingDirectory = '%SCRIPT_DIR%';" ^
  "$s.WindowStyle = 7;" ^
  "$s.Save()"

if exist "%STARTUP%\West VPN Core.lnk" (
    echo OK: Shortcut created
) else (
    echo ERROR: Failed to create shortcut
    pause
    exit /b 1
)

echo.
echo Starting service now...
cd /d "%SCRIPT_DIR%core"
start "" pythonw.exe restart_helper.py
timeout /t 5 /nobreak >nul
echo Done.
