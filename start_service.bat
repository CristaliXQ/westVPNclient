@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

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
if not defined PYW (
    where pyw.exe >nul 2>&1 && set "PYW=pyw.exe"
)
if not defined PYW (
    where python.exe >nul 2>&1 && for /f "delims=" %%P in ('where python.exe 2^>nul') do if not defined PYW set "PYW=%%~fP"
)
if not defined PYW set "PYW=pythonw.exe"

cd /d "%CORE%"
if /i "%PYW%"=="pyw.exe" (
    start "" /b pyw.exe -3 restart_helper.py
) else (
    start "" /b "%PYW%" restart_helper.py
)
endlocal
