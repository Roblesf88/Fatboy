// Kiosco publicado en internet (fatboy.com.ar): misma "carpeta" que usan los
// otros kioscos, pero a través de web/api.php en el servidor. La notebook del
// local lleva y trae esos archivos (scripts/web-sync.ps1).
//
// La página es pública pero no hace nada sin la clave del kiosco: se escribe
// una vez y queda guardada en esa PC. El servidor la revisa en cada pedido.

const WEB_API = 'api.php';
const WEB_KEY = 'fatboy.web.clave';

export const isWebKiosk = () => globalThis.FATBOY_WEB === true;

/** "abcd efgh-jklm" -> "ABCD-EFGH-JKLM" */
export function cleanWebKey(text) {
  const chars = String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return chars.replace(/(.{4})(?=.)/g, '$1-');
}

export function loadWebKey() {
  try {
    return localStorage.getItem(WEB_KEY) || '';
  } catch {
    return '';
  }
}

export function saveWebKey(key) {
  try {
    localStorage.setItem(WEB_KEY, key);
  } catch {}
}

/** Carpeta remota. Los errores son como los de Chrome: NotFoundError, NotAllowedError (clave). */
export function webFolder(key) {
  const call = async (name, options = {}) => {
    const res = await fetch(`${WEB_API}?f=${encodeURIComponent(name)}`, {
      ...options,
      // no-cache: siempre pregunta, pero si no cambió no lo baja de nuevo.
      cache: 'no-cache',
      headers: { 'X-Fatboy-Clave': key, 'Content-Type': 'application/octet-stream' },
    });
    if (res.status === 404) throw new DOMException(`No existe ${name}`, 'NotFoundError');
    if (res.status === 401 || res.status === 403) throw new DOMException('Clave incorrecta', 'NotAllowedError');
    if (!res.ok) throw new DOMException(`El servidor respondió ${res.status}`, 'NetworkError');
    return res;
  };
  return {
    kind: 'directory',
    name: 'fatboy.com.ar',
    async getFileHandle(name) {
      return {
        kind: 'file',
        name,
        async getFile() {
          return new File([await (await call(name)).blob()], name);
        },
        async createWritable() {
          const parts = [];
          return {
            async write(data) {
              parts.push(data);
            },
            async close() {
              await call(name, { method: 'POST', body: new Blob(parts) });
            },
          };
        },
      };
    },
  };
}
