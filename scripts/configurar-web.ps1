# Conecta esta sucursal con la tienda online (lo abre configurar-web.bat). Se
# corre una vez en la notebook de cada sucursal, con la misma clave maestra.

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'web.ps1')

function Ask([string]$text, [string]$default) {
  $hint = if ($default) { " (Enter = $default)" } else { '' }
  do {
    $value = ([string](Read-Host "  $text$hint")).Trim()
    if (-not $value) { $value = $default }
  } while (-not $value)
  return $value
}

Write-Host ''
Write-Host '  FATBOY - TIENDA ONLINE' -ForegroundColor Yellow
Write-Host ''
$old = Get-WebConfig
if (-not $old) { $old = @{ url = 'https://fatboy.com.ar' } }

# Direccion fija; FATBOY_TIENDA es solo para las pruebas en esta misma PC.
$site = $old.url
if ($env:FATBOY_TIENDA -match '^http://127\.0\.0\.1:\d+$') { $site = $env:FATBOY_TIENDA }

$name = Ask 'Nombre de esta sucursal, como lo ven los clientes' $old.name
$slug = Get-Slug $name
if (-not $slug) { Write-Host '  El nombre tiene que tener letras o numeros.' -ForegroundColor Red; exit 1 }
$address = Ask 'Direccion del local (calle, numero y ciudad)' $old.address

Write-Host ''
Write-Host '  CLAVE MAESTRA: es una sola para todas las sucursales.'
Write-Host '  Si es la primera sucursal, apreta Enter y se crea una.'
$master = ([string](Read-Host '  Clave maestra')).Trim()
if (-not $master) {
  $master = New-WebKey
  Write-Host ''
  Write-Host "    CLAVE_MAESTRA   $master" -ForegroundColor Green
  Write-Host ''
  Write-Host '  Anotala: va en DigitalOcean y en las otras sucursales, y no se vuelve a mostrar.'
} elseif (($master -replace '[^A-Za-z0-9]', '').Length -lt 12) {
  Write-Host '  Esa clave es muy corta: tiene que tener 12 letras o numeros como minimo.' -ForegroundColor Red
  exit 1
}

$config = @{ url = $site; slug = $slug; name = $name; address = $address; key = (Get-BranchKey $master $slug) }
Save-WebConfig $config
Write-Host ''
Read-Host '  Cuando la clave ya este cargada en DigitalOcean, apreta Enter para probar' | Out-Null

$r = Invoke-Web $config 'ping=1' $null $null
$text = if ($r.bytes) { [Text.Encoding]::UTF8.GetString($r.bytes) } else { '' }
if ($r.status -eq 200 -and $text -eq "fatboy $slug") {
  Write-Host "  LISTO. $name quedo conectada con la tienda." -ForegroundColor Green
  Write-Host '  1. Cerra y volve a abrir servidor-fatboy.bat, y dejalo abierto.'
  Write-Host '  2. En el dashboard, entra con el PIN, pestana Pedidos, toca ABRIR TIENDA ONLINE.'
  exit 0
}
$why = "$site respondio $($r.status): la tienda todavia no esta publicada ahi."
if ($r.status -eq 0) { $why = "No se puede entrar a $site. Revisa internet." }
if ($r.status -eq 401) { $why = 'La clave maestra de DigitalOcean no es la misma. Revisala y abri esto de nuevo.' }
Write-Host "  $why" -ForegroundColor Red
Write-Host '  Los datos quedaron guardados: si la clave esta bien, se conecta solo.'
exit 1
