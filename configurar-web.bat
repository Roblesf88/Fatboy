@echo off
REM Conecta la notebook con el kiosco C publicado en internet. Se corre una sola vez.
title Kiosco FATBOY por internet
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\configurar-web.ps1"
pause
