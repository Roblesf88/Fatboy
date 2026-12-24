# Conecta el kiosco con la cuenta de Mercado Pago (lo abre configurar-mercadopago.bat).
# Se corre una sola vez, en la notebook que hace de servidor.

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'mercadopago.ps1')

function Fail([string]$text) {
  Write-Host ''
  Write-Host "  $text" -ForegroundColor Red
  Write-Host '  No se guardo ningun cambio.'
  exit 1
}

Write-Host ''
Write-Host '  FATBOY - COBRO CON QR DE MERCADO PAGO' -ForegroundColor Yellow
Write-Host ''
Write-Host '  Pega el Access Token de tu aplicacion y apreta Enter (no se ve al pegarlo).'
Write-Host '  Esta en https://www.mercadopago.com.ar/developers/panel/app'
Write-Host '  No se lo pases a nadie: queda guardado y cifrado solo en esta PC.'
Write-Host ''
$secure = Read-Host '  Access Token' -AsSecureString
$token = (New-Object Net.NetworkCredential('', $secure)).Password.Trim()
if (-not $token) { Fail 'No se pego ningun Access Token.' }

$me = Invoke-Mp $token 'GET' '/users/me' $null $null
if ($me.status -ne 200) { Fail (Get-MpError $me) }
$user = $me.data.id
Write-Host "  Cuenta: $($me.data.nickname)" -ForegroundColor Green

# ---------- sucursal ----------
$found = Invoke-Mp $token 'GET' "/users/$user/stores/search" $null $null
if ($found.status -ne 200) { Fail (Get-MpError $found) }
$stores = @(@($found.data)[0].results | Where-Object { $_ })
$store = $null
if ($stores.Count) {
  Write-Host ''
  Write-Host '  Sucursales de tu cuenta:'
  for ($i = 0; $i -lt $stores.Count; $i++) { Write-Host "    $($i + 1)) $($stores[$i].name)" }
  Write-Host '    0) Crear una nueva'
  $choice = 0
  if (-not [int]::TryParse((Read-Host '  Numero de la sucursal de estos kioscos'), [ref]$choice) -or $choice -lt 0 -or $choice -gt $stores.Count) { Fail 'Ese numero no esta en la lista.' }
  if ($choice -gt 0) { $store = $stores[$choice - 1].id }
}
if (-not $store) {
  Write-Host ''
  Write-Host '  Datos reales del local (Mercado Pago los usa para los impuestos y el mapa):'
  $name = Read-Host '  Nombre de la sucursal'
  $street = Read-Host '  Calle (sin el numero)'
  $number = Read-Host '  Numero'
  $city = Read-Host '  Ciudad o barrio'
  $state = Read-Host '  Provincia'
  Write-Host '  En Google Maps, clic derecho sobre el local: arriba salen dos numeros. Hace clic para copiarlos.'
  $coords = Read-Host '  Pegalos aca (ejemplo -34.6037, -58.3816)'
  if ($coords -notmatch '^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$') { Fail 'No se entendieron los dos numeros de Google Maps.' }
  $culture = [Globalization.CultureInfo]::InvariantCulture
  $created = Invoke-Mp $token 'POST' "/users/$user/stores" @{
    name = $name
    external_id = 'FATBOY' + (Get-Date -Format 'yyyyMMddHHmmss')
    location = @{
      street_name = $street; street_number = $number; city_name = $city; state_name = $state
      latitude = [double]::Parse($Matches[1], $culture); longitude = [double]::Parse($Matches[2], $culture)
    }
  } $null
  if ($created.status -ne 200 -and $created.status -ne 201) { Fail "No se pudo crear la sucursal. $(Get-MpError $created)" }
  $store = $created.data.id
}

# ---------- una caja por kiosco ----------
$pos = @{}
foreach ($kiosk in 'A', 'B') {
  # Lleva el numero de sucursal: con varios locales en la misma cuenta no se mezclan.
  $id = "FATBOY$store$kiosk"
  $r = Invoke-Mp $token 'POST' '/v2/pos' @{
    name = "Kiosco $kiosk"; store_id = "$store"; external_id = $id
    config = @{ qr = @{ operating_mode = 'pdv' } }
  } ([Guid]::NewGuid().ToString())
  # 409 = ya se habia creado en una configuracion anterior.
  $exists = $r.status -eq 409 -and @(@($r.data.errors).code) + @($r.data.error, $r.data.code) -contains 'pos_already_exists'
  if ($r.status -ne 200 -and $r.status -ne 201 -and -not $exists) { Fail "No se pudo crear la caja del kiosco $kiosk. $(Get-MpError $r)" }
  $pos[$kiosk] = $id
}

# ---------- prueba: un QR que se cancela enseguida ----------
foreach ($kiosk in 'A', 'B') {
  $test = New-MpOrder @{ token = $token } $pos[$kiosk] 100 ([Guid]::NewGuid().ToString())
  if (-not $test.data.type_response.qr_data) { Fail "La prueba del QR del kiosco $kiosk no anduvo. $(Get-MpError $test)" }
  Stop-MpOrder @{ token = $token } $test.data.id | Out-Null
}

Save-MpConfig $token $me.data.nickname $pos
Write-Host ''
Write-Host '  LISTO. El QR ya se puede usar en los dos kioscos.' -ForegroundColor Green
Write-Host '  Deja abierto servidor-fatboy.bat: en menos de un minuto aparece la opcion QR.'
Write-Host '  Antes de abrir al publico, hace una compra real de poco importe para probarlo.'
