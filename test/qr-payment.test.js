import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import {
  createState,
  handleInput,
  tick,
  optionsFor,
  cartTotal,
  paymentEvent,
  secondsUntilIdle,
  QR_TIMEOUT_MS,
  QR_CANCEL_WAIT_MS,
  IDLE_TIMEOUT_MS,
} from '../src/kiosk.js';
import { newPaymentRef, orderOutcome, pendingEntry, qrSvg } from '../src/qr-pay.js';
import { makeOrderRecord } from '../src/sales.js';
import { soundFor } from '../src/sound.js';

const press = (state, ...inputs) => inputs.reduce((s, i) => handleInput(s, i, 1000), state);

function atCheckout(qrReady = true) {
  const s = press({ ...createState(MENU, 0), qrReady }, 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'left', 'confirm');
  assert.equal(s.screen, 'checkout');
  return s;
}

function atQr() {
  const s = press(atCheckout(), 'right', 'right', 'confirm');
  assert.equal(s.screen, 'qr');
  return { ...s, payment: { ...s.payment, ref: 'REF' } };
}

const waiting = () => paymentEvent(atQr(), 'REF', { type: 'ready', id: 'ORD1', qr: 'datos' }, 1000);

test('QR solo se puede elegir con Mercado Pago configurado', () => {
  assert.equal(optionsFor(atCheckout(false)).find((o) => o.id === 'qr').available, false);
  assert.equal(press(atCheckout(false), 'right', 'right', 'confirm').screen, 'checkout');
  assert.equal(optionsFor(atCheckout()).find((o) => o.id === 'qr').available, true);
});

test('el pedido no se confirma apretando botones: solo cuando se paga', () => {
  let s = waiting();
  assert.equal(s.payment.phase, 'waiting');
  s = press(s, 'confirm', 'confirm', 'right');
  assert.equal(s.screen, 'qr');
  assert.equal(s.order, null);

  const total = cartTotal(s);
  const items = s.cart;
  const done = paymentEvent(s, 'REF', { type: 'paid', id: 'ORD1', method: 'debit_card' }, 5000);
  assert.equal(done.screen, 'done');
  assert.equal(done.order.total, total);
  assert.deepEqual(done.order.items, items);
  assert.deepEqual(done.order.paid, { by: 'qr', id: 'ORD1', method: 'debit_card' });
  assert.deepEqual(done.cart, []);
  assert.equal(done.payment, null);
  assert.equal(soundFor(s, done, null), 'fanfare');
});

test('la novedad de otro pago no toca el que está en pantalla', () => {
  const s = waiting();
  assert.equal(paymentEvent(s, 'OTRO', { type: 'paid', id: 'ORD2' }, 2000), s);
  const checkout = atCheckout();
  assert.equal(paymentEvent(checkout, 'REF', { type: 'paid', id: 'ORD1' }, 2000), checkout);
});

test('"volver" espera la confirmación; si justo se pagó, el pedido sale', () => {
  const s = press(waiting(), 'back');
  assert.equal(s.screen, 'qr');
  assert.equal(s.payment.phase, 'cancelling');
  const back = paymentEvent(s, 'REF', { type: 'cancelled' }, 2000);
  assert.equal(back.screen, 'checkout');
  assert.equal(back.cart.length, 1);
  assert.equal(paymentEvent(s, 'REF', { type: 'paid', id: 'ORD1' }, 2000).screen, 'done');
});

test('"volver" antes de que llegue el QR también lo cancela', () => {
  const s = paymentEvent(press(atQr(), 'back'), 'REF', { type: 'ready', id: 'ORD1', qr: 'x' }, 2000);
  assert.equal(s.payment.phase, 'cancelling');
  assert.equal(s.payment.id, 'ORD1');
});

test('el QR no se corta a los 30 s de reposo, sino a los 3 minutos', () => {
  const s = waiting();
  assert.equal(tick(s, 1000 + IDLE_TIMEOUT_MS * 2), s);
  assert.equal(secondsUntilIdle(s, 1000), QR_TIMEOUT_MS / 1000);
  const late = tick(s, 1000 + QR_TIMEOUT_MS);
  assert.equal(late.payment.phase, 'cancelling');
  assert.match(paymentEvent(late, 'REF', { type: 'cancelled' }, 200_000).message, /No se cobró nada/);
});

test('sin respuesta de Mercado Pago manda a la caja y todavía acepta el pago', () => {
  const cancelling = press(waiting(), 'back');
  const s = tick(cancelling, 1000 + QR_CANCEL_WAIT_MS);
  assert.equal(s.payment.phase, 'unknown');
  assert.equal(paymentEvent(s, 'REF', { type: 'paid', id: 'ORD1' }, 40_000).screen, 'done');
  assert.equal(press(s, 'confirm').screen, 'attract');
  assert.equal(tick(s, 1000 + QR_CANCEL_WAIT_MS + IDLE_TIMEOUT_MS).screen, 'attract');
});

test('si no se puede crear el QR, se vuelve a elegir cómo pagar', () => {
  const s = paymentEvent(atQr(), 'REF', { type: 'failed' }, 2000);
  assert.equal(s.payment.phase, 'error');
  assert.equal(press(s, 'confirm').screen, 'checkout');
  assert.equal(press(s, 'back').cart.length, 1);
});

test('solo "processed" cuenta como pagado', () => {
  assert.equal(orderOutcome('processed'), 'paid');
  for (const s of ['canceled', 'expired', 'refunded']) assert.equal(orderOutcome(s), 'cancelled');
  for (const s of ['created', 'action_required', 'algo_nuevo', undefined]) assert.equal(orderOutcome(s), 'pending');
});

test('la referencia es única y con caracteres que acepta Mercado Pago', () => {
  assert.match(newPaymentRef('A'), /^[A-Za-z0-9_-]{1,64}$/);
  assert.notEqual(newPaymentRef('A'), newPaymentRef('A'));
});

test('el registro de ventas marca lo pagado con QR y el pendiente no guarda fotos', () => {
  const s = atQr();
  const order = { number: 'A001', items: s.cart, total: 100 };
  assert.equal('paid' in makeOrderRecord(MENU, order, 'A'), false);
  assert.deepEqual(makeOrderRecord(MENU, { ...order, paid: { by: 'qr', id: 'ORD1', method: null } }, 'A').paid, { by: 'qr', id: 'ORD1', method: null });
  const menu = { ...MENU, burgers: MENU.burgers.map((b) => ({ ...b, image: 'data:foto' })) };
  assert.doesNotMatch(JSON.stringify(pendingEntry({ ref: 'R', id: 'ORD1', items: s.cart, total: 1, menu })), /data:foto/);
});

test('el QR se dibuja', () => {
  assert.match(qrSvg('00020101021243650016COM.MERCADOLIBRE'), /^<svg viewBox="0 0 \d+ \d+".*<path d="M0 0h1/);
});
