@echo off
REM Abre la pantalla de pedidos FATBOY (EN ESPERA / PARA RETIRAR + imagenes)
REM a pantalla completa en Chrome. Para salir: Alt+F4.
REM Si la pantalla es un segundo monitor o un televisor a la DERECHA del monitor
REM principal, cambiar la linea de POSICION por:  set "POSICION=--window-position=1920,0"
set "POSICION="
set "PANTALLA=%~dp0pantalla.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" --kiosk %POSICION% --autoplay-policy=no-user-gesture-required --noerrdialogs --disable-pinch --overscroll-history-navigation=0 --user-data-dir="%LocalAppData%\FatboyPantalla" "%PANTALLA%"
) else (
  start "" "%PANTALLA%"
)
