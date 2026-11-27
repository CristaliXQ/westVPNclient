@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title West VPN - core control

set "ROOT=%~dp0"
set "CORE=%ROOT%core"
set "PYW="
if exist "%ROOT%python\pythonw.exe" set "PYW=%ROOT%python\pythonw.exe"
if not defined PYW (
    for /d %%D in ("%LocalAppData%\Programs\Python\Python3*" "C:\Program Files\Python3*" "C:\Python3*") do (
        if not defined PYW if exist "%%~fD\pythonw.exe" set "PYW=%%~fD\pythonw.exe"
    )
)
if not defined PYW (
    where pythonw.exe >nul 2>&1 && for /f "delims=" %%P in ('where pythonw.exe 2^>nul') do if not defined PYW set "PYW=%%~fP"
)
if not defined PYW set "PYW=pythonw.exe"

set "SOCKS=socks5h://127.0.0.1:55551"
set "MODE=%~1"
if "%MODE%"=="" set "MODE=ensure"

if /i "%MODE%"=="status" goto :status
if /i "%MODE%"=="stop" goto :stop
if /i "%MODE%"=="restart" goto :repair
if /i "%MODE%"=="watch" goto :watch
if /i "%MODE%"=="ensure" goto :ensure
echo usage: WestVPN.bat [ensure^|watch^|restart^|stop^|status]
exit /b 2

:probe
set "CODE="
for /f "delims=" %%c in ('curl.exe -s -o NUL --max-time 12 -x %SOCKS% -w "%%{http_code}" https://www.google.com/generate_204 2^>nul') do set "CODE=%%c"
exit /b 0

:svc
set "SVC="
for /f "delims=" %%c in ('curl.exe -s -o NUL --max-time 4 --noproxy "*" -w "%%{http_code}" http://127.0.0.1:10850/status 2^>nul') do set "SVC=%%c"
exit /b 0

:killstale
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*active_config.json*' -or $_.CommandLine -like '*west_service.py*' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} }" >nul 2>&1
exit /b 0

:startcore
start "" /b "%PYW%" "%CORE%\restart_helper.py"
exit /b 0

:sleep3
ping -n 4 127.0.0.1 >nul 2>&1
exit /b 0

:sleep60
ping -n 61 127.0.0.1 >nul 2>&1
exit /b 0

:verify
call :svc
call :probe
exit /b 0

:ensure
call :verify
if "%CODE%"=="204" (
    echo [OK] tunnel alive  service=%SVC% socks=%CODE%
    exit /b 0
)
echo [..] tunnel dead  service=%SVC% socks=%CODE%  - restarting core
call :repair
exit /b %ERRORLEVEL%

:repair
call :killstale
call :sleep3
call :startcore
set /a "TRIES=0"
:repair_wait
set /a "TRIES+=1"
call :sleep3
call :verify
if "%CODE%"=="204" (
    echo [OK] tunnel restored after !TRIES! checks  service=%SVC% socks=%CODE%
    exit /b 0
)
if !TRIES! LSS 12 goto :repair_wait
echo [FAIL] core did not come up. service=%SVC% socks=%CODE%
echo        check core\crash.log and run: "%~f0" status
exit /b 1

:watch
echo [watch] checking every 60s - Ctrl+C to stop
:watch_loop
call :verify
if not "%CODE%"=="204" (
    echo [%DATE% %TIME%] tunnel dead service=%SVC% socks=%CODE% - repairing
    call :repair
) else (
    echo [%DATE% %TIME%] ok service=%SVC% socks=%CODE%
)
call :sleep60
goto :watch_loop

:status
call :verify
echo service http://127.0.0.1:10850/status -^> %SVC%
echo socks   %SOCKS% -^> google generate_204 = %CODE%
if not "%CODE%"=="204" (echo state: BROKEN) else (echo state: OK)
exit /b 0

:stop
call :killstale
echo [OK] west core stopped
exit /b 0
