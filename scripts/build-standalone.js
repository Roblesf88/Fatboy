// Genera `kiosco.html` y `kiosco2.html`: el kiosco entero en un solo archivo
// (estilos, código y tipografía adentro) que se abre con doble clic, sin
// instalar nada. Cada archivo numera sus pedidos con su letra:
// kiosco.html -> A001, A002…   kiosco2.html -> B001, B002…
// También genera `dashboard.html` (precios, stock, fotos y pedidos) y
// `pantalla.html` (pantalla de clientes: en espera / para retirar) de la misma forma.
//
//   node scripts/build-standalone.js
//
// Correrlo después de cambiar algo en src/, styles.css o el menú.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const KIOSKS = [
  { file: 'kiosco.html', letter: 'A' },
  { file: 'kiosco2.html', letter: 'B' },
];

// Orden de dependencias: cada módulo solo usa los anteriores.
const MODULES = ['src/sound.js', 'src/music.js', 'src/menu.js', 'src/remote-lock.js', 'src/menu-store.js', 'src/stock.js', 'src/kiosk.js', 'src/sales.js', 'src/input.js', 'src/burger-art.js', 'src/folder-access.js', 'src/http-folder.js', 'src/secret.js', 'src/game.js', 'src/vendor/qrcode.js', 'src/qr-pay.js', 'src/app.js'];
const DASHBOARD_MODULES = ['src/music.js', 'src/menu.js', 'src/remote-lock.js', 'src/menu-store.js', 'src/stock.js', 'src/kiosk.js', 'src/sales.js', 'src/pickup.js', 'src/pauses.js', 'src/store-hours.js', 'src/burger-art.js', 'src/folder-access.js', 'src/dashboard.js'];
export const DASHBOARD_FILE = 'dashboard.html';
const SCREEN_MODULES = ['src/menu.js', 'src/kiosk.js', 'src/sales.js', 'src/pickup.js', 'src/burger-art.js', 'src/folder-access.js', 'src/http-folder.js', 'src/pantalla.js'];
export const SCREEN_FILE = 'pantalla.html';

const STORE_MODULES = ['src/menu.js', 'src/kiosk.js', 'src/burger-art.js', 'src/tienda.js'];
// Tienda online: la sirve web/server.js en fatboy.com.ar.
export const STORE_FILE = 'web/index.html';

function stripModuleSyntax(source) {
  return source
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^export\s+(?=(const|function|let|class|async)\b)/gm, '');
}

function inline({ template, stylesheet, entry, modules, preamble }) {
  const font = readFileSync(join(ROOT, 'assets/fonts/Anton-Regular.ttf')).toString('base64');
  const css = readFileSync(join(ROOT, stylesheet), 'utf8').replace(
    "url('assets/fonts/Anton-Regular.ttf')",
    `url(data:font/ttf;base64,${font})`,
  );
  // Imágenes de assets/ que usa el código: van adentro del HTML.
  const inlineImage = (code, file) =>
    code.replace(`'${file}'`, () => `'data:image/webp;base64,${readFileSync(join(ROOT, file)).toString('base64')}'`);
  const js = ['assets/logo-fatboy.webp', 'assets/organizacion-robles.webp'].reduce(
    inlineImage,
    modules.map((file) => `// ---- ${file} ----\n${stripModuleSyntax(readFileSync(join(ROOT, file), 'utf8'))}`).join('\n'),
  );
  const html = readFileSync(join(ROOT, template), 'utf8')
    .replace(`<link rel="stylesheet" href="${stylesheet}" />`, () => `<style>\n${css}\n</style>`)
    .replace(`<script type="module" src="${entry}"></script>`, () => `<script>\n${preamble}(() => {\n'use strict';\n${js}\n})();\n</script>`);
  return html.replace('<html lang="es">', '<html lang="es">\n  <!-- ARCHIVO GENERADO por scripts/build-standalone.js. No editar a mano. -->');
}

export function buildStandalone(letter = 'A') {
  return inline({
    template: 'index.html',
    stylesheet: 'styles.css',
    entry: 'src/app.js',
    modules: MODULES,
    preamble: `window.FATBOY_KIOSK_LETTER = ${JSON.stringify(letter)};\n`,
  });
}

export function buildDashboard() {
  return inline({
    template: 'dashboard.dev.html',
    stylesheet: 'dashboard.css',
    entry: 'src/dashboard.js',
    modules: DASHBOARD_MODULES,
    preamble: '',
  });
}

export function buildScreen() {
  return inline({
    template: 'pantalla.dev.html',
    stylesheet: 'pantalla.css',
    entry: 'src/pantalla.js',
    modules: SCREEN_MODULES,
    preamble: '',
  });
}

export function buildStore() {
  return inline({
    template: 'tienda.dev.html',
    stylesheet: 'tienda.css',
    entry: 'src/tienda.js',
    modules: STORE_MODULES,
    preamble: '',
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const { file, letter } of KIOSKS) {
    writeFileSync(join(ROOT, file), buildStandalone(letter));
    console.log(`Listo: ${file} (pedidos ${letter}001…)`);
  }
  writeFileSync(join(ROOT, DASHBOARD_FILE), buildDashboard());
  console.log(`Listo: ${DASHBOARD_FILE}`);
  writeFileSync(join(ROOT, SCREEN_FILE), buildScreen());
  console.log(`Listo: ${SCREEN_FILE}`);
  writeFileSync(join(ROOT, STORE_FILE), buildStore());
  console.log(`Listo: ${STORE_FILE}`);
}
