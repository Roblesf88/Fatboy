// Mercado Pago Checkout Pro. El Access Token vive solo en el servidor
// (variable MP_ACCESS_TOKEN; con una cuenta distinta por sucursal,
// MP_ACCESS_TOKEN_NOMBRE_DE_SUCURSAL).

const TEST_API = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.FATBOY_MP_API ?? '') ? process.env.FATBOY_MP_API : null;
const API = TEST_API ?? 'https://api.mercadopago.com';

export function tokenFor(slug, env = process.env) {
  return (env[`MP_ACCESS_TOKEN_${slug.toUpperCase().replace(/-/g, '_')}`] || env.MP_ACCESS_TOKEN || '').trim();
}

async function call(token, method, path, body, key) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(key ? { 'X-Idempotency-Key': key } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw Object.assign(new Error(`Mercado Pago respondió ${res.status} en ${path.split('?')[0]}`), { status: res.status });
  return res.json();
}

/** Crea el pago y devuelve la dirección a la que se manda al cliente. */
export async function createPreference(token, { order, branch, site, expiresAt }) {
  const back = `${site}/?pedido=${order.token}`;
  // Efectivo (Rapipago, Pago Fácil) y cajero tardan días en acreditarse.
  // Crédito: el local prefiere no aceptarlo (comisión); se habilita con MP_CREDITO=si.
  const excluded = ['ticket', 'atm', ...(process.env.MP_CREDITO === 'si' ? [] : ['credit_card'])];
  const data = await call(token, 'POST', '/checkout/preferences', {
    items: [{ id: 'pedido', title: `Pedido FATBOY · retira en ${branch.name}`.slice(0, 250), quantity: 1, currency_id: 'ARS', unit_price: order.total }],
    external_reference: order.id,
    back_urls: { success: back, pending: back, failure: back },
    auto_return: 'approved',
    notification_url: `${site}/api/mp?sucursal=${branch.slug}`,
    payment_methods: { excluded_payment_types: excluded.map((id) => ({ id })), installments: 1 },
    binary_mode: true,
    statement_descriptor: 'FATBOY',
    expires: true,
    expiration_date_to: new Date(expiresAt).toISOString().replace('Z', '+00:00'),
  }, order.id);
  const url = new URL(data.init_point);
  if (!TEST_API && (url.protocol !== 'https:' || !/(^|\.)mercadopago\.com(\.ar)?$/.test(url.hostname))) throw new Error('Mercado Pago devolvió una dirección inesperada');
  return { id: String(data.id), url: url.href };
}

export const getPayment = (token, id) => call(token, 'GET', `/v1/payments/${encodeURIComponent(id)}`);

export async function findPayments(token, orderId) {
  const data = await call(token, 'GET', `/v1/payments/search?sort=date_created&criteria=desc&external_reference=${encodeURIComponent(orderId)}`);
  return Array.isArray(data.results) ? data.results : [];
}
