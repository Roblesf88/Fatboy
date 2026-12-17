@echo off
REM Abre la pantalla de pedidos FATBOY (EN ESPERA / PARA RETIRAR + imagenes)
REM a pantalla completa en Chrome. Para salir: Alt+F4.
REM Si la pantalla es un segundo monitor o un televisor a la DERECHA del monitor
REM principal, cambiar la linea de POSICION por:  set "POSICION=--window-position=1920,0"
set "POSICION="
set "PANTALLA=%~dp0pantalla.html"
REM Si la carpeta es de otra PC con servidor-fatboy.bat abierto, se usa ese servidor.
set "SERVIDOR="
if exist "%~dp0servidor.txt" set /p SERVIDOR=<"%~dp0servidor.txt"
if defined SERVIDOR if /i not "%SERVIDOR%"=="%COMPUTERNAME%" set "PANTALLA=http://%SERVIDOR%:8080/pantalla.html"
echo Abriendo: %PANTALLA%
if not defined SERVIDOR echo (No hay servidor.txt en esta carpeta: se abre como archivo, sin servidor.)
timeout /t 3 >nul
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" for /f "tokens=2,*" %%a in ('reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul ^| find "REG_SZ"') do set "CHROME=%%b"
if not exist "%CHROME%" for /f "tokens=2,*" %%a in ('reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul ^| find "REG_SZ"') do set "CHROME=%%b"
if exist "%CHROME%" (
  start "" "%CHROME%" --kiosk %POSICION% --autoplay-policy=no-user-gesture-required --noerrdialogs --disable-pinch --overscroll-history-navigation=0 --user-data-dir="%LocalAppData%\FatboyPantalla" "%PANTALLA%"
) else (
  echo No se encontro Google Chrome en esta PC.
  echo Instalalo desde google.com/chrome y volve a abrir este archivo.
  pause
)
