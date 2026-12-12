@echo off
REM Abre el dashboard FATBOY (precios, stock y fotos) en Chrome, en una ventana normal.
REM Pide el PIN. Los cambios se guardan en menu-datos.js, en esta misma carpeta.
set "DASH=%~dp0dashboard.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" --new-window --user-data-dir="%LocalAppData%\FatboyDashboard" "%DASH%"
) else (
  start "" "%DASH%"
)
