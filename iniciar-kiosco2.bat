@echo off
REM Abre el kiosco FATBOY B a pantalla completa en Chrome.
REM Los tickets se imprimen directo en la impresora predeterminada de Windows.
REM Para salir: Alt+F4.
set "KIOSCO=%~dp0kiosco2.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" --kiosk --kiosk-printing --autoplay-policy=no-user-gesture-required --noerrdialogs --disable-pinch --overscroll-history-navigation=0 --user-data-dir="%LocalAppData%\FatboyKioscoB" "%KIOSCO%"
) else (
  start "" "%KIOSCO%"
)
