// Tienda online para el celular (fatboy.com.ar).
//
//   sucursal -> menú -> combo -> pedido -> Mercado Pago -> número para retirar
//
// Los precios que se ven salen del menú de la sucursal; el servidor
// (web/server.js) los vuelve a calcular antes de cobrar.

import { burgerPrice, describeItem, formatPrice, itemPrice, sizeOptions, startingPrice, MAX_EXTRAS } from './kiosk.js';
import { burgerSvg, logoSvg } from './burger-art.js';

const root = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CART_KEY = 'fatboy.tienda.carrito';
const ORDERS_KEY = 'fatboy.tienda.pedidos';
const KEEP_ORDERS_MS = 24 * 60 * 60_000;
const NONE = { sides: 'ninguno', drinks: 'ninguna', sauces: 'sin-salsa' };

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const ui = {
  screen: 'loading', // loading | branches | menu | order | error
  branches: [],
  branch: null, // { id, name, address, open }
  menu: null,
  cart: [], // combos: { burgerId, sizeId, sideId, sauceId, drinkId, extraIds }
  draft: null, // combo que se está armando
  sheet: null, // 'combo' | 'cart' | null
  busy: false,
  error: '',
  order: null, // respuesta de /api/pedido/…
  token: null,
};

const savedOrders = () => {
  const list = load(ORDERS_KEY, []);
  return Array.isArray(list) ? list.filter((o) => o?.token && Date.now() - o.at < KEEP_ORDERS_MS) : [];
};

async function api(path, body) {
  let res;
  try {
    res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  } catch {
    throw new Error('No hay conexión. Revisá internet y probá de nuevo.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Algo falló. Probá de nuevo.'), { status: res.status });
  return data;
}

// ---------- pantallas ----------
const art = (item, size, patties = 2) =>
  item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy">` : burgerSvg({ color: item.color ?? '#3fd8ff', patties, size });

function renderBranches() {
  const orders = savedOrders();
  return `
    <header class="hero">${logoSvg(150)}<h1>PEDÍ Y RETIRÁ</h1><p>Pagás desde el celular y lo buscás en el local.</p></header>
    ${orders
      .map((o) => `<button class="my-order" data-action="open-order" data-token="${esc(o.token)}"><b>${esc(o.number ? `TU PEDIDO ${o.number}` : 'TU ÚLTIMO PEDIDO')}</b><span>${esc(o.branch)} · VER ▶</span></button>`)
      .join('')}
    <h2>¿DÓNDE RETIRÁS?</h2>
    <ul class="branches">
      ${ui.branches
        .map(
          (b) => `
        <li><button class="branch ${b.open ? '' : 'closed'}" data-action="branch" data-id="${esc(b.id)}">
          <b>${esc(b.name)}</b><span>${esc(b.address)}</span>
          <em>${b.open ? 'ABIERTO' : 'CERRADO AHORA'}</em>
        </button></li>`,
        )
        .join('')}
    </ul>
    ${ui.branches.length ? '' : '<p class="empty">Todavía no hay sucursales tomando pedidos.</p>'}`;
}

const inCart = (field, id) => ui.cart.filter((c) => (Array.isArray(c[field]) ? c[field].includes(id) : c[field] === id)).length;
const soldOut = (item, field) => item.available === false || (item.stockLeft != null && item.stockLeft - inCart(field, item.id) <= 0);

function renderMenu() {
  const { menu, branch } = ui;
  return `
    <header class="top">
      <button class="back" data-action="branches" aria-label="Cambiar sucursal">◀</button>
      <div><small>RETIRÁS EN</small><b>${esc(branch.name)}</b></div>
      ${logoSvg(48)}
    </header>
    ${branch.open ? '' : '<p class="notice">Esta sucursal está cerrada ahora. Podés mirar el menú, pero no comprar.</p>'}
    <h2>ELEGÍ TU BURGER</h2>
    <ul class="burgers">
      ${menu.burgers
        .map((b) => {
          const out = soldOut(b, 'burgerId');
          return `
        <li><button class="burger ${out ? 'out' : ''}" style="--c:${esc(b.color)}" data-action="burger" data-id="${esc(b.id)}" ${out ? 'disabled' : ''}>
          <span class="pic">${art(b, 110)}</span>
          <span class="info"><b>${esc(b.name)}</b><span>${esc(b.tagline)}</span><strong>${out ? 'AGOTADA' : `${sizeOptions(b).length > 1 ? 'desde ' : ''}${formatPrice(startingPrice(b))}`}</strong></span>
        </button></li>`;
        })
        .join('')}
    </ul>
    ${menu.burgers.length ? '' : '<p class="empty">Esta sucursal todavía no cargó sus precios.</p>'}
    ${ui.cart.length ? `<button class="cart-bar" data-action="cart"><span>VER PEDIDO (${ui.cart.length})</span><b>${formatPrice(cartSum())}</b></button>` : ''}`;
}

const cartSum = () => ui.cart.reduce((sum, item) => sum + itemPrice(ui.menu, item), 0);

function choices(title, name, field, items, { multi = false } = {}) {
  if (!items.length) return '';
  const value = ui.draft[field];
  return `
    <fieldset><legend>${title}</legend>
      ${items
        .map((item) => {
          const on = multi ? value.includes(item.id) : value === item.id;
          const out = name !== 'size' && soldOut(item, field);
          const price = name === 'size' ? formatPrice(item.price) : item.price ? `+ ${formatPrice(item.price)}` : '';
          return `<label class="choice ${on ? 'on' : ''} ${out ? 'out' : ''}"><input type="${multi ? 'checkbox' : 'radio'}" name="${name}" data-field="${field}" value="${esc(item.id)}" ${on ? 'checked' : ''} ${out ? 'disabled' : ''}><span>${esc(item.name)}</span><b>${out ? 'SIN STOCK' : price}</b></label>`;
        })
        .join('')}
    </fieldset>`;
}

function renderCombo() {
  const { menu, draft } = ui;
  const burger = menu.burgers.find((b) => b.id === draft.burgerId);
  const sizes = sizeOptions(burger).map((s) => ({ ...s, price: burgerPrice(burger, s.id) }));
  const patties = sizes.find((s) => s.id === draft.sizeId)?.patties || 1;
  return `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(burger.name)}" style="--c:${esc(burger.color)}">
      <button class="close" data-action="close" aria-label="Cerrar">✕</button>
      <div class="sheet-body">
        <div class="combo-head"><span class="pic">${art(burger, 150, patties)}</span><h2>${esc(burger.name)}</h2><p>${esc(burger.tagline)}</p></div>
        ${sizes.length > 1 ? choices('TAMAÑO', 'size', 'sizeId', sizes) : ''}
        ${choices('ACOMPAÑAMIENTO', 'side', 'sideId', menu.sides)}
        ${choices('SALSA', 'sauce', 'sauceId', menu.sauces)}
        ${choices('BEBIDA', 'drink', 'drinkId', menu.drinks)}
        ${choices(`EXTRAS · HASTA ${MAX_EXTRAS}`, 'extra', 'extraIds', menu.extras, { multi: true })}
      </div>
      <div class="sheet-foot"><button class="go" data-action="add">AGREGAR · ${formatPrice(itemPrice(menu, draft))}</button></div>
    </div>`;
}

function renderCart() {
  return `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Tu pedido">
      <button class="close" data-action="close" aria-label="Cerrar">✕</button>
      <div class="sheet-body">
        <h2>TU PEDIDO</h2>
        <ul class="lines">
          ${ui.cart
            .map((item, i) => `<li><span>${esc(describeItem(ui.menu, item))}</span><b>${formatPrice(itemPrice(ui.menu, item))}</b><button data-action="remove" data-i="${i}" aria-label="Quitar">✕</button></li>`)
            .join('')}
        </ul>
        <button class="more" data-action="close">+ AGREGAR OTRA</button>
        <p class="pickup-at">Retirás en <b>${esc(ui.branch.name)}</b><br>${esc(ui.branch.address)}</p>
        <p class="total"><span>TOTAL</span><b>${formatPrice(cartSum())}</b></p>
        ${ui.error ? `<p class="error" role="alert">${esc(ui.error)}</p>` : ''}
      </div>
      <div class="sheet-foot">
        <button class="go" data-action="pay" ${ui.busy || !ui.branch.open ? 'disabled' : ''}>${ui.busy ? 'ABRIENDO MERCADO PAGO…' : ui.branch.open ? 'PAGAR CON MERCADO PAGO' : 'SUCURSAL CERRADA'}</button>
      </div>
    </div>`;
}

const STATUS = {
  pending: ['ESPERANDO EL PAGO', 'Apenas Mercado Pago lo confirme, acá aparece tu número.'],
  paid: ['EN PREPARACIÓN', 'Dejá esta pantalla abierta: te avisa cuando esté listo.'],
  ready: ['¡LISTO PARA RETIRAR!', 'Mostrá este número en el mostrador.'],
  delivered: ['ENTREGADO', '¡Gracias! Que lo disfrutes.'],
  expired: ['NO SE COMPLETÓ EL PAGO', 'No te cobramos nada por este pedido. Podés hacerlo de nuevo.'],
  failed: ['NO SE COMPLETÓ EL PAGO', 'No te cobramos nada por este pedido. Podés hacerlo de nuevo.'],
  cancelled: ['PEDIDO CANCELADO', 'El local canceló este pedido. Mostrá esta pantalla en el mostrador para que te devuelvan el pago.'],
  refunded: ['PAGO DEVUELTO', 'Mercado Pago te devolvió el dinero de este pedido.'],
};

function renderOrder() {
  const o = ui.order;
  if (!o) return `<header class="hero">${logoSvg(130)}<p>${esc(ui.error || 'Buscando tu pedido…')}</p></header><button class="more" data-action="branches">VOLVER AL INICIO</button>`;
  const [title, text] = STATUS[o.status] ?? STATUS.pending;
  return `
    <section class="ticket is-${esc(o.status)}">
      ${logoSvg(90)}
      ${o.number ? `<p class="kicker">TU NÚMERO</p><p class="number">${esc(o.number)}</p>` : ''}
      <h1 aria-live="polite">${title}</h1>
      <p>${text}</p>
      ${o.pagar ? `<a class="go" href="${esc(o.pagar)}">IR A PAGAR</a>` : ''}
      <div class="detail">
        <p>Retirás en <b>${esc(o.branch.name)}</b><br><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`FATBOY ${o.branch.address}`)}" target="_blank" rel="noopener">${esc(o.branch.address)}</a></p>
        <ul>${o.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        <p class="total"><span>${o.number ? 'PAGADO' : 'TOTAL'}</span><b>${formatPrice(o.total)}</b></p>
      </div>
      ${ui.error ? `<p class="error">${esc(ui.error)}</p>` : ''}
    </section>
    <button class="more" data-action="branches">HACER OTRO PEDIDO</button>`;
}

function render() {
  const sheet = root.querySelector('.sheet-body');
  const scroll = sheet?.scrollTop ?? 0;
  const html = {
    loading: () => `<header class="hero">${logoSvg(150)}<p>Cargando…</p></header>`,
    error: () => `<header class="hero">${logoSvg(150)}<p>${esc(ui.error)}</p></header><button class="more" data-action="branches">PROBAR DE NUEVO</button>`,
    branches: renderBranches,
    menu: renderMenu,
    order: renderOrder,
  }[ui.screen]();
  const layer = ui.screen === 'menu' && ui.sheet ? `<div class="backdrop" data-action="close"></div>${ui.sheet === 'combo' ? renderCombo() : renderCart()}` : '';
  root.innerHTML = html + layer;
  document.body.classList.toggle('no-scroll', Boolean(layer));
  if (sheet && layer) root.querySelector('.sheet-body').scrollTop = scroll;
}

// ---------- acciones ----------
async function showBranches() {
  Object.assign(ui, { screen: ui.branches.length ? 'branches' : 'loading', sheet: null, error: '', token: null, order: null });
  history.replaceState(null, '', '/');
  render();
  try {
    ui.branches = await api('/api/sucursales');
    ui.screen = 'branches';
  } catch (err) {
    Object.assign(ui, { screen: 'error', error: err.message });
  }
  render();
}

/** Saca del carrito lo que ya no está en el menú de la sucursal. */
function keepValid(cart, menu) {
  const has = (cat, id) => menu[cat].some((i) => i.id === id);
  return (Array.isArray(cart) ? cart : []).filter(
    (c) => has('burgers', c?.burgerId) && has('sides', c.sideId) && has('sauces', c.sauceId) && has('drinks', c.drinkId) && (c.extraIds ?? []).every((id) => has('extras', id)),
  );
}

async function loadMenu() {
  const data = await api(`/api/menu?sucursal=${encodeURIComponent(ui.branch.id)}`);
  ui.menu = data.menu;
  ui.branch = { ...ui.branch, open: data.open };
  ui.cart = keepValid(ui.cart, ui.menu);
}

async function openBranch(id) {
  ui.branch = ui.branches.find((b) => b.id === id);
  const saved = load(CART_KEY, null);
  ui.cart = saved?.branch === id ? saved.items : [];
  ui.screen = 'loading';
  render();
  try {
    await loadMenu();
    ui.screen = 'menu';
  } catch (err) {
    Object.assign(ui, { screen: 'error', error: err.message });
  }
  render();
  window.scrollTo(0, 0);
}

function openBurger(id) {
  const burger = ui.menu.burgers.find((b) => b.id === id);
  const sizes = sizeOptions(burger);
  ui.draft = {
    burgerId: id,
    sizeId: (sizes.find((s) => s.id === 'doble') ?? sizes[0]).id,
    sideId: NONE.sides,
    sauceId: NONE.sauces,
    drinkId: NONE.drinks,
    extraIds: [],
  };
  ui.sheet = 'combo';
  render();
}

const saveCart = () => save(CART_KEY, { branch: ui.branch.id, items: ui.cart });

async function pay() {
  if (ui.busy) return;
  Object.assign(ui, { busy: true, error: '' });
  render();
  try {
    const { pedido, pagar } = await api('/api/pedido', { sucursal: ui.branch.id, items: ui.cart, total: cartSum() });
    save(ORDERS_KEY, [{ token: pedido, at: Date.now(), branch: ui.branch.name, number: null }, ...savedOrders()].slice(0, 5));
    // Con "atrás" desde Mercado Pago se vuelve a este pedido.
    history.replaceState(null, '', `/?pedido=${pedido}`);
    location.href = pagar;
    return;
  } catch (err) {
    ui.error = err.message;
    if (err.status === 409) await loadMenu().catch(() => {});
    if (!ui.cart.length) ui.error = 'Eso ya no está disponible. Elegí otra cosa.';
  }
  ui.busy = false;
  render();
}

async function openOrder(token) {
  Object.assign(ui, { screen: 'order', token, order: null, error: '', busy: false, sheet: null });
  render();
  await refreshOrder();
}

async function refreshOrder() {
  const token = ui.token;
  try {
    const order = await api(`/api/pedido/${encodeURIComponent(token)}`);
    if (ui.token !== token) return;
    const before = ui.order?.status;
    Object.assign(ui, { order, error: '' });
    if (order.number) {
      const orders = savedOrders();
      const mine = orders.find((o) => o.token === token);
      if (mine && !mine.number) {
        mine.number = order.number;
        save(ORDERS_KEY, orders);
        save(CART_KEY, null); // recién pagado: el carrito ya se usó
      }
    }
    if (order.status === 'ready' && before && before !== 'ready') navigator.vibrate?.([300, 150, 300]);
  } catch (err) {
    if (ui.token !== token) return;
    ui.error = err.message;
  }
  render();
}

// Mientras se ve un pedido sin entregar, se actualiza solo.
setInterval(() => {
  const done = ['delivered', 'expired', 'failed', 'refunded'].includes(ui.order?.status);
  if (ui.screen === 'order' && !done && document.visibilityState === 'visible') refreshOrder();
}, 5000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ui.screen === 'order') refreshOrder();
});

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id, i, token } = el.dataset;
  if (action === 'branches') showBranches();
  if (action === 'branch') openBranch(id);
  if (action === 'burger') openBurger(id);
  if (action === 'cart') Object.assign(ui, { sheet: 'cart', error: '' }), render();
  if (action === 'close') (ui.sheet = null), render();
  if (action === 'add') {
    ui.cart.push(ui.draft);
    ui.sheet = null;
    saveCart();
    render();
  }
  if (action === 'remove') {
    ui.cart.splice(Number(i), 1);
    if (!ui.cart.length) ui.sheet = null;
    saveCart();
    render();
  }
  if (action === 'pay') pay();
  if (action === 'open-order') {
    history.replaceState(null, '', `/?pedido=${token}`);
    openOrder(token);
  }
});

root.addEventListener('change', (e) => {
  const { field } = e.target.dataset;
  if (!field) return;
  if (field === 'extraIds') {
    const chosen = ui.draft.extraIds.filter((x) => x !== e.target.value);
    if (e.target.checked && chosen.length < MAX_EXTRAS) chosen.push(e.target.value);
    ui.draft.extraIds = chosen;
  } else ui.draft[field] = e.target.value;
  render();
});

window.addEventListener('pageshow', (e) => {
  // Volver con "atrás" desde Mercado Pago: la página puede venir congelada.
  if (!e.persisted) return;
  const token = new URLSearchParams(location.search).get('pedido');
  if (token) openOrder(token);
});

const startToken = new URLSearchParams(location.search).get('pedido');
if (startToken) openOrder(startToken);
else showBranches();
