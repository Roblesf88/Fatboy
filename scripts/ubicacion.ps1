# Provincia y ciudad con los nombres que espera Mercado Pago.
# Lo usa configurar-mercadopago.ps1 para crear la sucursal.
#
# Mercado Pago rechaza la sucursal si la provincia o la ciudad no estan
# escritas como en su lista, y no la publica. Por eso la provincia se elige de
# un menu, la ciudad se busca en la lista de Mercado Libre (si responde) y se
# prueban las distintas formas de escribir el mismo lugar.
#
# Sin acentos en este archivo: Windows PowerShell los leeria mal. Van con [char].

$MlApi = 'https://api.mercadolibre.com'
if ($env:FATBOY_MP_API -match '^http://127\.0\.0\.1:\d+$') { $MlApi = $env:FATBOY_MP_API }

$o = [char]0x00F3; $i = [char]0x00ED; $e = [char]0x00E9; $a = [char]0x00E1
$Provinces = @(
  @{ id = 'AR-B'; name = 'Buenos Aires' }, @{ id = 'AR-C'; name = 'Capital Federal' }
  @{ id = 'AR-K'; name = 'Catamarca' }, @{ id = 'AR-H'; name = 'Chaco' }
  @{ id = 'AR-U'; name = 'Chubut' }, @{ id = 'AR-X'; name = "C${o}rdoba" }
  @{ id = 'AR-W'; name = 'Corrientes' }, @{ id = 'AR-E'; name = "Entre R${i}os" }
  @{ id = 'AR-P'; name = 'Formosa' }, @{ id = 'AR-Y'; name = 'Jujuy' }
  @{ id = 'AR-L'; name = 'La Pampa' }, @{ id = 'AR-F'; name = 'La Rioja' }
  @{ id = 'AR-M'; name = 'Mendoza' }, @{ id = 'AR-N'; name = 'Misiones' }
  @{ id = 'AR-Q'; name = "Neuqu${e}n" }, @{ id = 'AR-R'; name = "R${i}o Negro" }
  @{ id = 'AR-A'; name = 'Salta' }, @{ id = 'AR-J'; name = 'San Juan' }
  @{ id = 'AR-D'; name = 'San Luis' }, @{ id = 'AR-Z'; name = 'Santa Cruz' }
  @{ id = 'AR-S'; name = 'Santa Fe' }, @{ id = 'AR-G'; name = 'Santiago del Estero' }
  @{ id = 'AR-V'; name = 'Tierra del Fuego' }, @{ id = 'AR-T'; name = "Tucum${a}n" }
)
$Caba = "Ciudad Aut${o}noma de Buenos Aires"

function Remove-Accents([string]$text) {
  return ($text.Normalize([Text.NormalizationForm]::FormD) -replace '\p{Mn}', '').Trim()
}

# Pide un numero de una lista hasta que sea valido.
function Read-Choice([string]$prompt, [int]$min, [int]$max) {
  while ($true) {
    $n = 0
    if ([int]::TryParse((Read-Host $prompt), [ref]$n) -and $n -ge $min -and $n -le $max) { return $n }
    Write-Host "  Escribi un numero del $min al $max." -ForegroundColor Yellow
  }
}

function Read-Text([string]$prompt) {
  while ($true) {
    $text = ([string](Read-Host $prompt)).Trim()
    if ($text) { return $text }
    Write-Host '  Este dato hace falta.' -ForegroundColor Yellow
  }
}

# Ciudades de una provincia segun Mercado Libre, o nada si no contesta.
function Get-Cities([string]$provinceId) {
  $r = Invoke-Mp '' 'GET' "/states/$provinceId" $null $null $MlApi
  if ($r.status -ne 200) { return @() }
  return @(@($r.data.cities) | Where-Object { $_.name } | ForEach-Object { [string]$_.name })
}

function Read-City([string]$provinceId) {
  $cities = @(Get-Cities $provinceId)
  while ($true) {
    $text = Read-Text '  Ciudad o localidad (en Capital, el barrio)'
    if (-not $cities.Count) { return $text }
    $wanted = Remove-Accents $text
    $exact = @($cities | Where-Object { (Remove-Accents $_) -eq $wanted })
    if ($exact.Count) { return $exact[0] }
    $found = @($cities | Where-Object { (Remove-Accents $_).IndexOf($wanted, [StringComparison]::OrdinalIgnoreCase) -ge 0 } | Select-Object -First 15)
    if ($found.Count) { Write-Host '  Se parece a:' }
    else { Write-Host "  '$text' no esta en la lista de esa provincia." -ForegroundColor Yellow }
    for ($n = 0; $n -lt $found.Count; $n++) { Write-Host "    $($n + 1)) $($found[$n])" }
    Write-Host '    0) Escribirla de nuevo'
    Write-Host "    $($found.Count + 1)) Usar '$text' igual"
    $choice = Read-Choice '  Numero' 0 ($found.Count + 1)
    if ($choice -eq $found.Count + 1) { return $text }
    if ($choice -gt 0) { return $found[$choice - 1] }
  }
}

function Read-Place {
  Write-Host ''
  Write-Host '  Provincia:'
  for ($n = 0; $n -lt $Provinces.Count; $n += 2) {
    $left = "$($n + 1)) $($Provinces[$n].name)"
    Write-Host "    $($left.PadRight(28))$($n + 2)) $($Provinces[$n + 1].name)"
  }
  $province = $Provinces[(Read-Choice '  Numero de tu provincia' 1 $Provinces.Count) - 1]
  return @{ province = $province; city = (Read-City $province.id) }
}

function Read-Coords {
  Write-Host '  En Google Maps, clic derecho sobre el local: arriba salen dos numeros. Hace clic para copiarlos.'
  $culture = [Globalization.CultureInfo]::InvariantCulture
  while ($true) {
    if ((Read-Host '  Pegalos aca (ejemplo -34.6037, -58.3816)') -match '^\s*\(?\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*\)?\s*$') {
      return @{ latitude = [double]::Parse($Matches[1], $culture); longitude = [double]::Parse($Matches[2], $culture) }
    }
    Write-Host '  No se entendieron los dos numeros. Tienen que quedar como en el ejemplo.' -ForegroundColor Yellow
  }
}

# Formas de escribir el mismo lugar, de la mas probable a la menos.
function Get-PlaceNames($place) {
  $states = @($place.province.name)
  $cities = @($place.city)
  if ($place.province.id -eq 'AR-C') {
    $states += $Caba
    $cities += 'Capital Federal', $Caba
  }
  $seen = @{}
  foreach ($state in $states) {
    foreach ($city in $cities) {
      foreach ($pair in @($state, $city), @((Remove-Accents $state), (Remove-Accents $city))) {
        $key = $pair -join '|'
        if (-not $seen.ContainsKey($key)) { $seen[$key] = $true; @{ state = $pair[0]; city = $pair[1] } }
      }
    }
  }
}

# Crea la sucursal. Si Mercado Pago rechaza un dato, vuelve a pedir solo ese.
# Devuelve el id, o $null si se prefiere volver a buscar en la lista.
function New-Store([string]$token, [string]$user) {
  Write-Host ''
  Write-Host '  Datos reales del local (Mercado Pago los usa para los impuestos y el mapa):'
  $name = Read-Text '  Nombre de la sucursal'
  $street = Read-Text '  Calle (sin el numero)'
  $number = Read-Text '  Numero'
  $place = Read-Place
  $coords = Read-Coords
  while ($true) {
    foreach ($names in @(Get-PlaceNames $place)) {
      $r = Invoke-Mp $token 'POST' "/users/$user/stores" @{
        name = $name
        external_id = 'FATBOY' + (Get-Date -Format 'yyyyMMddHHmmss')
        location = @{
          street_name = $street; street_number = $number
          city_name = $names.city; state_name = $names.state
          latitude = $coords.latitude; longitude = $coords.longitude
        }
      } $null
      if ($r.status -eq 200 -or $r.status -eq 201) { return $r.data.id }
      $problem = Get-MpError $r
      # Solo sirve probar otra forma de escribirlo si lo que rechazo es el lugar.
      if ($r.status -ne 400 -or $problem -notmatch 'state_?name|city_?name') { break }
    }
    Write-Host ''
    Write-Host "  No se pudo crear la sucursal. $problem" -ForegroundColor Red
    if ($r.status -eq 401 -or $r.status -eq 403) { Fail 'Mercado Pago no da permiso para crear la sucursal con este Access Token.' }
    Write-Host '  Lo demas que escribiste no se pierde. Que queres hacer?'
    Write-Host '    1) Corregir el dato y probar de nuevo'
    Write-Host '    2) Ya la cree en la web de Mercado Pago: buscarla en la lista'
    if ((Read-Choice '  Numero' 1 2) -eq 2) { return $null }
    if ($r.status -ne 400) { continue } # sin conexion o falla de ellos: mismos datos
    if ($problem -match 'state_?name|city_?name') { $place = Read-Place }
    elseif ($problem -match 'coordinates|latitude|longitude') { $coords = Read-Coords }
    elseif ($problem -match 'street_?number') { $number = Read-Text '  Numero' }
    elseif ($problem -match 'street_?name') { $street = Read-Text '  Calle (sin el numero)' }
    elseif ($problem -match 'invalid_name|\bname\b') { $name = Read-Text '  Nombre de la sucursal' }
    else {
      $name = Read-Text '  Nombre de la sucursal'
      $street = Read-Text '  Calle (sin el numero)'
      $number = Read-Text '  Numero'
      $place = Read-Place
      $coords = Read-Coords
    }
  }
}
