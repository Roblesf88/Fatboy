# Fatboy
Toma de Comandas: kiosco de autopedido FATBOY con estética arcade.

## Qué hay hoy

Flujo de pedido completo, manejado solo con la palanca (4 direcciones) y los botones del panel arcade:

1. **Inicio**: logo y "Presioná cualquier botón". Se vuelve acá solo tras **30 segundos** sin tocar nada (el contador arriba al centro, estilo juego de pelea, muestra cuánto falta).
2. **Elegí tu burger**: las burgers son "personajes" en una grilla de 3 columnas, con ficha, barras de atributos y precio desde.
3. **Subventanas** en orden: tamaño (simple / doble / triple), acompañamiento, bebida.
4. **Tu pedido**: barra inferior con el detalle y el total, y las opciones **OTRA**, **PAGAR** y **CANCELAR**.
5. **Pago**: muestra el total y **FINALIZAR PEDIDO**. Tarjeta NFC y QR aparecen como "próximamente".
6. **Pedido listo**: muestra el número de pedido (por ejemplo **A001**) e imprime **dos tickets iguales** con el detalle, el total, "PAGAR EN CAJA" y un recuadro para el sello de pagado. El cliente paga en la caja y le devuelven uno sellado. A los 15 s vuelve al inicio.

### Número de pedido por kiosco

Cada kiosco numera con su letra, de 001 a 999 (después vuelve a 001). El contador queda guardado en el navegador de esa PC.

| Archivo | Acceso directo | Pedidos |
|---|---|---|
| `kiosco.html` | `iniciar-kiosco.bat` | A001, A002… |
| `kiosco2.html` | `iniciar-kiosco2.bat` | B001, B002… |

**Sonidos arcade** sintetizados en el momento (sin archivos de audio): ficha al arrancar, blip al moverse, notas al elegir y volver, zumbido si algo está agotado, fanfarria al finalizar y "tiempo" al volver solo al inicio. Se silencian agregando `?sonido=0` a la dirección.

Artículos con `available: false` aparecen como **AGOTADO** / **SIN STOCK** y no se pueden elegir.

## Controles

| Panel arcade | Teclado (para probar) | Acción |
|---|---|---|
| Palanca | Flechas | Moverse |
| Botón 1 | Enter, Z, 1, Espacio | Elegir |
| Botón 2 | Escape, X, 2, Retroceso | Volver |
| Botones 3 a 6 | 3 a 6 | Libres por ahora |

Los encoders USB de arcade ("zero delay" y similares) se reconocen como joystick (Gamepad API) o como teclado: los dos funcionan.

## Correrlo

### Forma fácil (sin instalar nada)

1. En GitHub: botón verde **Code** → **Download ZIP**, y descomprimirlo.
2. Doble clic en **`iniciar-kiosco.bat`** (o `iniciar-kiosco2.bat` en la segunda PC): abre el kiosco en Chrome a pantalla completa (para salir: **Alt+F4**).
   O doble clic en **`kiosco.html`** para verlo en una ventana normal.

**Impresora**: la ticketera tiene que estar instalada como **impresora predeterminada** de Windows. Abierto con el `.bat`, Chrome imprime directo sin mostrar el diálogo. Abriendo el `.html` a mano, aparece el diálogo de impresión.

`kiosco.html` y `kiosco2.html` son el kiosco entero en un solo archivo. Se regeneran con `npm run build` después de cambiar el código o el menú.

### Para desarrollo

Requiere [Node.js](https://nodejs.org) 18 o más nuevo. No hay dependencias que instalar.

```bash
npm start        # http://localhost:8080  (kiosco B: http://localhost:8080/?kiosco=B)
npm test         # tests de la lógica del pedido y los controles
```

En la PC del local, abrir Chrome en modo kiosco (pantalla completa, sin barras):

```bash
chrome --kiosk --noerrdialogs --disable-pinch --overscroll-history-navigation=0 http://localhost:8080
```

## Menú y precios

El menú está en [`src/menu.js`](src/menu.js), con la misma forma que va a editar el dashboard de administración:

- **Burgers**: precio base (simple) y % de recargo para la doble y para la triple. El precio final se redondea a $100.
- **Nuggets, acompañamientos y bebidas**: un solo precio.
- Todos los artículos tienen `available` (pausar por falta de stock) e `image` (foto; si no hay, se usa la ilustración).

Los precios que todavía no tenemos están en **99999**, para cargarlos desde el dashboard.

## Estructura

- `src/kiosk.js`: lógica pura del pedido (pantallas, cursor, carrito, reposo). Testeada.
- `src/input.js`: mapeo de teclado y joystick.
- `src/app.js`: dibuja cada pantalla.
- `src/burger-art.js`: ilustraciones SVG de las burgers y el logo.
- `styles.css`: estética (neón rosa / celeste, colores del mural, HUD arcade).
- Tipografía: [Anton](https://github.com/googlefonts/AntonFont) (SIL Open Font License, en `assets/fonts`).
