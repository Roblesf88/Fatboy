// Datos del menú del kiosco.
//
// Esta es la misma forma que va a editar el dashboard de administración:
//
//   Burgers
//     basePrice     precio de la simple (pesos, entero)
//     upcharge      % de recargo sobre la base para la doble y la triple
//     available     false = pausada (aparece "AGOTADO" y no se puede elegir)
//     image         ruta o URL de la foto; null = ilustración generada
//   Productos de precio único (nuggets, acompañamientos, bebidas)
//     price, available, image
//   Todos pueden tener stock (unidades cargadas desde el dashboard) y
//   stockSetAt (cuándo se cargó). Sin stock = sin límite.
//
// Valores que todavía no tenemos: 99999 (a cargar desde el dashboard).
// Los recargos desconocidos quedan en 0 %, así simple/doble/triple muestran
// el mismo 99999 hasta que se carguen.
//
// Fuente de nombres y descripciones: menú online de FATBOY, diciembre 2026.
// Ese menú publica el precio del combo doble; se deja anotado en cada burger
// como referencia para cargar la base y el recargo.

export const MISSING_PRICE = 99999;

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
      basePrice: MISSING_PRICE, // combo doble online: $19.500
      upcharge: { doble: 0, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'classic',
      name: 'Classic Burger',
      tagline: 'Cheddar, tomate, lechuga y cebolla morada.',
      color: '#3fd8ff',
      stats: { queso: 4, bacon: 0, crunch: 2 },
      basePrice: MISSING_PRICE, // combo doble online: $18.500
      upcharge: { doble: 0, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'cuarto-de-libra',
      name: 'Cuarto de Libra',
      tagline: 'Pepinos dulces, cebolla, mostaza y ketchup.',
      color: '#ffb400',
      stats: { queso: 4, bacon: 0, crunch: 2 },
      basePrice: MISSING_PRICE, // combo doble online: $18.700
      upcharge: { doble: 0, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'cheese',
      name: 'Cheese Burger',
      tagline: 'Medallón y cheddar. Nada más, nada menos.',
      color: '#ffe14f',
      stats: { queso: 5, bacon: 0, crunch: 1 },
      // Simple = combo infantil online ($16.500); doble online $18.000 (≈ +9,1 %).
      basePrice: 16500,
      upcharge: { doble: 9.1, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'smash-onion',
      name: 'Smash Onion',
      tagline: 'Smash con cebolla en juliana y cheddar.',
      color: '#ff6a2b',
      stats: { queso: 4, bacon: 0, crunch: 3 },
      basePrice: MISSING_PRICE, // combo doble online: $18.300
      upcharge: { doble: 0, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'veggie',
      name: 'Veggie Burger',
      tagline: 'Medallón de choclo, espinaca y arroz yamaní, mayo de albahaca.',
      color: '#7cff4f',
      stats: { queso: 2, bacon: 0, crunch: 2 },
      basePrice: MISSING_PRICE, // combo doble online: $18.000
      upcharge: { doble: 0, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'cheese-bacon',
      name: 'Cheese & Bacon',
      tagline: 'PREMIUM. Bacon y cheddar por todos lados.',
      color: '#b44dff',
      stats: { queso: 5, bacon: 5, crunch: 3 },
      basePrice: MISSING_PRICE, // combo triple online: $21.500
      upcharge: { doble: 0, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'pesto',
      name: 'Pesto Burger',
      tagline: 'PREMIUM. Cheddar, tomate, provoleta frita y pesto.',
      color: '#2bffb4',
      stats: { queso: 5, bacon: 0, crunch: 3 },
      basePrice: MISSING_PRICE, // combo doble online: $22.000
      upcharge: { doble: 0, triple: 0 },
      image: null,
      available: true,
    },
    {
      id: 'nuggets',
      name: 'Nuggets de Pollo',
      tagline: '8 nuggets con salsa a elección.',
      color: '#ff9f2b',
      stats: { queso: 0, bacon: 0, crunch: 5 },
      price: 16500, // precio único: no tiene simple / doble / triple
      image: null,
      available: true,
    },
  ],
  sides: [
    { id: 'papas-spicy', name: 'Papas spicy', price: MISSING_PRICE, image: null, available: true },
    { id: 'papas', name: 'Papas sin picante', price: MISSING_PRICE, image: null, available: true },
    { id: 'boniato', name: 'Boniato', price: MISSING_PRICE, image: null, available: true },
    { id: 'aros-cebolla', name: 'Aros de cebolla', price: MISSING_PRICE, image: null, available: true },
    // "Ninguno" va siempre al final.
    { id: 'ninguno', name: 'Ninguno', price: 0, image: null, available: true },
  ],
  drinks: [
    { id: 'cola', name: 'Cola', price: MISSING_PRICE, image: null, available: true },
    { id: 'lima', name: 'Lima', price: MISSING_PRICE, image: null, available: true },
    { id: 'naranja', name: 'Naranja', price: MISSING_PRICE, image: null, available: true },
    { id: 'pomelo', name: 'Pomelo', price: MISSING_PRICE, image: null, available: true },
    { id: 'agua', name: 'Agua', price: MISSING_PRICE, image: null, available: true },
    { id: 'cerveza', name: 'Cerveza', price: MISSING_PRICE, image: null, available: true },
    { id: 'ninguna', name: 'Ninguna', price: 0, image: null, available: true },
  ],
  // Salsas: van después del acompañamiento. Son sin cargo (precio 0, se
  // puede cambiar desde el dashboard). Se elige una.
  sauces: [
    { id: 'barbacoa', name: 'Barbacoa', price: 0, image: null, available: true },
    { id: 'cheddar', name: 'Cheddar', price: 0, image: null, available: true },
    { id: 'alioli', name: 'Alioli', price: 0, image: null, available: true },
    { id: 'ketchup', name: 'Ketchup', price: 0, image: null, available: true },
    { id: 'mostaza', name: 'Mostaza', price: 0, image: null, available: true },
    { id: 'sin-salsa', name: 'Sin salsa', price: 0, image: null, available: true },
  ],
  // Extras: último paso, se pueden elegir hasta 2 (MAX_EXTRAS en kiosk.js).
  // Lista de ejemplo, a confirmar.
  extras: [
    { id: 'extra-bacon', name: 'Extra bacon', price: MISSING_PRICE, image: null, available: true },
    { id: 'extra-cheddar', name: 'Extra cheddar', price: MISSING_PRICE, image: null, available: true },
    { id: 'extra-medallon', name: 'Medallón extra', price: MISSING_PRICE, image: null, available: true },
    { id: 'huevo', name: 'Huevo frito', price: MISSING_PRICE, image: null, available: true },
    { id: 'cebolla-caramelizada', name: 'Cebolla caramelizada', price: MISSING_PRICE, image: null, available: true },
  ],
};
