@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

echo [West VPN] Установка на Windows...
set "ROOT=%~dp0"
set "CORE=%ROOT%core"
set "XPI=%ROOT%west-vpn-client.xpi"

if not exist "%CORE%\xraycore.exe" (
    echo [ERROR] Не найден %CORE%\xraycore.exe
    pause
    exit /b 1
)

set "PY_EXE="
set "PYW_EXE="
if exist "%ROOT%python\python.exe" (
    set "PY_EXE=%ROOT%python\python.exe"
    if exist "%ROOT%python\pythonw.exe" set "PYW_EXE=%ROOT%python\pythonw.exe"
)
if not defined PY_EXE (
    for /d %%D in ("%LocalAppData%\Programs\Python\Python3*" "C:\Program Files\Python3*" "C:\Python3*") do (
        if not defined PY_EXE if exist "%%~fD\python.exe" (
            set "PY_EXE=%%~fD\python.exe"
            if exist "%%~fD\pythonw.exe" set "PYW_EXE=%%~fD\pythonw.exe"
        )
    )
)
if not defined PY_EXE (
    where python.exe >nul 2>&1 && for /f "delims=" %%P in ('where python.exe 2^>nul') do (
        if not defined PY_EXE (
            echo "%%~fP" | findstr /I "WindowsApps" >nul || set "PY_EXE=%%~fP"
        )
    )
)
if not defined PY_EXE (
    echo [..] Python не найден. Пытаюсь установить через winget...
    where winget.exe >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        winget install -e --id Python.Python.3.12 --silent --accept-package-agreements --accept-source-agreements
        for /d %%D in ("%LocalAppData%\Programs\Python\Python3*" "C:\Program Files\Python3*") do (
            if not defined PY_EXE if exist "%%~fD\python.exe" (
                set "PY_EXE=%%~fD\python.exe"
                if exist "%%~fD\pythonw.exe" set "PYW_EXE=%%~fD\pythonw.exe"
            )
        )
    )
)
if not defined PY_EXE (
    echo [..] Скачиваю портативный Python 3.11.9 embeddable в %ROOT%python\ ...
    powershell -NoProfile -Command "$zip = Join-Path $env:TEMP 'west_py_embed.zip'; Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.11.9/python-3.11.9-embed-amd64.zip' -OutFile $zip -UseBasicParsing; Expand-Archive -Path $zip -DestinationPath '%ROOT%python' -Force; Remove-Item $zip -Force"
    if exist "%ROOT%python\python.exe" (
        set "PY_EXE=%ROOT%python\python.exe"
        set "PYW_EXE=%ROOT%python\pythonw.exe"
    )
)
if not defined PY_EXE (
    echo [ERROR] Не удалось найти или установить Python 3. Установите Python 3 вручную и повторите setup.bat
    pause
    exit /b 1
)
if not defined PYW_EXE set "PYW_EXE=%PY_EXE%"
echo [OK] Python: %PY_EXE%

"%PY_EXE%" -c "import psutil" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    "%PY_EXE%" -m pip install --quiet psutil >nul 2>&1
)

echo [..] Настройка профилей LibreWolf / Firefox / Zen / Floorp...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$xpi = '%XPI%';" ^
  "$roots = @(" ^
  "  (Join-Path $env:APPDATA 'librewolf\Profiles')," ^
  "  (Join-Path $env:APPDATA 'Mozilla\Firefox\Profiles')," ^
  "  (Join-Path $env:APPDATA 'zen\Profiles')," ^
  "  (Join-Path $env:APPDATA 'Floorp\Profiles')" ^
  ");" ^
  "$count = 0;" ^
  "foreach ($r in $roots) {" ^
  "  if (-not (Test-Path $r)) { continue };" ^
  "  Get-ChildItem -Path $r -Directory | ForEach-Object {" ^
  "    $p = $_.FullName;" ^
  "    $extDir = Join-Path $p 'extensions';" ^
  "    New-Item -ItemType Directory -Force -Path $extDir | Out-Null;" ^
  "    if (Test-Path $xpi) {" ^
  "      $dst = Join-Path $extDir 'west-vpn-client@wild.local.xpi';" ^
  "      try { Copy-Item -Path $xpi -Destination $dst -Force -ErrorAction Stop; Write-Host ('[OK] XPI установлен -> ' + $p) } catch { $st = Join-Path $extDir 'staged'; New-Item -ItemType Directory -Force -Path $st | Out-Null; Copy-Item -Path $xpi -Destination (Join-Path $st 'west-vpn-client@wild.local.xpi') -Force; Write-Host ('[OK] XPI поставлен в очередь (перезапустите браузер) -> ' + $p) };" ^
  "      $count++" ^
  "    }" ^
  "    $ujs = Join-Path $p 'user.js';" ^
  "    $lines = @();" ^
  "    if (Test-Path $ujs) {" ^
  "      $bak = Join-Path $env:TEMP ('west_userjs_bak_' + [guid]::NewGuid().ToString('N').Substring(0,8) + '.js');" ^
  "      Copy-Item $ujs $bak -Force;" ^
  "      $lines = Get-Content $ujs -Encoding UTF8 | Where-Object { $_ -notmatch 'network\.proxy\.type' -and $_ -notmatch 'xpinstall\.signatures\.required' -and $_ -notmatch 'network\.proxy\.socks_remote_dns' }" ^
  "    }" ^
  "    $lines += 'user_pref(\"xpinstall.signatures.required\", false);';" ^
  "    $lines += 'user_pref(\"network.proxy.socks_remote_dns\", true);';" ^
  "    $utf8NoBom = New-Object System.Text.UTF8Encoding($false);" ^
  "    [System.IO.File]::WriteAllLines($ujs, $lines, $utf8NoBom);" ^
  "  }" ^
  "}" ^
  "if ($count -eq 0) { Write-Host '[INFO] Профили LibreWolf/Firefox не найдены. Для Chrome/Edge/Brave загрузите папку в chrome://extensions.' }"

echo [..] Установка автозапуска службы...
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
powershell -NoProfile -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$s = $ws.CreateShortcut('%STARTUP%\West VPN Core.lnk');" ^
  "$s.TargetPath = 'C:\Windows\System32\wscript.exe';" ^
  "$s.Arguments = '\"%ROOT%start_service.vbs\"';" ^
  "$s.WorkingDirectory = '%ROOT%';" ^
  "$s.WindowStyle = 7;" ^
  "$s.Save()" >nul 2>&1

schtasks /Create /TN "West VPN Supervisor" /TR "\"%CORE%\watchdog.bat\"" /SC MINUTE /MO 1 /F /RU "%USERNAME%" >nul 2>&1

echo [..] Запуск службы West Service...
cd /d "%CORE%"
start "" /b "%PYW_EXE%" restart_helper.py

set /a "WTRIES=0"
:wait_svc
set /a "WTRIES+=1"
ping -n 3 127.0.0.1 >nul 2>&1
for /f "delims=" %%c in ('curl.exe -s -o NUL --max-time 3 --noproxy "*" -w "%%{http_code}" http://127.0.0.1:10850/status 2^>nul') do set "WCODE=%%c"
if "%WCODE%"=="200" (
    echo [OK] Служба West Service запущена на http://127.0.0.1:10850
    goto :done_setup
)
if !WTRIES! LSS 8 goto :wait_svc
echo [WARN] Служба ещё запускается. Проверьте позже через WestVPN.bat status

:done_setup
echo.
echo [ГОТОВО] Откройте LibreWolf/Firefox и вставьте ссылку на подписку (или ключи) прямо в окне расширения West Client.
echo Для Chrome / Brave / Edge / Cent: chrome://extensions -^> Режим разработчика -^> Загрузить распакованное -^> %ROOT%
pause
endlocal
