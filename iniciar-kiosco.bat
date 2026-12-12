@echo off
REM Abre el kiosco FATBOY a pantalla completa en Chrome.
REM Para salir: Alt+F4.
set "KIOSCO=%~dp0kiosco.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" --kiosk --noerrdialogs --disable-pinch --overscroll-history-navigation=0 --user-data-dir="%LocalAppData%\FatboyKiosco" "%KIOSCO%"
) else (
  start "" "%KIOSCO%"
)
