/**
 * FATBOY · Ventas del mes en la planilla de bloqueo.
 *
 * Cada dashboard manda el acumulado de ventas brutas del mes de su sucursal
 * y este script lo anota en la fila de la sucursal (columna A), debajo del
 * mes (fila 1: "diciembre 26", "enero 27"…). Si falta la columna del mes, la
 * agrega al final. Si falta la sucursal, la agrega abajo.
 *
 * Cómo instalarlo (una sola vez):
 *   1. En la planilla: Extensiones → Apps Script.
 *   2. Borrar lo que haya y pegar todo este archivo. Guardar (ícono del disquete).
 *   3. Implementar → Nueva implementación → engranaje → "Aplicación web".
 *      Ejecutar como: Yo.  Quién tiene acceso: Cualquier persona.
 *   4. Implementar → Autorizar acceso → elegir tu cuenta → Configuración
 *      avanzada → Ir a … (no seguro) → Permitir.
 *   5. Copiar la "URL de la aplicación web" (termina en /exec) y pegarla en el
 *      dashboard de cada sucursal (BLOQUEO A DISTANCIA → Link del script de ventas).
 */

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function doGet(e) {
  const p = (e && e.parameter) || {};
  const callback = /^[\w$.]{1,60}$/.test(p.callback || '') ? p.callback : '';
  let result;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    result = anotar(p.sucursal, p.ventas);
  } catch (err) {
    result = { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
  const json = JSON.stringify(result);
  if (callback) return ContentService.createTextOutput(callback + '(' + json + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function clave(texto) {
  return String(texto == null ? '' : texto)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/\s+/g, ' ').trim();
}

/**
 * "2026-12" del encabezado tal como se ve ("diciembre 26" = diciembre de
 * 2026, aunque Sheets lo haya tomado como fecha). Si no se entiende el texto,
 * se usa la fecha de la celda.
 */
function mesDeEncabezado(texto, valor, zona) {
  const t = clave(texto).toLowerCase();
  let m = t.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2);
  m = t.match(/^([a-z]+)\.?\s*(?:de\s+)?'?(\d{2}|\d{4})$/);
  const corto = m ? m[1].slice(0, 3).replace('set', 'sep') : '';
  const i = m ? MESES.findIndex((nombre) => nombre.indexOf(corto) === 0) : -1;
  if (i < 0) return valor instanceof Date ? Utilities.formatDate(valor, zona, 'yyyy-MM') : '';
  const anio = m[2].length === 2 ? '20' + m[2] : m[2];
  return anio + '-' + ('0' + (i + 1)).slice(-2);
}

/** sucursal = "PARQUE"; ventas = "2026-12:150000,2026-11:980000" */
function anotar(sucursal, ventas) {
  const nombre = clave(sucursal);
  if (!nombre) return { ok: false, error: 'Falta la sucursal.' };
  const pares = String(ventas || '').split(',').map((par) => par.split(':'))
    .filter((par) => /^\d{4}-\d{2}$/.test(par[0]) && /^\d+(\.\d+)?$/.test(par[1]));
  if (!pares.length) return { ok: false, error: 'No llegaron ventas.' };

  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const zona = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();

  // Fila de la sucursal.
  const ultimaFila = Math.max(hoja.getLastRow(), 1);
  const nombres = hoja.getRange(1, 1, ultimaFila, 1).getValues().map((f) => clave(f[0]));
  let fila = nombres.indexOf(nombre) + 1;
  if (fila < 2) {
    fila = ultimaFila + 1;
    hoja.getRange(fila, 1).setValue(sucursal);
  }

  const anotados = [];
  for (const par of pares) {
    const ultimaCol = Math.max(hoja.getLastColumn(), 3);
    const rango = hoja.getRange(1, 1, 1, ultimaCol);
    const valores = rango.getValues()[0];
    const textos = rango.getDisplayValues()[0];
    let col = textos.findIndex((t, i) => i >= 3 && mesDeEncabezado(t, valores[i], zona) === par[0]) + 1;
    if (col < 1) {
      col = ultimaCol + 1;
      const [anio, mes] = par[0].split('-').map(Number);
      // Como texto, para que Sheets no lo convierta en fecha.
      hoja.getRange(1, col).setNumberFormat('@').setValue(MESES[mes - 1] + ' ' + String(anio).slice(-2));
    }
    hoja.getRange(fila, col).setValue(Number(par[1])).setNumberFormat('$ #,##0');
    anotados.push(par[0]);
  }
  return { ok: true, sucursal: nombre, fila: fila, meses: anotados };
}
