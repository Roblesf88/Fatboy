/**
 * FATBOY · Script de la planilla de sucursales.
 *
 * 1. Guarda el PIN maestro del dueño (menú FATBOY → Elegir PIN maestro). No
 *    queda en ninguna PC ni en la carpeta del kiosco: solo acá, en Google.
 * 2. Autoriza UNA PC por sucursal: el dashboard manda el PIN maestro, el
 *    script lo revisa y le da a esa PC una llave secreta. Si se autoriza otra
 *    PC para la misma sucursal, la anterior queda afuera (y su dashboard se traba).
 * 3. Anota el acumulado de ventas brutas del mes que manda cada PC autorizada,
 *    en la fila de la sucursal (columna A) debajo del mes (fila 1: "diciembre 26",
 *    "enero 27"…). Si falta la columna del mes, la agrega al final.
 *
 * Cómo instalarlo (una sola vez):
 *   1. En la planilla: Extensiones → Apps Script.
 *   2. Borrar lo que haya y pegar todo este archivo. Guardar (ícono del disquete).
 *   3. Implementar → Nueva implementación → engranaje → "Aplicación web".
 *      Ejecutar como: Yo.  Quién tiene acceso: Cualquier persona.
 *   4. Implementar → Autorizar acceso → elegir tu cuenta → Configuración
 *      avanzada → Ir a … (no seguro) → Permitir.
 *   5. Copiar la "URL de la aplicación web" (termina en /exec).
 *   6. Volver a la planilla y recargarla: aparece el menú FATBOY →
 *      "Elegir PIN maestro".
 *
 * Si ya estaba instalado y se pega una versión nueva: Implementar →
 * Gestionar implementaciones → lápiz → Versión: "Nueva versión" → Implementar
 * (así el link /exec sigue siendo el mismo).
 */

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MAX_INTENTOS = 5; // PIN maestro mal puesto: después de 5, espera 15 minutos.

// ---------- menú de la planilla (solo lo ve quien puede editarla) ----------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('FATBOY')
    .addItem('Elegir PIN maestro', 'elegirPinMaestro')
    .addItem('Ver PCs autorizadas', 'verPcsAutorizadas')
    .addItem('Quitar la PC de una sucursal', 'quitarPc')
    .addToUi();
}

function elegirPinMaestro() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const r1 = ui.prompt('PIN maestro', 'Elegí un PIN de 4 a 8 números. Es distinto del PIN del encargado y no se lo des a nadie.', ui.ButtonSet.OK_CANCEL);
  if (r1.getSelectedButton() !== ui.Button.OK) return;
  const pin = r1.getResponseText().trim();
  if (!/^\d{4,8}$/.test(pin)) return ui.alert('El PIN tiene que ser de 4 a 8 números.');
  const r2 = ui.prompt('PIN maestro', 'Repetilo.', ui.ButtonSet.OK_CANCEL);
  if (r2.getSelectedButton() !== ui.Button.OK) return;
  if (r2.getResponseText().trim() !== pin) return ui.alert('No coinciden. Probá de nuevo.');
  props.setProperty('MASTER', hashPin(pin));
  ui.alert('Listo. Con este PIN autorizás la PC de cada sucursal desde su dashboard (BLOQUEO A DISTANCIA).');
}

function verPcsAutorizadas() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const lineas = Object.keys(props)
    .filter((k) => k.indexOf('PC_') === 0)
    .map((k) => {
      const pc = JSON.parse(props[k]);
      return pc.sucursal + ': autorizada el ' + pc.desde + (pc.ultimo ? ' · último envío ' + pc.ultimo : '');
    });
  SpreadsheetApp.getUi().alert(lineas.length ? lineas.join('\n') : 'Todavía no hay ninguna PC autorizada.');
}

function quitarPc() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Quitar la PC de una sucursal', 'Escribí el nombre de la sucursal. Su dashboard se traba hasta que pongas el PIN maestro de nuevo.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const nombre = clave(r.getResponseText());
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PC_' + nombre)) return ui.alert('No hay ninguna PC autorizada para "' + nombre + '".');
  props.deleteProperty('PC_' + nombre);
  ui.alert('Listo: la PC de ' + nombre + ' quedó desautorizada.');
}

// ---------- pedidos de los dashboards ----------

function doGet(e) {
  const p = (e && e.parameter) || {};
  const callback = /^[\w$.]{1,60}$/.test(p.callback || '') ? p.callback : '';
  let result;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (p.accion === 'alta') result = alta(p.sucursal, p.pin);
    else if (p.accion === 'ventas') result = ventas(p.sucursal, p.llave, p.ventas);
    else result = { ok: false, error: 'Pedido desconocido.' };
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
    .toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 40);
}

function hashPin(pin) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'fatboy-dueno:' + pin, Utilities.Charset.UTF_8);
  return bytes.map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function ahora() {
  return Utilities.formatDate(new Date(), SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'dd/MM/yyyy HH:mm');
}

/** Autoriza esta PC para la sucursal si el PIN maestro es correcto. */
function alta(sucursal, pin) {
  const nombre = clave(sucursal);
  if (!nombre) return { ok: false, error: 'Falta la sucursal.' };
  const props = PropertiesService.getScriptProperties();
  const master = props.getProperty('MASTER');
  if (!master) return { ok: false, motivo: 'sin_pin', error: 'Todavía no elegiste el PIN maestro: en la planilla, menú FATBOY → Elegir PIN maestro.' };
  const cache = CacheService.getScriptCache();
  const fallos = Number(cache.get('fallos') || 0);
  if (fallos >= MAX_INTENTOS) return { ok: false, motivo: 'espera', error: 'Demasiados intentos con PIN equivocado. Esperá 15 minutos.' };
  if (hashPin(String(pin || '')) !== master) {
    cache.put('fallos', String(fallos + 1), 15 * 60);
    return { ok: false, motivo: 'pin', error: 'PIN maestro incorrecto.' };
  }
  cache.remove('fallos');
  const llave = Utilities.getUuid() + Utilities.getUuid();
  const anterior = props.getProperty('PC_' + nombre);
  props.setProperty('PC_' + nombre, JSON.stringify({ sucursal: nombre, llave: llave, desde: ahora() }));
  return { ok: true, llave: llave, reemplazo: Boolean(anterior) };
}

/** Anota las ventas si vienen de la PC autorizada. ventas = "2026-12:150000,2026-11:980000" */
function ventas(sucursal, llave, texto) {
  const nombre = clave(sucursal);
  const props = PropertiesService.getScriptProperties();
  const guardada = props.getProperty('PC_' + nombre);
  const pc = guardada ? JSON.parse(guardada) : null;
  if (!pc || !llave || pc.llave !== llave) {
    return { ok: false, motivo: 'no_autorizada', error: 'Esta PC no está autorizada para ' + nombre + '.' };
  }
  const resultado = anotar(sucursal, texto);
  if (resultado.ok) {
    pc.ultimo = ahora();
    props.setProperty('PC_' + nombre, JSON.stringify(pc));
  }
  return resultado;
}

// ---------- ventas en la hoja ----------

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

function anotar(sucursal, texto) {
  const nombre = clave(sucursal);
  if (!nombre) return { ok: false, error: 'Falta la sucursal.' };
  const pares = String(texto || '').split(',').map((par) => par.split(':'))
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
