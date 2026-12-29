# Lleva y trae los datos de la tienda online. Lo abre servidor.ps1 en segundo
# plano y termina cuando se cierra el servidor. Mientras no corre, la tienda
# muestra esta sucursal como cerrada.
#
#   sube: menu-datos.js, ventas-A.js, ventas-B.js, retiros.json, tienda.json
#   baja: ventas-C.js, pedidos-C-AAAA-MM.json  (pedidos ya pagados)

param([Parameter(Mandatory = $true)][string]$Root, [int]$Parent = 0, [int]$Seconds = 3, [switch]$Once)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'web.ps1')

$sent = @{}   # nombre -> fecha y tamano de lo ultimo subido
$branch = $false  # ya se mando el nombre de la sucursal
$etags = @{}  # nombre -> version ya bajada
$last = ''

function Show([string]$text, [string]$color) {
  if ($text -eq $script:last) { return }
  $script:last = $text
  Write-Host "  Tienda online: $text" -ForegroundColor $color
}

function Count-Orders([byte[]]$bytes) {
  return ([regex]::Matches([Text.Encoding]::UTF8.GetString($bytes), '"number":')).Count
}

function Save-File([string]$name, [byte[]]$bytes) {
  $file = Join-Path $Root $name
  # Si en internet hay menos pedidos que aca (se cambio la base de datos), se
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
  if (-not $script:branch) {
    $info = ConvertTo-Json @{ name = $config.name; address = $config.address } -Compress
    $r = Invoke-Web $config 'f=sucursal.json' ([Text.Encoding]::UTF8.GetBytes($info)) $null
    if ($r.status -ne 200) { return $r.status }
    $script:branch = $true
  }
  foreach ($name in 'menu-datos.js', 'ventas-A.js', 'ventas-B.js', 'retiros.json', 'tienda.json') {
    $file = Join-Path $Root $name
    if (-not (Test-Path -LiteralPath $file)) { continue }
    $info = Get-Item -LiteralPath $file
    $stamp = "$($info.LastWriteTimeUtc.Ticks)|$($info.Length)"
    if ($sent[$name] -eq $stamp -or $info.Length -eq 0) { continue }
    $r = Invoke-Web $config "f=$name" ([IO.File]::ReadAllBytes($file)) $null
    if ($r.status -ne 200) { return $r.status }
    $sent[$name] = $stamp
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
      if ($status -eq 200) { Show "conectada ($($config.name))" 'Green' }
      elseif ($status -eq 0) { Show 'sin conexion con la pagina (se reintenta solo)' 'Red' }
      elseif ($status -eq 401) { Show 'la clave no sirve: abri configurar-web.bat' 'Red' }
      else { Show "la pagina respondio $status (se reintenta solo)" 'Red' }
    } catch { Show "error: $($_.Exception.Message)" 'Red' }
  }
  if ($Once) { exit 0 }
  Start-Sleep -Seconds $Seconds
}
