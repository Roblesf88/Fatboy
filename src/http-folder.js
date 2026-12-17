// Carpeta compartida a través del servidor de la notebook (servidor-fatboy.bat).
//
// Cuando el kiosco o la pantalla se abren desde http://NOTEBOOK:8080/ no hace
// falta elegir carpeta: lo que se lee y escribe va al servidor, que lo guarda
// en la carpeta del kiosco de la notebook. Imita lo poco que se usa de la
// carpeta de Chrome (getFileHandle, values, createWritable…), así el resto
// del código no cambia.

const API = '/__fatboy/';

function notFound(name) {
  return new DOMException(`No existe ${name}`, 'NotFoundError');
}

function fileUrl(path) {
  return '/' + path.split('/').map(encodeURIComponent).join('/');
}

async function check(res, name) {
  if (res.status === 404) throw notFound(name);
  if (!res.ok) throw new DOMException(`El servidor respondió ${res.status}`, 'NotAllowedError');
  return res;
}

function httpFile(path, name) {
  return {
    kind: 'file',
    name,
    async getFile() {
      const res = await check(await fetch(fileUrl(path), { cache: 'no-store' }), name);
      return new File([await res.blob()], name);
    },
    async createWritable() {
      const parts = [];
      return {
        async write(data) {
          parts.push(data);
        },
        async close() {
          await check(await fetch(fileUrl(path), { method: 'PUT', body: new Blob(parts) }), name);
        },
      };
    },
  };
}

async function list(path) {
  const res = await check(await fetch(`${API}list?dir=${encodeURIComponent(path)}`, { cache: 'no-store' }), path || '.');
  return res.json();
}

function httpDir(path, name) {
  const child = (n) => (path ? `${path}/${n}` : n);
  return {
    kind: 'directory',
    name,
    async queryPermission() {
      return 'granted';
    },
    async requestPermission() {
      return 'granted';
    },
    async getFileHandle(n, { create = false } = {}) {
      if (!create) {
        const res = await fetch(fileUrl(child(n)), { method: 'HEAD', cache: 'no-store' });
        await check(res, n);
      }
      return httpFile(child(n), n);
    },
    async getDirectoryHandle(n, { create = false } = {}) {
      if (create) await check(await fetch(`${API}mkdir?dir=${encodeURIComponent(child(n))}`, { method: 'POST' }), n);
      else await list(child(n));
      return httpDir(child(n), n);
    },
    async removeEntry(n) {
      await check(await fetch(fileUrl(child(n)), { method: 'DELETE' }), n);
    },
    async *values() {
      for (const e of await list(path)) {
        yield e.kind === 'directory' ? httpDir(child(e.name), e.name) : httpFile(child(e.name), e.name);
      }
    },
  };
}

// Devuelve la carpeta del servidor si la página vino de servidor-fatboy.bat; si no, null.
export async function serverFolder() {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    const res = await fetch(`${API}ping`, { cache: 'no-store' });
    const info = res.ok ? await res.json() : null;
    return info?.fatboy ? httpDir('', info.name || 'servidor') : null;
  } catch {
    return null;
  }
}
