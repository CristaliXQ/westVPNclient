@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

set "CORE_DIR=%~dp0"
set "ROOT_DIR=%CORE_DIR%..\"

set "CODE="
for /f "delims=" %%c in ('curl.exe -s -o NUL --max-time 15 -x socks5h://127.0.0.1:55551 -w "%%{http_code}" https://www.google.com/generate_204 2^>nul') do set "CODE=%%c"
if "%CODE%"=="204" (
    echo [%DATE% %TIME%] ok code=%CODE%
    endlocal
    exit /b 0
)

set "SVC="
for /f "delims=" %%c in ('curl.exe -s -o NUL --max-time 4 --noproxy "*" -w "%%{http_code}" http://127.0.0.1:10850/status 2^>nul') do set "SVC=%%c"
if "%SVC%"=="200" (
    ping -n 12 127.0.0.1 >nul 2>&1
    set "CODE="
    for /f "delims=" %%c in ('curl.exe -s -o NUL --max-time 15 -x socks5h://127.0.0.1:55551 -w "%%{http_code}" https://www.google.com/generate_204 2^>nul') do set "CODE=%%c"
    if "%CODE%"=="204" (
        echo [%DATE% %TIME%] ok after internal recovery code=%CODE%
        endlocal
        exit /b 0
    )
    set "RECOVERING="
    for /f "delims=" %%f in ('curl.exe -s --max-time 3 --noproxy "*" http://127.0.0.1:10850/status 2^>nul ^| findstr /C:"\"failoverActive\": true" /C:"\"failoverActive\":true"') do set "RECOVERING=1"
    if defined RECOVERING (
        echo [%DATE% %TIME%] failover in progress - skip forced restart
        endlocal
        exit /b 0
    )
)

echo [%DATE% %TIME%] tunnel dead ^(svc=%SVC% code=%CODE%^) - restarting west core
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*active_config.json*' -or $_.CommandLine -like '*west_service.py*' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} }" >nul 2>&1
ping -n 4 127.0.0.1 >nul 2>&1

set "PYW="
if exist "%ROOT_DIR%python\pythonw.exe" set "PYW=%ROOT_DIR%python\pythonw.exe"
if not defined PYW (
    for /d %%D in ("%LocalAppData%\Programs\Python\Python3*" "C:\Program Files\Python3*" "C:\Python3*") do (
        if not defined PYW if exist "%%~fD\pythonw.exe" set "PYW=%%~fD\pythonw.exe"
    )
)
if not defined PYW (
    where pythonw.exe >nul 2>&1 && for /f "delims=" %%P in ('where pythonw.exe 2^>nul') do if not defined PYW set "PYW=%%~fP"
)
if not defined PYW set "PYW=pythonw.exe"

cd /d "%CORE_DIR%"
start "" /b "!PYW!" restart_helper.py
ping -n 18 127.0.0.1 >nul 2>&1
set "CODE="
for /f "delims=" %%c in ('curl.exe -s -o NUL --max-time 15 -x socks5h://127.0.0.1:55551 -w "%%{http_code}" https://www.google.com/generate_204 2^>nul') do set "CODE=%%c"
echo [%DATE% %TIME%] after restart code=%CODE%

endlocal
exit /b 0
