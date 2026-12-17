@echo off
REM Servidor FATBOY: abrir en la notebook donde esta la carpeta del kiosco.
REM Los kioscos de otras PCs guardan ventas y stock aca a traves de la red.
REM Dejar la ventana abierta mientras el local funciona.
title Servidor FATBOY
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\servidor.ps1"
pause
