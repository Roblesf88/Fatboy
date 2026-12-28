# Servidor FATBOY para la red del local (lo abre servidor-fatboy.bat).
#
# Sirve la carpeta del kiosco por http://<esta-PC>:8080/ para que los kioscos
# y la pantalla de otras PCs lean y guarden ventas, stock e imagenes aca, sin
# tener que elegir carpeta en Chrome. Usa solo lo que trae Windows.
#
# La primera vez pide permiso de administrador una sola vez, para abrir el
# puerto 8080 en Windows y en el firewall.

param([switch]$Setup, [int]$Port = 8080)

$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\', '/')
$Prefix = "http://+:$Port/"

if ($Setup) {
  netsh http add urlacl url=$Prefix sddl="D:(A;;GX;;;WD)" | Out-Null
  netsh advfirewall firewall delete rule name="FATBOY servidor $Port" | Out-Null
  netsh advfirewall firewall add rule name="FATBOY servidor $Port" dir=in action=allow protocol=TCP localport=$Port profile=any | Out-Null
  exit 0
}

# Cobro con QR de Mercado Pago (opcional, ver configurar-mercadopago.bat).
. (Join-Path $PSScriptRoot 'mercadopago.ps1')

# Solo se pueden escribir o borrar datos (no programas ni paginas).
$Writable = @('.js', '.json', '.txt', '.csv', '.jpg', '.jpeg', '.png', '.webp', '.gif')
$Types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
  '.txt' = 'text/plain; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'
  '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'; '.gif' = 'image/gif'
  '.wav' = 'audio/wav'; '.mp3' = 'audio/mpeg'; '.ttf' = 'font/ttf'
}

function Start-Listener {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add($Prefix)
  $l.Start()
  return $l
}

try {
  $listener = Start-Listener
} catch {
  Write-Host 'Primera vez: Windows va a pedir permiso de administrador para abrir el puerto.'
  $self = $MyInvocation.MyCommand.Path
  Start-Process powershell -Verb RunAs -Wait -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$self`"", '-Setup', '-Port', $Port)
  $listener = Start-Listener
}

# IP de esta PC en la red del local. Chrome no siempre encuentra la PC por su
# nombre (usa su propio DNS), por eso los kioscos se conectan por IP.
function Get-LanIp {
  try {
    $ip = Get-NetIPConfiguration -ErrorAction Stop |
      Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
      ForEach-Object { $_.IPv4Address.IPAddress } | Select-Object -First 1
    if ($ip) { return $ip }
  } catch {}
  $ip = [Net.Dns]::GetHostAddresses([Net.Dns]::GetHostName()) |
    Where-Object { $_.AddressFamily -eq 'InterNetwork' -and -not $_.ToString().StartsWith('127.') -and -not $_.ToString().StartsWith('169.254.') } |
    Select-Object -First 1
  if ($ip) { return $ip.ToString() }
  return $env:COMPUTERNAME
}
$Ip = Get-LanIp

# Los .bat de los kioscos leen este archivo para saber a que PC conectarse.
Set-Content -Path (Join-Path $Root 'servidor.txt') -Value $Ip -Encoding ASCII

# Ruta pedida -> ruta dentro de la carpeta, o $null si se sale de ella.
$Sep = [IO.Path]::DirectorySeparatorChar
function Resolve-Local([string]$rel) {
  $rel = [Uri]::UnescapeDataString([string]$rel).Replace('\', '/').TrimStart('/')
  if ($rel -match '(^|/)\.\.(/|$)' -or $rel -match ':') { return $null }
  $full = [IO.Path]::GetFullPath((Join-Path $Root $rel.Replace('/', $Sep)))
  if ($full -ne $Root -and -not $full.StartsWith($Root + $Sep, [StringComparison]::OrdinalIgnoreCase)) { return $null }
  return $full
}

function Send($ctx, [int]$status, [byte[]]$body, [string]$type) {
  $res = $ctx.Response
  $res.StatusCode = $status
  $res.Headers.Add('Cache-Control', 'no-store')
  if ($type) { $res.ContentType = $type }
  if ($body) {
    $res.ContentLength64 = $body.Length
    if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($body, 0, $body.Length) }
  }
  $res.Close()
}

function SendText($ctx, [int]$status, [string]$text, [string]$type = 'text/plain; charset=utf-8') {
  Send $ctx $status ([Text.Encoding]::UTF8.GetBytes($text)) $type
}

function Handle($ctx) {
  $req = $ctx.Request
  $path = $req.Url.AbsolutePath
  $method = $req.HttpMethod

  if ($path -eq '/__fatboy/ping') {
    return SendText $ctx 200 ('{"fatboy":true,"name":"' + (Split-Path $Root -Leaf) + '"}') 'application/json; charset=utf-8'
  }
  if ($path -eq '/estado') {
    $kiosk = if (Test-Path -LiteralPath (Join-Path $Root 'kiosco.html')) { 'SI' } else { 'NO (esta no es la carpeta del kiosco)' }
    return SendText $ctx 200 ("SERVIDOR FATBOY ANDANDO`r`nPC: $($env:COMPUTERNAME) ($Ip)`r`nCarpeta: $Root`r`nkiosco.html en la carpeta: $kiosk")
  }
  if ($path -like '/__fatboy/mp/*') {
    return Handle-Mp $ctx $path.Substring('/__fatboy/mp/'.Length)
  }
  if ($path -eq '/__fatboy/list') {
    $dir = Resolve-Local ($req.QueryString['dir'])
    if (-not $dir -or -not (Test-Path -LiteralPath $dir -PathType Container)) { return SendText $ctx 404 'No encontrado' }
    $items = @(Get-ChildItem -LiteralPath $dir | ForEach-Object {
      $kind = if ($_.PSIsContainer) { 'directory' } else { 'file' }
      '{"name":' + (ConvertTo-Json $_.Name) + ',"kind":"' + $kind + '"}'
    })
    return SendText $ctx 200 ('[' + ($items -join ',') + ']') 'application/json; charset=utf-8'
  }
  if ($path -eq '/__fatboy/mkdir' -and $method -eq 'POST') {
    $dir = Resolve-Local ($req.QueryString['dir'])
    if (-not $dir) { return SendText $ctx 403 'No permitido' }
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    return SendText $ctx 200 'ok'
  }

  $rel = if ($path -eq '/') { 'index.html' } else { $path }
  $file = Resolve-Local $rel
  if (-not $file) { return SendText $ctx 403 'No permitido' }
  $ext = [IO.Path]::GetExtension($file).ToLower()

  if ($method -eq 'GET' -or $method -eq 'HEAD') {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return SendText $ctx 404 'No encontrado' }
    $type = $Types[$ext]; if (-not $type) { $type = 'application/octet-stream' }
    return Send $ctx 200 ([IO.File]::ReadAllBytes($file)) $type
  }
  if ($method -eq 'PUT' -or $method -eq 'DELETE') {
    if ($Writable -notcontains $ext) { return SendText $ctx 403 'No permitido' }
    if ($method -eq 'DELETE') {
      if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file -Force }
      return SendText $ctx 200 'ok'
    }
    $parent = Split-Path $file -Parent
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    # Se escribe en un temporal y se reemplaza, asi nunca queda un archivo a medias.
    $tmp = "$file.tmp"
    $out = [IO.File]::Create($tmp)
    try { $req.InputStream.CopyTo($out) } finally { $out.Close() }
    Move-Item -LiteralPath $tmp -Destination $file -Force
    return SendText $ctx 200 'ok'
  }
  SendText $ctx 405 'Metodo no permitido'
}

Write-Host ''
Write-Host '  SERVIDOR FATBOY ANDANDO' -ForegroundColor Yellow
Write-Host "  Carpeta: $Root"
Write-Host "  En los kioscos abri iniciar-kiosco.bat desde la carpeta compartida."
Write-Host "  O en Chrome: http://$($Ip):$Port/kiosco.html"
Write-Host "  Para probar desde otra PC: http://$($Ip):$Port/estado" -ForegroundColor Yellow
$mp = Get-MpConfig
if ($mp) { Write-Host "  QR de Mercado Pago: conectado ($($mp.account))" -ForegroundColor Green }
else { Write-Host '  QR de Mercado Pago: sin configurar (configurar-mercadopago.bat)' }
Write-Host '  Deja esta ventana abierta (se puede minimizar).'
Write-Host ''

# Kiosco C publicado en internet (opcional, ver configurar-web.bat).
. (Join-Path $PSScriptRoot 'web.ps1')
if (Get-WebConfig) {
  $shell = (Get-Process -Id $PID).Path
  Start-Process $shell -NoNewWindow -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'web-sync.ps1')`"", '-Root', "`"$Root`"", '-Parent', $PID)
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    Handle $ctx
  } catch {
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
    try { SendText $ctx 500 'Error' } catch {}
  }
}
