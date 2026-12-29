# Conexion de esta sucursal con la tienda online (fatboy.com.ar). Lo usan
# configurar-web.ps1 y web-sync.ps1. La clave de la sucursal queda cifrada por
# Windows en %LOCALAPPDATA%\Fatboy, nunca en la carpeta del kiosco. La clave
# maestra no se guarda en ninguna PC.

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$WebConfigFile = Join-Path (Join-Path $env:LOCALAPPDATA 'Fatboy') 'web.json'

function Protect-Key([string]$key) { return ConvertTo-SecureString $key -AsPlainText -Force | ConvertFrom-SecureString }
function Unprotect-Key([string]$text) { return (New-Object Net.NetworkCredential('', (ConvertTo-SecureString $text))).Password }

function Save-WebConfig($config) {
  $dir = Split-Path $WebConfigFile -Parent
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  @{ url = $config.url; slug = $config.slug; name = $config.name; address = $config.address; key = (Protect-Key $config.key) } |
    ConvertTo-Json | Set-Content -LiteralPath $WebConfigFile -Encoding UTF8
}

function Get-WebConfig {
  if (-not (Test-Path -LiteralPath $WebConfigFile)) { return $null }
  try {
    $data = Get-Content -LiteralPath $WebConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $data.slug) { return $null }
    return @{ url = $data.url; slug = $data.slug; name = $data.name; address = $data.address; key = (Unprotect-Key $data.key) }
  } catch { return $null }
}

# "Rivadavia Centro" -> "rivadavia-centro"
function Get-Slug([string]$name) {
  $flat = -join ($name.Normalize([Text.NormalizationForm]::FormD).ToCharArray() |
    Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' })
  $slug = ($flat.ToLowerInvariant() -replace '[^a-z0-9]+', '-').Trim('-')
  return $slug.Substring(0, [Math]::Min(40, $slug.Length)).Trim('-')
}

# Clave de una sucursal a partir de la maestra. Igual a branchKey en web/orders.js.
function Get-BranchKey([string]$master, [string]$slug) {
  $plain = $master.ToUpperInvariant() -replace '[^A-Z0-9]', ''
  $hmac = New-Object Security.Cryptography.HMACSHA256 (, [Text.Encoding]::ASCII.GetBytes($plain))
  $hash = $hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("fatboy:$slug"))
  return -join ($hash | ForEach-Object { $_.ToString('x2') })
}

# Clave maestra al azar XXXX-XXXX-XXXX-XXXX, sin letras ni numeros que se confundan.
function New-WebKey {
  $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # 32: byte % 32 no favorece a ninguno
  $bytes = New-Object byte[] 16
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $rng.Dispose()
  $key = -join ($bytes | ForEach-Object { $chars[$_ % 32] })
  return $key -replace '(.{4})(?=.)', '$1-'
}

# Llama a /api/local. Devuelve @{ status; bytes; etag }; status 0 = sin conexion.
function Invoke-Web($config, [string]$query, [byte[]]$body, [string]$etag) {
  $res = $null
  try {
    $req = [Net.HttpWebRequest]::Create("$($config.url)/api/local?$query")
    $req.Timeout = 20000
    $req.ReadWriteTimeout = 20000
    # Sin seguir redirecciones: la clave solo va a la direccion configurada.
    $req.AllowAutoRedirect = $false
    $req.Headers.Add('X-Fatboy-Sucursal', $config.slug)
    $req.Headers.Add('X-Fatboy-Clave', $config.key)
    if ($etag) { $req.Headers.Add('If-None-Match', $etag) }
    if ($body) {
      $req.Method = 'POST'
      $req.ContentType = 'application/octet-stream'
      $req.ContentLength = $body.Length
      $out = $req.GetRequestStream()
      try { $out.Write($body, 0, $body.Length) } finally { $out.Close() }
    }
    $res = $req.GetResponse()
  } catch {
    $err = $_.Exception
    while ($err -and -not ($err -is [Net.WebException])) { $err = $err.InnerException }
    if ($err) { $res = $err.Response }
    if (-not $res) { return @{ status = 0 } }
  }
  try {
    $mem = New-Object IO.MemoryStream
    $res.GetResponseStream().CopyTo($mem)
    return @{ status = [int]$res.StatusCode; bytes = $mem.ToArray(); etag = [string]$res.Headers['ETag'] }
  } catch {
    return @{ status = 0 }
  } finally { $res.Close() }
}
