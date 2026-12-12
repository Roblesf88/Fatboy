// Genera `kiosco.html`: el kiosco entero en un solo archivo (estilos, código
// y tipografía adentro) que se abre con doble clic, sin instalar nada.
//
//   node scripts/build-standalone.js
//
// Correrlo después de cambiar algo en src/, styles.css o el menú.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = join(ROOT, 'kiosco.html');

// Orden de dependencias: cada módulo solo usa los anteriores.
const MODULES = ['src/menu.js', 'src/kiosk.js', 'src/input.js', 'src/burger-art.js', 'src/app.js'];

function stripModuleSyntax(source) {
  return source
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^export\s+(?=(const|function|let|class|async)\b)/gm, '');
}

export function buildStandalone() {
  const font = readFileSync(join(ROOT, 'assets/fonts/Anton-Regular.ttf')).toString('base64');
  const css = readFileSync(join(ROOT, 'styles.css'), 'utf8').replace(
    "url('assets/fonts/Anton-Regular.ttf')",
    `url(data:font/ttf;base64,${font})`,
  );
  const js = MODULES.map((file) => `// ---- ${file} ----\n${stripModuleSyntax(readFileSync(join(ROOT, file), 'utf8'))}`).join('\n');
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8')
    .replace('<link rel="stylesheet" href="styles.css" />', () => `<style>\n${css}\n</style>`)
    .replace('<script type="module" src="src/app.js"></script>', () => `<script>\n(() => {\n'use strict';\n${js}\n})();\n</script>`);
  return html.replace('<html lang="es">', '<html lang="es">\n  <!-- ARCHIVO GENERADO por scripts/build-standalone.js. No editar a mano. -->');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(OUTPUT, buildStandalone());
  console.log(`Listo: ${OUTPUT}`);
}
