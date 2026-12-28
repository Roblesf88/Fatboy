# Conecta el kiosco con la cuenta de Mercado Pago (lo abre configurar-mercadopago.bat).
# Se corre una sola vez, en la notebook que hace de servidor.

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'mercadopago.ps1')
. (Join-Path $PSScriptRoot 'ubicacion.ps1')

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
$store = $null
while (-not $store) {
  $found = Invoke-Mp $token 'GET' "/users/$user/stores/search" $null $null
  if ($found.status -ne 200) { Fail (Get-MpError $found) }
  $stores = @(@($found.data)[0].results | Where-Object { $_ })
  $choice = 0
  if ($stores.Count) {
    Write-Host ''
    Write-Host '  Sucursales de tu cuenta:'
    for ($n = 0; $n -lt $stores.Count; $n++) { Write-Host "    $($n + 1)) $($stores[$n].name)" }
    Write-Host '    0) Crear una nueva'
    $choice = Read-Choice '  Numero de la sucursal de estos kioscos' 0 $stores.Count
  } else {
    Write-Host '  Tu cuenta todavia no tiene sucursales: vamos a crear una.'
  }
  if ($choice -gt 0) { $store = $stores[$choice - 1].id }
  else { $store = New-Store $token $user }
}

# ---------- una caja por kiosco ----------
$pos = @{}
foreach ($kiosk in 'A', 'B', 'C') {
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
foreach ($kiosk in 'A', 'B', 'C') {
  $test = New-MpOrder @{ token = $token } $pos[$kiosk] 100 ([Guid]::NewGuid().ToString())
  if (-not $test.data.type_response.qr_data) { Fail "La prueba del QR del kiosco $kiosk no anduvo. $(Get-MpError $test)" }
  Stop-MpOrder @{ token = $token } $test.data.id | Out-Null
}

Save-MpConfig $token $me.data.nickname $pos
Write-Host ''
Write-Host '  LISTO. El QR ya se puede usar en los kioscos.' -ForegroundColor Green
Write-Host '  Deja abierto servidor-fatboy.bat: en menos de un minuto aparece la opcion QR.'
Write-Host '  Antes de abrir al publico, hace una compra real de poco importe para probarlo.'
