// Selector de la carpeta compartida (kioscos, dashboard y pantalla).
//
// Normalmente se abre pidiendo permiso para editar en el mismo paso
// (mode: 'readwrite'). En algunas PCs, sobre todo con la carpeta en otra
// computadora de la red, Chrome falla en ese paso sin mostrar nada. Por eso,
// si falla, la próxima vez se abre en modo simple y el permiso para editar
// se pide aparte con el botón PERMITIR.

const PICKER_ID = 'fatboy-kiosco';
let plainPicker = false;

// Devuelve { dir, granted } si se eligió una carpeta, o { message } si no.
export async function pickSharedFolder() {
  let dir;
  try {
    dir = await window.showDirectoryPicker(plainPicker ? { id: PICKER_ID } : { id: PICKER_ID, mode: 'readwrite' });
  } catch (err) {
    plainPicker = true;
    return { message: pickErrorText(err) };
  }
  let granted = false;
  try {
    granted = (await dir.queryPermission({ mode: 'readwrite' })) === 'granted';
  } catch {}
  return { dir, granted };
}

export function pickErrorText(err) {
  const cancelled = err?.name === 'AbortError' && /user aborted/i.test(err?.message ?? '');
  if (cancelled) {
    return 'No se eligió ninguna carpeta. Si la elegiste y no pasó nada, tocá ELEGIR CARPETA de nuevo: esta vez se abre de otra forma y después Chrome pide permiso para editar.';
  }
  const detail = [err?.name, err?.message].filter(Boolean).join(': ') || String(err);
  return `Chrome no pudo abrir la carpeta (${detail}). Tocá ELEGIR CARPETA de nuevo: esta vez se abre de otra forma y después Chrome pide permiso para editar.`;
}
