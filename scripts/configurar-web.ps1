# Conecta la notebook con el kiosco C publicado en internet (lo abre
# configurar-web.bat). Crea las dos claves la primera vez; despues las vuelve
# a mostrar y prueba la conexion.

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'web.ps1')
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

Write-Host ''
Write-Host '  FATBOY - KIOSCO C POR INTERNET' -ForegroundColor Yellow
Write-Host ''
$config = Get-WebConfig
$default = if ($config) { $config.url } else { 'https://fatboy.com.ar' }
$site = ([string](Read-Host "  Direccion de la pagina (Enter = $default)")).Trim().TrimEnd('/')
if (-not $site) { $site = $default }
if ($site -notmatch '^https?://') { $site = "https://$site" }
if ($site -notmatch '^https://' -and $site -notmatch '^http://(127\.0\.0\.1|localhost)(:|$)') {
  Write-Host '  La direccion tiene que empezar con https://' -ForegroundColor Red
  exit 1
}
if (-not $config) { $config = @{ key = New-WebKey; kiosk = New-WebKey } }
$config.url = $site
Save-WebConfig $config
# iniciar-kiosco3.bat lee este archivo para saber que direccion abrir.
Set-Content -LiteralPath (Join-Path $Root 'web-url.txt') -Value "$site/" -Encoding ASCII

Write-Host ''
Write-Host "    CLAVE_NOTEBOOK   $($config.key)" -ForegroundColor Green
Write-Host "    CLAVE_KIOSCO     $($config.kiosk)" -ForegroundColor Green
Write-Host ''
Write-Host '  Copialas en DigitalOcean al publicar la pagina. No se las pases a nadie.'
Write-Host '  La CLAVE_KIOSCO se escribe tambien una vez en la PC del tercer kiosco.'
Write-Host '  Para volver a verlas, abri configurar-web.bat de nuevo.'
Write-Host ''
Read-Host '  Cuando la pagina ya este publicada, apreta Enter para probar la conexion' | Out-Null

$r = Invoke-Web $config 'ping=1' $null $null
$text = if ($r.bytes) { [Text.Encoding]::UTF8.GetString($r.bytes) } else { '' }
if ($r.status -eq 200 -and $text -eq 'fatboy notebook') {
  Write-Host '  LISTO. La notebook se conecta con el kiosco C.' -ForegroundColor Green
  Write-Host '  1. Cerra y volve a abrir servidor-fatboy.bat, y dejalo abierto.'
  Write-Host '  2. En la PC del tercer kiosco abri iniciar-kiosco3.bat y escribi la CLAVE_KIOSCO.'
  exit 0
}
$why = 'En esa direccion no esta el kiosco (o el dominio todavia no apunta ahi).'
if ($r.status -eq 0) { $why = "Todavia no se puede entrar a $site. Si recien apuntaste el dominio, puede tardar." }
if ($r.status -eq 401) { $why = 'Las claves cargadas en DigitalOcean no son estas dos. Revisalas ahi.' }
if ($text -eq 'fatboy kiosco') { $why = 'En DigitalOcean las dos claves quedaron cruzadas.' }
Write-Host "  $why" -ForegroundColor Red
Write-Host '  Las claves quedaron guardadas: podes cerrar y probar de nuevo mas tarde.'
exit 1
