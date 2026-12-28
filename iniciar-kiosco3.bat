@echo off
REM Abre el kiosco FATBOY C a pantalla completa en Chrome.
REM Los tickets se imprimen directo en la impresora predeterminada de Windows.
REM Para salir: Alt+F4.
set "KIOSCO=%~dp0kiosco3.html"
REM Si la carpeta es de otra PC con servidor-fatboy.bat abierto, se usa ese servidor.
set "SERVIDOR="
if exist "%~dp0servidor.txt" set /p SERVIDOR=<"%~dp0servidor.txt"
if defined SERVIDOR if /i not "%SERVIDOR%"=="%COMPUTERNAME%" set "KIOSCO=http://%SERVIDOR%:8080/kiosco3.html"
REM Si el kiosco C esta publicado en internet (configurar-web.bat), se abre esa pagina.
set "PAGINA="
if exist "%~dp0web-url.txt" set /p PAGINA=<"%~dp0web-url.txt"
if defined PAGINA set "KIOSCO=%PAGINA%"
echo Abriendo: %KIOSCO%
if not defined PAGINA if not defined SERVIDOR echo (No hay servidor.txt en esta carpeta: se abre como archivo, sin servidor.)
timeout /t 3 >nul
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" for /f "tokens=2,*" %%a in ('reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul ^| find "REG_SZ"') do set "CHROME=%%b"
if not exist "%CHROME%" for /f "tokens=2,*" %%a in ('reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul ^| find "REG_SZ"') do set "CHROME=%%b"
if exist "%CHROME%" (
  start "" "%CHROME%" --kiosk --kiosk-printing --autoplay-policy=no-user-gesture-required --noerrdialogs --disable-pinch --overscroll-history-navigation=0 --user-data-dir="%LocalAppData%\FatboyKioscoC" "%KIOSCO%"
) else (
  echo No se encontro Google Chrome en esta PC.
  echo Instalalo desde google.com/chrome y volve a abrir este archivo.
  pause
)
