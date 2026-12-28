@echo off
REM Abre el dashboard FATBOY (precios, stock y fotos) en Chrome, en una ventana normal.
REM Abre en los pedidos; para precios y stock pide el PIN. Los cambios se guardan en menu-datos.js, en esta misma carpeta.
set "DASH=%~dp0dashboard.html"
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" for /f "tokens=2,*" %%a in ('reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul ^| find "REG_SZ"') do set "CHROME=%%b"
if not exist "%CHROME%" for /f "tokens=2,*" %%a in ('reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve 2^>nul ^| find "REG_SZ"') do set "CHROME=%%b"
if exist "%CHROME%" (
  start "" "%CHROME%" --new-window --user-data-dir="%LocalAppData%\FatboyDashboard" "%DASH%"
) else (
  echo No se encontro Google Chrome en esta PC.
  echo Instalalo desde google.com/chrome y volve a abrir este archivo.
  pause
)
