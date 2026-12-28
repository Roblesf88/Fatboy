# Lleva y trae los datos del kiosco C publicado en internet. Lo abre
# servidor.ps1 en segundo plano y termina cuando se cierra el servidor.
#
#   sube: menu-datos.js, ventas-A.js, ventas-B.js  (cuando cambian)
#   baja: ventas-C.js, pedidos-C-AAAA-MM.json      (este mes y el anterior)

param([Parameter(Mandatory = $true)][string]$Root, [int]$Parent = 0, [int]$Seconds = 3, [switch]$Once)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'web.ps1')

$sent = @{}   # nombre -> fecha y tamano de lo ultimo subido
$menuTag = ''   # version del menu que quedo en internet
$etags = @{}  # nombre -> version ya bajada
$last = ''

function Show([string]$text, [string]$color) {
  if ($text -eq $script:last) { return }
  $script:last = $text
  Write-Host "  Kiosco web: $text" -ForegroundColor $color
}

function Count-Orders([byte[]]$bytes) {
  return ([regex]::Matches([Text.Encoding]::UTF8.GetString($bytes), '"number":')).Count
}

function Save-File([string]$name, [byte[]]$bytes) {
  $file = Join-Path $Root $name
  # Si en internet hay menos pedidos que aca (el servidor se reinicio), se
  # guarda aparte lo que habia: nunca se pierde el historial.
  if ($name -like 'pedidos-*' -and (Test-Path -LiteralPath $file)) {
    if ((Count-Orders $bytes) -lt (Count-Orders ([IO.File]::ReadAllBytes($file)))) {
      Copy-Item -LiteralPath $file -Destination "$file.$(Get-Date -Format yyyyMMddHHmmss).anterior" -Force
    }
  }
  [IO.File]::WriteAllBytes("$file.tmp", $bytes)
  Move-Item -LiteralPath "$file.tmp" -Destination $file -Force
}

function Sync-Web($config) {
  # Si el servidor se reinicio vacio, se sube todo de nuevo.
  if ($sent.Count) {
    $r = Invoke-Web $config 'f=menu-datos.js' $null $script:menuTag
    if ($r.status -eq 404) { $sent.Clear(); $etags.Clear() }
    elseif ($r.status -ne 200 -and $r.status -ne 304) { return $r.status }
  }
  foreach ($name in 'menu-datos.js', 'ventas-A.js', 'ventas-B.js') {
    $file = Join-Path $Root $name
    if (-not (Test-Path -LiteralPath $file)) { continue }
    $info = Get-Item -LiteralPath $file
    $stamp = "$($info.LastWriteTimeUtc.Ticks)|$($info.Length)"
    if ($sent[$name] -eq $stamp -or $info.Length -eq 0) { continue }
    $r = Invoke-Web $config "f=$name" ([IO.File]::ReadAllBytes($file)) $null
    if ($r.status -ne 200) { return $r.status }
    $sent[$name] = $stamp
    if ($name -eq 'menu-datos.js') { $script:menuTag = $r.etag }
  }
  $now = Get-Date -Day 1
  foreach ($name in 'ventas-C.js', "pedidos-C-$($now.ToString('yyyy-MM')).json", "pedidos-C-$($now.AddMonths(-1).ToString('yyyy-MM')).json") {
    $r = Invoke-Web $config "f=$name" $null $etags[$name]
    if ($r.status -eq 404 -or $r.status -eq 304) { continue }
    if ($r.status -ne 200) { return $r.status }
    Save-File $name $r.bytes
    $etags[$name] = $r.etag
  }
  return 200
}

while ($true) {
  if ($Parent -and -not (Get-Process -Id $Parent -ErrorAction SilentlyContinue)) { exit 0 }
  $config = Get-WebConfig
  if ($config) {
    try {
      $status = Sync-Web $config
      if ($status -eq 200) { Show "conectado con $($config.url)" 'Green' }
      elseif ($status -eq 0) { Show 'sin conexion con la pagina (se reintenta solo)' 'Red' }
      elseif ($status -eq 401) { Show 'la clave no sirve: abri configurar-web.bat' 'Red' }
      else { Show "la pagina respondio $status (se reintenta solo)" 'Red' }
    } catch { Show "error: $($_.Exception.Message)" 'Red' }
  }
  if ($Once) { exit 0 }
  Start-Sleep -Seconds $Seconds
}
