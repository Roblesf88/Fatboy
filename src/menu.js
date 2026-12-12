// Datos del menú del kiosco.
//
// Fuente: menú online de FATBOY (fatboyburgers.ola.click), diciembre 2026.
// El menú online publica un precio por combo (hoy casi todo es doble); acá
// se toma como precio de esa versión. Simple y triple se ofrecen para todas
// las burgers con precios "A CONFIRMAR" (estimados de ejemplo, igual que las
// bebidas) que se van a poder editar desde el dashboard.
//
// Más adelante el dashboard de administración va a editar estos mismos
// campos (`available` para suspender por falta de stock y `prices`/`price`
// para precios), así que conviene mantener esta forma.
//
// Precios en pesos, enteros.

export const SIZES = [
  { id: 'simple', name: 'Simple', patties: 1 },
  { id: 'doble', name: 'Doble', patties: 2 },
  { id: 'triple', name: 'Triple', patties: 3 },
  { id: 'unica', name: 'Única', patties: 0 },
];

export const MENU = {
  burgers: [
    {
      id: 'bacon',
      name: 'Bacon Burger',
      tagline: 'Cheddar, bacon ahumado y cebolla crispy.',
      color: '#ff3fa4',
      stats: { queso: 4, bacon: 5, crunch: 4 },
      // doble: menú online. simple / triple: A CONFIRMAR.
      prices: { simple: 17500, doble: 19500, triple: 21500 },
      available: true,
    },
    {
      id: 'classic',
      name: 'Classic Burger',
      tagline: 'Cheddar, tomate, lechuga y cebolla morada.',
      color: '#3fd8ff',
      stats: { queso: 4, bacon: 0, crunch: 2 },
      prices: { simple: 16500, doble: 18500, triple: 20500 },
      available: true,
    },
    {
      id: 'cuarto-de-libra',
      name: 'Cuarto de Libra',
      tagline: 'Pepinos dulces, cebolla, mostaza y ketchup.',
      color: '#ffb400',
      stats: { queso: 4, bacon: 0, crunch: 2 },
      prices: { simple: 16700, doble: 18700, triple: 20700 },
      available: true,
    },
    {
      id: 'cheese',
      name: 'Cheese Burger',
      tagline: 'Medallón y cheddar. Nada más, nada menos.',
      color: '#ffe14f',
      stats: { queso: 5, bacon: 0, crunch: 1 },
      // simple: combo infantil del menú online. doble: menú online. triple: A CONFIRMAR.
      prices: { simple: 16500, doble: 18000, triple: 20000 },
      available: true,
    },
    {
      id: 'smash-onion',
      name: 'Smash Onion',
      tagline: 'Smash con cebolla en juliana y cheddar.',
      color: '#ff6a2b',
      stats: { queso: 4, bacon: 0, crunch: 3 },
      prices: { simple: 16300, doble: 18300, triple: 20300 },
      available: true,
    },
    {
      id: 'veggie',
      name: 'Veggie Burger',
      tagline: 'Medallón de choclo, espinaca y arroz yamaní, mayo de albahaca.',
      color: '#7cff4f',
      stats: { queso: 2, bacon: 0, crunch: 2 },
      prices: { simple: 16000, doble: 18000, triple: 20000 },
      available: true,
    },
    {
      id: 'triple-cheese-bacon',
      name: 'Triple Cheese & Bacon',
      tagline: 'PREMIUM. Tres medallones, bacon y seis cheddar.',
      color: '#b44dff',
      stats: { queso: 5, bacon: 5, crunch: 3 },
      prices: { triple: 21500 },
      available: true,
    },
    {
      id: 'pesto',
      name: 'Pesto Burger',
      tagline: 'PREMIUM. Cheddar, tomate, provoleta frita y pesto.',
      color: '#2bffb4',
      stats: { queso: 5, bacon: 0, crunch: 3 },
      // doble: menú online. simple / triple: A CONFIRMAR.
      prices: { simple: 20000, doble: 22000, triple: 24000 },
      available: true,
    },
    {
      id: 'nuggets',
      name: 'Nuggets de Pollo',
      tagline: '8 nuggets con salsa a elección.',
      color: '#ff9f2b',
      stats: { queso: 0, bacon: 0, crunch: 5 },
      prices: { unica: 16500 },
      available: true,
    },
  ],
  // Los combos del menú online ya incluyen papas spicy; el precio de cada
  // acompañamiento es el adicional sobre la burger (A CONFIRMAR).
  sides: [
    { id: 'ninguno', name: 'Ninguno', price: 0, available: true },
    { id: 'papas-spicy', name: 'Papas spicy', price: 0, available: true },
    { id: 'papas', name: 'Papas sin picante', price: 0, available: true },
    { id: 'boniato', name: 'Boniato', price: 1500, available: true },
    { id: 'aros-cebolla', name: 'Aros de cebolla', price: 1500, available: true },
  ],
  // Bebidas: lista y precios DE EJEMPLO (A CONFIRMAR).
  drinks: [
    { id: 'ninguna', name: 'Ninguna', price: 0, available: true },
    { id: 'cola', name: 'Cola', price: 2500, available: true },
    { id: 'lima', name: 'Lima', price: 2500, available: true },
    { id: 'naranja', name: 'Naranja', price: 2500, available: true },
    { id: 'pomelo', name: 'Pomelo', price: 2500, available: true },
    { id: 'agua', name: 'Agua', price: 2000, available: true },
    { id: 'cerveza', name: 'Cerveza', price: 4500, available: true },
  ],
};
