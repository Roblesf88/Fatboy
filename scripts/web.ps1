# Conexion con el kiosco publicado en internet. Lo usan configurar-web.ps1 y
# web-sync.ps1. Las claves quedan cifradas por Windows en
# %LOCALAPPDATA%\Fatboy, nunca en la carpeta del kiosco.

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$WebConfigFile = Join-Path (Join-Path $env:LOCALAPPDATA 'Fatboy') 'web.json'

function Protect-Key([string]$key) { return ConvertTo-SecureString $key -AsPlainText -Force | ConvertFrom-SecureString }
function Unprotect-Key([string]$text) { return (New-Object Net.NetworkCredential('', (ConvertTo-SecureString $text))).Password }

function Save-WebConfig($config) {
  $dir = Split-Path $WebConfigFile -Parent
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  @{ url = $config.url; key = (Protect-Key $config.key); kiosk = (Protect-Key $config.kiosk) } |
    ConvertTo-Json | Set-Content -LiteralPath $WebConfigFile -Encoding UTF8
}

function Get-WebConfig {
  if (-not (Test-Path -LiteralPath $WebConfigFile)) { return $null }
  try {
    $data = Get-Content -LiteralPath $WebConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
    return @{ url = $data.url; key = (Unprotect-Key $data.key); kiosk = (Unprotect-Key $data.kiosk) }
  } catch { return $null }
}

# Clave al azar XXXX-XXXX-XXXX, sin letras ni numeros que se confundan.
function New-WebKey {
  $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # 32: byte % 32 no favorece a ninguno
  $bytes = New-Object byte[] 12
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $rng.Dispose()
  $key = -join ($bytes | ForEach-Object { $chars[$_ % 32] })
  return $key -replace '(.{4})(?=.)', '$1-'
}

# Llama a api.php. Devuelve @{ status; bytes; etag }; status 0 = sin conexion.
function Invoke-Web($config, [string]$query, [byte[]]$body, [string]$etag) {
  $res = $null
  try {
    $req = [Net.HttpWebRequest]::Create("$($config.url)/api.php?$query")
    $req.Timeout = 20000
    $req.ReadWriteTimeout = 20000
    # Sin seguir redirecciones: la clave solo va a la direccion configurada.
    $req.AllowAutoRedirect = $false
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
