<?php
// Datos del kiosco publicado en internet. Guarda y entrega unos pocos archivos,
// siempre con clave (cabecera X-Fatboy-Clave). Hay dos claves, que llegan como
// variables de entorno:
//   CLAVE_NOTEBOOK: sube el menu y las ventas de los kioscos A y B
//   CLAVE_KIOSCO:   sube los pedidos y ventas del kiosco C
// Las dos pueden leer. Esto es solo un punto de paso: si el servidor se
// reinicia vacio, la notebook y el kiosco vuelven a subir todo.

$dir = dirname(__DIR__) . '/datos';

function out(int $status, string $text): void {
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    echo $text;
    exit;
}

$plain = fn($key) => preg_replace('/[^A-Z0-9]/', '', strtoupper((string) $key));
$given = $plain($_SERVER['HTTP_X_FATBOY_CLAVE'] ?? '');
$role = null;
foreach (['notebook' => 'CLAVE_NOTEBOOK', 'kiosco' => 'CLAVE_KIOSCO'] as $name => $env) {
    $key = $plain(getenv($env));
    // Una clave vacia o corta no habilita nada.
    if (strlen($key) >= 12 && hash_equals($key, $given)) $role = $name;
}
if ($role === null) out(401, 'Clave incorrecta');
if (isset($_GET['ping'])) out(200, "fatboy $role");

$name = $_GET['f'] ?? '';
$writer = null;
if (!is_string($name)) out(400, 'Nombre');
if (preg_match('/\A(menu-datos|ventas-[AB])\.js\z/', $name)) $writer = 'notebook';
if (preg_match('/\A(ventas-C\.js|pedidos-C-\d{4}-\d{2}\.json)\z/', $name)) $writer = 'kiosco';
if ($writer === null) out(404, 'No existe');
$file = "$dir/$name";

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if ($role !== $writer) out(403, 'No permitido');
    $body = file_get_contents('php://input');
    $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($body === false || $body === '' || strlen($body) !== $length) out(400, 'Llego incompleto');
    // Temporal y reemplazo: nunca queda un archivo a medias.
    $tmp = tempnam($dir, 'tmp');
    if ($tmp === false || file_put_contents($tmp, $body) !== $length || !rename($tmp, $file)) out(500, 'No se pudo guardar');
    header('ETag: "' . md5($body) . '"');
    out(200, 'ok');
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') out(405, 'Metodo');
$body = is_file($file) ? file_get_contents($file) : false;
if ($body === false) out(404, 'No existe');
$etag = '"' . md5($body) . '"';
header("ETag: $etag");
header('Cache-Control: private, no-cache');
header('Vary: X-Fatboy-Clave');
// Con gzip el servidor web puede devolver el ETag como W/"...".
if (str_contains($_SERVER['HTTP_IF_NONE_MATCH'] ?? '', trim($etag, '"'))) {
    http_response_code(304);
    exit;
}
header('Content-Type: text/plain; charset=utf-8');
echo $body;
