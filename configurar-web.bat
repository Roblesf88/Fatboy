@echo off
REM Conecta esta sucursal con la tienda online. Se corre una vez en cada sucursal.
title Tienda online FATBOY
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\configurar-web.ps1"
pause
