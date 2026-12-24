# Cobro con QR de Mercado Pago. Lo usan servidor.ps1 y configurar-mercadopago.ps1.
#
# El Access Token es secreto: se guarda cifrado por Windows en la carpeta del
# usuario de esta PC (%LOCALAPPDATA%\Fatboy), NUNCA en la carpeta del kiosco,
# porque esa carpeta se comparte por la red. Los kioscos no lo reciben: le
# piden todo a este servidor.
#
# Usa la API de Orders: POST /v1/orders (type "qr", modo "dynamic").

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$MpApi = 'https://api.mercadopago.com'
# Solo para las pruebas: un Mercado Pago simulado en esta misma PC.
if ($env:FATBOY_MP_API -match '^http://127\.0\.0\.1:\d+$') { $MpApi = $env:FATBOY_MP_API }

# El QR vence solo aunque el kiosco se apague. El kiosco lo cancela antes, a
# los 3 minutos (QR_TIMEOUT_MS en src/kiosk.js).
$MpExpiration = 'PT5M'
$MpConfigFile = Join-Path (Join-Path $env:LOCALAPPDATA 'Fatboy') 'mercadopago.json'

function Save-MpConfig([string]$token, [string]$account, $pos) {
  $dir = Split-Path $MpConfigFile -Parent
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $secret = ConvertTo-SecureString $token -AsPlainText -Force | ConvertFrom-SecureString
  @{ token = $secret; account = $account; pos = $pos } | ConvertTo-Json | Set-Content -LiteralPath $MpConfigFile -Encoding UTF8
}

function Get-MpConfig {
  if (-not (Test-Path -LiteralPath $MpConfigFile)) { return $null }
  try {
    $data = Get-Content -LiteralPath $MpConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $secure = ConvertTo-SecureString $data.token
    return @{ token = (New-Object Net.NetworkCredential('', $secure)).Password; account = $data.account; pos = $data.pos }
  } catch {
    Write-Host "No se pudo leer la configuracion de Mercado Pago: abri configurar-mercadopago.bat de nuevo." -ForegroundColor Red
    return $null
  }
}

# Llama a Mercado Pago. Devuelve @{ status; data }; status 0 = sin conexion.
function Invoke-Mp([string]$token, [string]$method, [string]$path, $body, [string]$key, [string]$base = $MpApi) {
  $req = [Net.HttpWebRequest]::Create($base + $path)
  $req.Method = $method
  $req.Timeout = 8000
  $req.ReadWriteTimeout = 8000
  $req.Accept = 'application/json'
  if ($token) { $req.Headers.Add('Authorization', "Bearer $token") }
  if ($key) { $req.Headers.Add('X-Idempotency-Key', $key) }
  $res = $null
  try {
    if ($null -ne $body) {
      $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $body -Depth 10 -Compress))
      $req.ContentType = 'application/json'
      $req.ContentLength = $bytes.Length
      $out = $req.GetRequestStream()
      try { $out.Write($bytes, 0, $bytes.Length) } finally { $out.Close() }
    } elseif ($method -eq 'POST') {
      $req.ContentLength = 0
    }
    $res = $req.GetResponse()
  } catch {
    $err = $_.Exception
    while ($err -and -not ($err -is [Net.WebException])) { $err = $err.InnerException }
    if ($err) { $res = $err.Response }
    if (-not $res) { return @{ status = 0; data = $null } }
  }
  try {
    $reader = New-Object IO.StreamReader($res.GetResponseStream(), [Text.Encoding]::UTF8)
    $text = $reader.ReadToEnd()
    $data = $null
    if ($text) { try { $data = ConvertFrom-Json $text } catch {} }
    return @{ status = [int]$res.StatusCode; data = $data }
  } catch {
    return @{ status = 0; data = $null }
  } finally {
    $res.Close()
  }
}

# Texto corto de un error, para la ventana del servidor (nunca incluye el token).
function Get-MpError($r) {
  if ($r.status -eq 0) { return 'sin conexion con Mercado Pago (revisa internet)' }
  if ($r.status -eq 401) { return 'Mercado Pago no acepta el Access Token (abri configurar-mercadopago.bat)' }
  $detail = ''
  if ($r.data) {
    $detail = @(@($r.data.errors) | ForEach-Object { "$($_.code) $($_.message)" }) -join '; '
    if (-not $detail.Trim()) { $detail = "$($r.data.error) $($r.data.message)" }
  }
  return "Mercado Pago respondio $($r.status) $detail".Trim()
}

# QR de un pedido, con el importe exacto (en pesos, sin centavos).
function New-MpOrder($config, [string]$posId, [int]$amount, [string]$ref) {
  $value = "$amount.00"
  $body = @{
    type = 'qr'
    total_amount = $value
    description = 'Pedido FATBOY'
    external_reference = $ref
    expiration_time = $MpExpiration
    config = @{ qr = @{ external_pos_id = $posId; mode = 'dynamic' } }
    transactions = @{ payments = @(@{ amount = $value }) }
    items = @(@{ title = 'Pedido FATBOY'; unit_price = $value; quantity = 1; unit_measure = 'unit' })
  }
  return Invoke-Mp $config.token 'POST' '/v1/orders' $body $ref
}

function Get-MpOrder($config, [string]$id) {
  return Invoke-Mp $config.token 'GET' "/v1/orders/$id" $null $null
}

function Stop-MpOrder($config, [string]$id) {
  return Invoke-Mp $config.token 'POST' "/v1/orders/$id/cancel" $null ([Guid]::NewGuid().ToString())
}

# Lo unico que se le cuenta al kiosco de una orden.
function Send-MpOrder($ctx, $r) {
  if ($r.status -eq 404) { return SendText $ctx 404 '{"error":"no existe"}' 'application/json; charset=utf-8' }
  if ($r.status -ne 200 -or -not $r.data.status) {
    Write-Host "QR: $(Get-MpError $r)" -ForegroundColor Red
    return SendText $ctx 502 '{"error":"mercadopago"}' 'application/json; charset=utf-8'
  }
  $payment = @($r.data.transactions.payments)[0]
  $out = @{ status = [string]$r.data.status; method = [string]$payment.payment_method.type }
  SendText $ctx 200 (ConvertTo-Json $out -Compress) 'application/json; charset=utf-8'
}

# Direcciones /__fatboy/mp/... que usan los kioscos.
function Handle-Mp($ctx, [string]$action) {
  $json = 'application/json; charset=utf-8'
  $req = $ctx.Request
  $config = Get-MpConfig
  if ($action -eq 'listo') {
    $kiosk = [string]$req.QueryString['kiosco']
    $ready = [bool]($config -and $kiosk -cmatch '^[A-Z]$' -and $config.pos.$kiosk)
    return SendText $ctx 200 (ConvertTo-Json @{ ready = $ready } -Compress) $json
  }
  if (-not $config) { return SendText $ctx 503 '{"error":"sin configurar"}' $json }

  if ($action -eq 'orden') {
    $id = [string]$req.QueryString['id']
    if ($id -cnotmatch '^ORD[A-Z0-9]{10,40}$') { return SendText $ctx 400 '{"error":"id"}' $json }
    # DELETE cancela. Si justo se pago, Mercado Pago no deja cancelar: por eso
    # siempre se contesta con el estado real, consultado despues.
    if ($req.HttpMethod -eq 'DELETE') { Stop-MpOrder $config $id | Out-Null }
    return Send-MpOrder $ctx (Get-MpOrder $config $id)
  }

  if ($action -eq 'crear' -and $req.HttpMethod -eq 'POST') {
    $reader = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)
    try { $data = ConvertFrom-Json $reader.ReadToEnd() } catch { $data = $null }
    $kiosk = [string]$data.kiosk
    $ref = [string]$data.ref
    $amount = 0
    $valid = [int]::TryParse([string]$data.amount, [ref]$amount) -and $amount -gt 0
    if (-not $valid -or $kiosk -cnotmatch '^[A-Z]$' -or $ref -notmatch '^[A-Za-z0-9_-]{8,64}$' -or -not $config.pos.$kiosk) {
      return SendText $ctx 400 '{"error":"datos"}' $json
    }
    $r = New-MpOrder $config $config.pos.$kiosk $amount $ref
    if ($r.status -ne 201 -and $r.status -ne 200 -or -not $r.data.type_response.qr_data) {
      Write-Host "QR: no se pudo crear. $(Get-MpError $r)" -ForegroundColor Red
      return SendText $ctx 502 '{"error":"mercadopago"}' $json
    }
    return SendText $ctx 200 (ConvertTo-Json @{ id = [string]$r.data.id; qr = [string]$r.data.type_response.qr_data } -Compress) $json
  }
  SendText $ctx 404 '{"error":"no existe"}' $json
}
