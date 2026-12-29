// Stock por artículo.
//
// En el dashboard se carga cuántas unidades hay (`stock`) y la hora en que se
// cargaron (`stockSetAt`). Cada kiosco cuenta lo que vende de ese stock y lo
// guarda en su propio archivo, `ventas-A.js`, `ventas-B.js` o `ventas-C.js`, en la carpeta
// del kiosco. Lo que queda = stock - ventas de todos los kioscos. Al llegar a
// 0 el artículo aparece agotado solo.
//
// Las ventas se cuentan por "carga": si en el dashboard se vuelve a cargar el
// stock, cambia `stockSetAt` y la cuenta arranca de cero.

export const SALES_GLOBAL = 'FATBOY_VENTAS';
// A y B son los kioscos del local; C es la tienda online (web/).
export const KIOSK_LETTERS = ['A', 'B', 'C'];
export const salesFile = (letter) => `ventas-${letter}.js`;

export function stockKey(category, id) {
  return `${category}:${id}`;
}

/** Ventas de un kiosco: { sold: { "sides:papas": { stamp, count } } } */
export function emptySales() {
  return { sold: {} };
}

function stockItems(menu, item) {
  const out = [];
  const burger = menu.burgers.find((b) => b.id === item.burgerId);
  const side = menu.sides.find((s) => s.id === item.sideId);
  const sauce = (menu.sauces ?? []).find((s) => s.id === item.sauceId);
  const drink = menu.drinks.find((d) => d.id === item.drinkId);
  if (burger) out.push(['burgers', burger]);
  if (side) out.push(['sides', side]);
  if (sauce) out.push(['sauces', sauce]);
  if (drink) out.push(['drinks', drink]);
  for (const id of item.extraIds ?? []) {
    const extra = (menu.extras ?? []).find((e) => e.id === id);
    if (extra) out.push(['extras', extra]);
  }
  return out.filter(([, i]) => i.stock != null);
}

/** Suma al registro las unidades vendidas en un pedido. */
export function recordSale(sales, menu, orderItems) {
  const sold = { ...(sales?.sold ?? {}) };
  for (const orderItem of orderItems) {
    for (const [cat, item] of stockItems(menu, orderItem)) {
      const key = stockKey(cat, item.id);
      const stamp = item.stockSetAt ?? '';
      const prev = sold[key]?.stamp === stamp ? sold[key].count : 0;
      sold[key] = { stamp, count: prev + 1 };
    }
  }
  return { sold };
}

/** Unidades vendidas de un artículo, sumando todos los kioscos. */
export function soldCount(allSales, category, item) {
  const key = stockKey(category, item.id);
  const stamp = item.stockSetAt ?? '';
  let total = 0;
  for (const sales of Object.values(allSales ?? {})) {
    const entry = sales?.sold?.[key];
    if (entry && entry.stamp === stamp && Number.isFinite(entry.count)) total += entry.count;
  }
  return total;
}

export function stockLeft(allSales, category, item) {
  if (item.stock == null) return null;
  return Math.max(0, item.stock - soldCount(allSales, category, item));
}

/**
 * Menú que usa el kiosco: cada artículo con stock lleva `stockLeft`
 * (lo que queda) y, si llegó a 0, `available: false`.
 */
export function applyStock(menu, allSales) {
  const map = (category) =>
    (menu[category] ?? []).map((item) => {
      const left = stockLeft(allSales, category, item);
      if (left == null) return item;
      return { ...item, stockLeft: left, available: item.available !== false && left > 0 };
    });
  return {
    ...menu,
    ...Object.fromEntries(['burgers', 'sides', 'sauces', 'drinks', 'extras'].map((cat) => [cat, map(cat)])),
  };
}

/** Texto de `ventas-X.js`. */
export function serializeSales(letter, sales, savedAt = new Date().toISOString()) {
  const data = { kiosk: letter, savedAt, sold: sales.sold };
  return (
    `// Ventas con stock del kiosco ${letter}. Lo escribe el kiosco: no editar.\n` +
    `(window.${SALES_GLOBAL} = window.${SALES_GLOBAL} || {})[${JSON.stringify(letter)}] = ${JSON.stringify(data)};\n`
  );
}

export function parseSalesFile(text) {
  const start = text.indexOf('= {');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const data = JSON.parse(text.slice(start + 2, end + 1));
    if (!data || typeof data.sold !== 'object') return null;
    return { sold: data.sold, savedAt: typeof data.savedAt === 'string' ? data.savedAt : null };
  } catch {
    return null;
  }
}
