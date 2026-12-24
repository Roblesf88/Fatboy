@echo off
REM Conecta el cobro con QR a la cuenta de Mercado Pago. Se abre una sola vez,
REM en la notebook que hace de servidor.
title FATBOY - Mercado Pago
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\configurar-mercadopago.ps1"
pause
