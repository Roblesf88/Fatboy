// Tienda online de FATBOY (fatboy.com.ar): el cliente elige la sucursal, arma
// el pedido en el celular, paga con Mercado Pago y recibe su número C001.
//
//   celular  ->  este servidor  <->  notebook de cada sucursal (scripts/web-sync.ps1)
//
// La notebook sube el menú, el stock y qué pedidos están listos; y baja los
// pedidos PAGADOS como pedidos-C-AAAA-MM.json, igual que los de un kiosco.

import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MENU } from '../src/menu.js';
import { CATEGORIES, normalizeMenu, parseMenuFile, readSettings } from '../src/menu-store.js';
import { applyStock, parseSalesFile, serializeSales } from '../src/stock.js';
import { makeOrderRecord, monthKey, serializeOrders } from '../src/sales.js';
import { nextOrderCounter, formatOrderNumber } from '../src/kiosk.js';
import { orderKey, orderSummary, parsePickupFile, READY, DELIVERED, REMOVED } from '../src/pickup.js';
import { WEB_LETTER, PAY_WINDOW_MS, validBranchKey, validSlug, isOpen, sellableMenu, checkCart, webSalesSince, paymentMatches } from './orders.js';
import { createPreference, findPayments, getPayment, tokenFor } from './mercadopago.js';
import { createDb } from './db.js';

const MAX_FILE = 25 * 1024 * 1024;
const SITE = (process.env.SITIO || 'https://fatboy.com.ar').replace(/\/$/, '');
const PAGE = readFileSync(new URL('./index.html', import.meta.url));
const PAGE_TAG = `"${createHash('md5').update(PAGE).digest('hex')}"`;
const MASTER = process.env.CLAVE_MAESTRA;
const db = createDb();

// ---------- respuestas ----------
function send(res, status, body, headers = {}) {
  const data = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...headers,
  });
  res.end(data);
}
const fail = (res, status, message) => send(res, status, { error: message });

async function readBody(req, limit) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > limit) throw Object.assign(new Error('Demasiado grande'), { status: 413 });
    parts.push(part);
  }
  return Buffer.concat(parts);
}

// Como mucho 30 pedidos cada 10 minutos por conexión: cada uno reserva stock.
// Muchos celulares comparten la misma dirección (red de la telefónica, wifi).
const recent = new Map();
function tooMany(req) {
  const ip = String(req.headers['do-connecting-ip'] ?? req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress);
  const now = Date.now();
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < 600_000);
  times.push(now);
  recent.set(ip, times);
  return times.length > 30;
}

// ---------- sucursales ----------
// El menú trae las fotos adentro (varios MB): se lee y procesa una vez por versión.
const menus = new Map();
async function branchMenu(q, row) {
  if (!row.menu_tag) return null;
  const known = menus.get(row.slug);
  if (known?.tag === row.menu_tag) return known;
  const text = (await q.query('select menu from branches where slug = $1', [row.slug])).rows[0].menu;
  const tag = row.menu_tag;
  const data = parseMenuFile(text);
  if (!data) return null;
  const photos = new Map();
  const menu = normalizeMenu(data, MENU);
  for (const cat of CATEGORIES) {
    for (const item of menu[cat]) {
      const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(item.image ?? '');
      if (!m) {
        item.image = null;
        continue;
      }
      const body = Buffer.from(m[2], 'base64');
      const id = createHash('md5').update(body).digest('hex');
      photos.set(id, { type: m[1], body });
      item.image = `/foto/${row.slug}/${id}`;
    }
  }
  const entry = { tag, menu, photos };
  menus.set(row.slug, entry);
  return entry;
}

const BRANCH = 'select slug, name, address, files, menu_tag, until, seen_at from branches';
const findBranch = (q, slug) => q.query(`${BRANCH} where slug = $1`, [slug]).then((r) => r.rows[0] ?? null);

// Pedidos de la web que cuentan para el stock: pagados, y sin pagar dentro del plazo.
async function stockOrders(q, slug, { pending }) {
  const { rows } = await q.query(
    `select items, coalesce(paid_at, created_at) as at from orders where branch = $1 and created_at > now() - interval '120 days'
       and (status = 'paid' or ($2 and status = 'pending' and created_at > now() - $3 * interval '1 millisecond'))`,
    [slug, pending, PAY_WINDOW_MS],
  );
  return rows;
}

async function liveMenu(q, row) {
  const entry = await branchMenu(q, row);
  if (!entry) return null;
  const sales = { C: webSalesSince(entry.menu, await stockOrders(q, row.slug, { pending: true })) };
  for (const letter of ['A', 'B']) {
    const text = row.files[`ventas-${letter}.js`];
    const data = text && parseSalesFile(text);
    if (data) sales[letter] = data;
  }
  return sellableMenu(applyStock(entry.menu, sales));
}

const open = (row) => isOpen({ until: row.until, seenAt: row.seen_at, menu: row.menu_tag }) && Boolean(tokenFor(row.slug));

// ---------- pago ----------
// Único lugar donde un pedido pasa a pagado. Puede llegar varias veces (aviso
// de Mercado Pago, la página del cliente y la revisión de cada minuto).
async function settle(payment) {
  const id = payment?.external_reference;
  if (!id) return;
  await db.tx(async (q) => {
    const order = (await q.query('select * from orders where id = $1 for update', [id])).rows[0];
    if (!order) return;
    const paymentId = String(payment.id);
    if (order.status === 'paid') {
      const paid = { ...order.record.paid };
      if (order.payment_id === paymentId && ['refunded', 'charged_back'].includes(payment.status)) paid.refunded = true;
      else if (order.payment_id !== paymentId && paymentMatches(payment, order)) paid.twice = true;
      else return;
      await q.query('update orders set record = $2 where id = $1', [id, { ...order.record, paid }]);
      return;
    }
    if (!paymentMatches(payment, order)) return;
    const branch = (await q.query('select counter from branches where slug = $1 for update', [order.branch])).rows[0];
    const counter = nextOrderCounter(branch.counter);
    const number = formatOrderNumber(WEB_LETTER, counter);
    const at = new Date();
    const record = { ...order.record, number, at: at.toISOString(), paid: { by: 'web', method: payment.payment_type_id ?? null, payment: paymentId } };
    await q.query('update branches set counter = $2 where slug = $1', [order.branch, counter]);
    await q.query("update orders set status = 'paid', number = $2, record = $3, payment_id = $4, paid_at = $5 where id = $1", [id, number, record, paymentId, at]);
    console.log(`Pedido ${number} pagado en ${order.branch}`);
  });
}

const lastCheck = new Map();
async function checkPayment(order, everyMs) {
  if (Date.now() - (lastCheck.get(order.id) ?? 0) < everyMs) return;
  if (lastCheck.size > 5000) lastCheck.clear();
  lastCheck.set(order.id, Date.now());
  for (const payment of await findPayments(tokenFor(order.branch), order.id)) if (payment.status === 'approved') await settle(payment);
}

// Por si el cliente cerró la página y el aviso no llegó.
async function sweep() {
  const { rows } = await db.query("select id, branch from orders where status = 'pending' and pay_url is not null and created_at > now() - interval '2 hours' order by created_at desc limit 40");
  for (const order of rows) await checkPayment(order, 55_000).catch((err) => console.error(err.message));
}

// ---------- para el público ----------
async function createOrder(req, res) {
  if (tooMany(req)) return fail(res, 429, 'Demasiados intentos. Esperá unos minutos.');
  let data;
  try {
    data = JSON.parse(await readBody(req, 50_000));
  } catch (err) {
    return fail(res, err.status ?? 400, 'No se entendió el pedido.');
  }
  if (!validSlug(data?.sucursal)) return fail(res, 400, 'Elegí la sucursal.');
  let order;
  let branch;
  try {
    order = await db.tx(async (q) => {
      // La fila de la sucursal se bloquea: dos clientes no se llevan la última unidad.
      branch = (await q.query(`${BRANCH} where slug = $1 for update`, [data.sucursal])).rows[0];
      if (!branch || !open(branch)) throw Object.assign(new Error('Esa sucursal no está tomando pedidos ahora.'), { user: true });
      const menu = await liveMenu(q, branch);
      const { items, total } = checkCart(menu, data.items);
      if (total !== data.total) throw Object.assign(new Error('Cambiaron los precios. Revisá el total y volvé a tocar PAGAR.'), { user: true });
      const row = { id: randomUUID(), token: randomBytes(18).toString('base64url'), items, total };
      const record = makeOrderRecord(menu, { number: null, items, total }, WEB_LETTER);
      await q.query('insert into orders (id, token, branch, items, record, total) values ($1, $2, $3, $4, $5, $6)', [row.id, row.token, branch.slug, JSON.stringify(items), record, total]);
      return row;
    });
  } catch (err) {
    if (err.user) return fail(res, 409, err.message);
    throw err;
  }
  try {
    const pay = await createPreference(tokenFor(branch.slug), { order, branch, site: SITE, expiresAt: Date.now() + PAY_WINDOW_MS });
    await db.query('update orders set pay_url = $2 where id = $1', [order.id, pay.url]);
    return send(res, 200, { pedido: order.token, pagar: pay.url });
  } catch (err) {
    console.error(err.message);
    await db.query("update orders set status = 'failed' where id = $1", [order.id]);
    return fail(res, 502, 'Mercado Pago no responde. No se cobró nada: probá de nuevo en un minuto.');
  }
}

async function showOrder(res, token) {
  const find = () => db.one('select o.*, b.name, b.address, b.files->>\'retiros.json\' as pickup from orders o join branches b on b.slug = o.branch where o.token = $1', [token]);
  let order = await find();
  if (!order) return fail(res, 404, 'No encontramos ese pedido.');
  if (order.status === 'pending' && order.pay_url) {
    await checkPayment(order, 3000).catch((err) => console.error(err.message));
    order = await find();
  }
  const age = Date.now() - order.created_at.getTime();
  let status = order.status;
  if (status === 'paid') {
    const state = parsePickupFile(order.pickup ?? '')?.status[orderKey(order.record)]?.state;
    status = order.record.paid.refunded ? 'refunded' : state === READY ? 'ready' : state === DELIVERED ? 'delivered' : state === REMOVED ? 'cancelled' : 'paid';
  } else if (status === 'pending' && age > PAY_WINDOW_MS) status = 'expired';
  send(res, 200, {
    status,
    number: order.number,
    total: order.total,
    at: order.paid_at ?? order.created_at,
    branch: { name: order.name, address: order.address },
    lines: orderSummary(order.record),
    pagar: status === 'pending' ? order.pay_url : null,
  });
}

// ---------- para la notebook de cada sucursal ----------
const UPLOADS = ['menu-datos.js', 'ventas-A.js', 'ventas-B.js', 'retiros.json', 'tienda.json', 'sucursal.json'];

async function localFile(req, res, url) {
  const slug = String(req.headers['x-fatboy-sucursal'] ?? '');
  if (!validSlug(slug) || !validBranchKey(MASTER, slug, req.headers['x-fatboy-clave'])) return send(res, 401, 'Clave incorrecta');
  if (url.searchParams.has('ping')) return send(res, 200, `fatboy ${slug}`);
  const name = url.searchParams.get('f') ?? '';

  if (req.method === 'POST') {
    if (!UPLOADS.includes(name)) return send(res, 404, 'No existe');
    const text = (await readBody(req, MAX_FILE)).toString('utf8');
    await db.query('insert into branches (slug) values ($1) on conflict do nothing', [slug]);
    if (name === 'sucursal.json' || name === 'tienda.json') {
      let data;
      try {
        data = JSON.parse(text.replace(/^\uFEFF/, ''));
      } catch {
        return send(res, 400, 'No es JSON');
      }
      if (name === 'sucursal.json') {
        await db.query('update branches set name = $2, address = $3 where slug = $1', [slug, String(data.name ?? '').slice(0, 60), String(data.address ?? '').slice(0, 120)]);
      } else {
        const until = Date.parse(data.until ?? '');
        await db.query('update branches set until = $2 where slug = $1', [slug, Number.isFinite(until) ? new Date(until) : null]);
      }
      return send(res, 200, 'ok');
    }
    if (name === 'menu-datos.js') {
      const data = parseMenuFile(text);
      if (!data) return send(res, 400, 'Menu incompleto');
      const { orderReset } = readSettings(data);
      // "Reiniciar numeración" del dashboard: se aplica una sola vez.
      await db.query('update branches set counter = 0, order_reset = $2 where slug = $1 and order_reset is distinct from $2 and $2::text is not null', [slug, orderReset]);
      await db.query('update branches set menu = $2, menu_tag = $3 where slug = $1', [slug, text, createHash('md5').update(text).digest('hex')]);
      return send(res, 200, 'ok');
    }
    await db.query('update branches set files = files || jsonb_build_object($2::text, $3::text) where slug = $1', [slug, name, text]);
    return send(res, 200, 'ok');
  }

  // Bajar pedidos es también la señal de que la sucursal está prendida.
  await db.query('update branches set seen_at = now() where slug = $1', [slug]);
  let body;
  const month = /^pedidos-C-(\d{4}-\d{2})\.json$/.exec(name)?.[1];
  if (month) {
    const { rows } = await db.query("select record from orders where branch = $1 and status = 'paid' and paid_at > now() - interval '70 days' order by paid_at", [slug]);
    const orders = rows.map((r) => r.record).filter((r) => monthKey(r.at) === month);
    if (!orders.length) return send(res, 404, 'No existe');
    body = serializeOrders(orders);
  } else if (name === 'ventas-C.js') {
    const branch = await findBranch(db, slug);
    const menu = branch && (await branchMenu(db, branch))?.menu;
    if (!menu) return send(res, 404, 'No existe');
    const orders = await stockOrders(db, slug, { pending: false });
    const last = orders.reduce((max, o) => Math.max(max, o.at.getTime()), 0);
    body = serializeSales(WEB_LETTER, webSalesSince(menu, orders), new Date(last).toISOString());
  } else return send(res, 404, 'No existe');
  const etag = `"${createHash('md5').update(body).digest('hex')}"`;
  if ((req.headers['if-none-match'] ?? '').includes(etag.slice(1, -1))) return send(res, 304, '', { ETag: etag });
  send(res, 200, body, { ETag: etag, 'Cache-Control': 'private, no-cache' });
}

// ---------- rutas ----------
async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;
  const get = req.method === 'GET' || req.method === 'HEAD';

  if (path === '/' && get) {
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: PAGE_TAG, 'X-Frame-Options': 'DENY' };
    return (req.headers['if-none-match'] ?? '').includes(PAGE_TAG.slice(1, -1)) ? send(res, 304, '', headers) : send(res, 200, PAGE, headers);
  }
  if (path === '/salud') return send(res, 200, 'ok');
  if (path === '/api/local') return localFile(req, res, url);
  if (path === '/api/sucursales' && get) {
    const { rows } = await db.query(`${BRANCH} where name <> '' order by name`);
    return send(res, 200, rows.map((b) => ({ id: b.slug, name: b.name, address: b.address, open: open(b) })));
  }
  if (path === '/api/menu' && get) {
    const slug = url.searchParams.get('sucursal');
    const branch = validSlug(slug) && (await findBranch(db, slug));
    const menu = branch && (await liveMenu(db, branch));
    if (!menu) return fail(res, 404, 'Esa sucursal todavía no tiene menú.');
    return send(res, 200, { open: open(branch), menu });
  }
  const photo = /^\/foto\/([a-z0-9-]+)\/([0-9a-f]{32})$/.exec(path);
  if (photo && get) {
    if (!menus.get(photo[1])?.photos.has(photo[2])) {
      const branch = await findBranch(db, photo[1]);
      if (branch) await branchMenu(db, branch);
    }
    const file = menus.get(photo[1])?.photos.get(photo[2]);
    return file ? send(res, 200, file.body, { 'Content-Type': file.type, 'Cache-Control': 'public, max-age=31536000, immutable' }) : fail(res, 404, 'No existe');
  }
  if (path === '/api/pedido' && req.method === 'POST') return createOrder(req, res);
  const order = /^\/api\/pedido\/([\w-]{24})$/.exec(path);
  if (order && get) return showOrder(res, order[1]);
  if (path === '/api/mp' && req.method === 'POST') {
    // El aviso no se toma como prueba de nada: se le pregunta a Mercado Pago.
    let data = {};
    try {
      data = JSON.parse(await readBody(req, 50_000)) ?? {};
    } catch {}
    const id = String(data.data?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '');
    const type = data.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic');
    const slug = url.searchParams.get('sucursal');
    if (type === 'payment' && /^\d{1,20}$/.test(id) && validSlug(slug)) {
      try {
        await settle(await getPayment(tokenFor(slug), id));
      } catch (err) {
        if (err.status !== 404) throw err; // con un 500 Mercado Pago vuelve a avisar
      }
    }
    return send(res, 200, 'ok');
  }
  fail(res, 404, 'No existe');
}

const server = createServer((req, res) => {
  route(req, res).catch((err) => {
    console.error(req.method, req.url.split('?')[0], err.message);
    if (!res.headersSent) fail(res, err.status ?? 500, 'Algo falló de nuestro lado. Probá de nuevo en un momento.');
    else res.destroy();
  });
});
server.listen(Number(process.env.PORT) || 8080, () => console.log('Tienda FATBOY andando'));

// Si la base todavía no está lista se reintenta: la página igual responde.
(async () => {
  for (;;) {
    try {
      await db.migrate();
      break;
    } catch (err) {
      console.error('Esperando la base de datos:', err.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  console.log('Base de datos lista');
  setInterval(() => sweep().catch((err) => console.error(err.message)), 60_000);
})();
if (String(MASTER ?? '').replace(/[^A-Za-z0-9]/g, '').length < 12) console.error('Falta CLAVE_MAESTRA (12 letras o números como mínimo): ninguna sucursal se puede conectar.');
if (!process.env.MP_ACCESS_TOKEN) console.error('Falta MP_ACCESS_TOKEN: las sucursales aparecen cerradas.');
process.on('SIGTERM', () => server.close(() => process.exit(0)));
