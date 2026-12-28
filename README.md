# Fatboy
Toma de Comandas: kiosco de autopedido FATBOY con estética arcade.

## Qué hay hoy

Flujo de pedido completo, manejado solo con la palanca (4 direcciones) y los botones del panel arcade:

1. **Inicio**: logo y "Presioná cualquier botón". Se vuelve acá solo tras **30 segundos** sin tocar nada (el contador arriba al centro, estilo juego de pelea, muestra cuánto falta).
2. **Elegí tu burger**: las burgers son "personajes" en una grilla de 3 columnas, con ficha, barras de atributos y precio desde.
3. **Subventanas** en orden: tamaño (simple / doble / triple, viene marcada la **doble**), acompañamiento, **salsa** (una sola, sin costo; "Sin salsa" al final), bebida y **extras** (hasta 2, se marcan y se confirma con LISTO / SIN EXTRAS).
4. **Tu pedido**: barra inferior con el detalle y el total, y las opciones **PAGAR**, **OTRA** y **CANCELAR**. Viene marcada **OTRA** (al medio): para pagar hay que moverse a la izquierda. Si el cliente vuelve al pedido con "volver" (desde el pago o desde la grilla), queda marcada **PAGAR**.
5. **Pago**: muestra el total, **FINALIZAR PEDIDO** (paga en la caja) y **QR** (paga ahí mismo con el celular, si está [configurado](#cobro-con-qr-de-mercado-pago)).
6. **Pedido listo**: muestra el número de pedido (por ejemplo **A001**) e imprime **dos tickets iguales** con el detalle, el total, "PAGAR EN CAJA" y un recuadro para el sello de pagado. El cliente paga en la caja y le devuelven uno sellado. A los 15 s vuelve al inicio. Si pagó con QR, los tickets dicen **PAGADO CON QR** en lugar del recuadro.

### Número de pedido por kiosco

Cada kiosco numera con su letra, de 001 a 999 (después vuelve a 001). El contador queda guardado en el navegador de esa PC.

| Archivo | Acceso directo | Pedidos |
|---|---|---|
| `kiosco.html` | `iniciar-kiosco.bat` | A001, A002… |
| `kiosco2.html` | `iniciar-kiosco2.bat` | B001, B002… |

**Sonidos arcade** sintetizados en el momento (sin archivos de audio): ficha al arrancar, blip al moverse, notas al elegir y volver, zumbido si algo está agotado, fanfarria al finalizar y "tiempo" al volver solo al inicio. Se silencian agregando `?sonido=0` a la dirección.

Artículos con `available: false` aparecen como **AGOTADO** / **SIN STOCK** y no se pueden elegir.

### Juego escondido: FATBOY ¡A LA CIMA!

Un premio secreto para los que compraron. En la **pantalla de inicio**:

1. **Mantener la palanca ARRIBA 2 segundos** (si se suelta antes, arranca el pedido como siempre). Aparece "CÓDIGO SECRETO".
2. Marcar el **número del pedido** dígito por dígito con el **botón 1**: tocarlo tantas veces como el número (3 toques = 3; **10 toques = 0**) y **esperar 2 segundos** para pasar al siguiente. Los ceros de adelante no hacen falta: para **A007** alcanza con marcar 7.
3. Después del último dígito, esperar 3 segundos. Si es un pedido **de ese kiosco de las últimas 24 horas**, se abre el juego. **Cada pedido sirve una sola vez** (la segunda vez dice "ESE PEDIDO YA JUGÓ"). Botón 2 cancela.

**El juego**: el leñador FATBOY (barba, anteojos, camisa a cuadros y delantal) sube plataformas. Palanca ◀ ▶ camina, **▲ salta** (salto normal, sin pedo) y en el aire el **botón 1** tira un **pedo-salto** para llegar más lejos (hasta 2 por salto). Cada burger que come lo engorda (se nota con cada una) y le da un pedo; sin burgers no hay pedos, y cuantas más comió, más fuerte es el pedo. **Botón 2** = pausa / salir. Cada código da **3 vidas = 3 intentos**: el **brócoli** le saca una burger de la panza (si lo toca sin burgers, pierde una vida), y también se pierde una si se cae por abajo de la pantalla, y con el botón 1 arranca el intento siguiente. **Si le cae encima al brócoli, lo aplasta.** Al perder la última vida muestra GAME OVER con su mejor altura y **vuelve solo al inicio del kiosco**. Guarda el récord en esa PC. A los **20 segundos sin tocar nada** vuelve solo al inicio del kiosco.

**2 jugadores**: el 2P aprieta su botón (F o el botón 1 del segundo joystick) y aparece otro leñador: **1P camisa roja, 2P camisa azul**. Juegan juntos y comparten las 3 vidas: el que se quema queda afuera, y se pierde la vida cuando se quemaron los dos.

Para probarlo sin código: abrir `kiosco.html?juego=1`.

## Controles

| Panel arcade | Teclado (para probar) | Acción |
|---|---|---|
| Palanca | Flechas | Moverse |
| Botón 1 | Enter, Z, 1, Espacio | Elegir |
| Botón 2 | Escape, X, 2, Retroceso | Volver |
| Botones 5 a 8 | 5 a 6 | Libres por ahora |
| Palanca arriba (2 s, en el inicio) | Flecha arriba | Código secreto del juego |
| Jugador 2: botones 9, 10, 11, 12 | W A S D | Moverse (2P): arriba, abajo, izquierda, derecha |
| Jugador 2: botón 3 | F | Elegir / sumarse como 2P |
| Jugador 2: botón 4 | G | Volver / salir del 2P |

Los números de botón son los del panel de Windows ("Configurar dispositivos de juego USB"). Con **una sola placa USB**, el 2P usa esos botones de la misma placa. Con **dos placas**, la segunda conectada es entera del 2P (su palanca y sus botones 1 y 2).

### Prueba de joystick (Ctrl+Shift+K)

En el kiosco, **mantener los botones 1 y 2 juntos 4 segundos** (sin teclado), o **Ctrl+Shift+K**, o abrir `kiosco.html?joystick=1`, muestra la placa en vivo: cada botón que se aprieta se prende con su número, y abajo se ve si el kiosco lo toma como 1P o 2P. Al abrirse pide, uno por uno, los botones del 2P: **arriba, abajo, izquierda, derecha, avanzar y volver**; se aprieta cada uno en la placa y queda guardado en esa PC (cada kiosco se configura en su PC). Para salir: otra vez 1 y 2 juntos 4 segundos, o **Esc**. Teclas: **C** configurar de nuevo, **R** volver a los de fábrica (9 ▲, 10 ▼, 11 ◀, 12 ▶, 3 avanzar, 4 volver).

### Música de fondo

Dos melodías chiptune originales, generadas en el momento (sin archivos de audio): una **tranquila** en la pantalla de inicio y una de **aventura** mientras se arma el pedido. En el dashboard se apaga o se cambia el volumen; los kioscos lo toman en unos segundos. Con el `.bat` arranca sola; abriendo el `.html` a mano, empieza al primer botón.

### Modo 2 jugadores

La pantalla arranca solo con **1P**. Si el jugador 2 aprieta su botón de avanzar (F), la pantalla se divide: 1P a la izquierda, 2P a la derecha, cada uno con su burger y con su acompañamiento, salsa, bebida y extras en su mitad. Los combos de los dos van al **mismo pedido** y salen en el mismo ticket. Paga el 1P (no se puede pagar mientras el 2P está armando un combo). El 2P sale con su botón de volver (G) desde la grilla.

Con dos encoders USB, el segundo joystick conectado es el del jugador 2.

Los encoders USB de arcade ("zero delay" y similares) se reconocen como joystick (Gamepad API) o como teclado: los dos funcionan.

## Correrlo

### Forma fácil (sin instalar nada)

1. En GitHub: botón verde **Code** → **Download ZIP**, y descomprimirlo.
2. Doble clic en **`iniciar-kiosco.bat`** (o `iniciar-kiosco2.bat` en la segunda PC): abre el kiosco en Chrome a pantalla completa (para salir: **Alt+F4**).
   O doble clic en **`kiosco.html`** para verlo en una ventana normal.

**Impresora**: la ticketera tiene que estar instalada como **impresora predeterminada** de Windows. Abierto con el `.bat`, Chrome imprime directo sin mostrar el diálogo. Abriendo el `.html` a mano, aparece el diálogo de impresión.

`kiosco.html`, `kiosco2.html`, `dashboard.html` y `pantalla.html` son archivos sueltos que abren con doble clic. Se regeneran con `npm run build` después de cambiar el código o el menú.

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

## Dashboard: precios, stock y fotos

Doble clic en **`abrir-dashboard.bat`** (o en `dashboard.html`). Se usa con mouse y teclado.

**Sin PIN** abre directo en la pantalla del personal, con dos pestañas:

- **Pedidos**: marcar, devolver a espera o cancelar los pedidos (ver [Pedidos en espera y para retirar](#pedidos-en-espera-y-para-retirar)).
- **Pausar productos**: un clic pausa y otro vuelve a vender. Abajo queda el **registro de pausas** con la hora en que se pausó y la hora en que volvió (últimos 7 días; con PIN, en la pestaña **Pausas**, 90 días). Se guarda en `pausas.json`. Un producto **AGOTADO** por stock no se puede reactivar acá: el stock se carga con PIN.

**Con PIN** (botón 🔒 ENTRAR CON PIN) se cambia todo lo demás: precios, stock, fotos, artículos, ventas y ajustes.

1. **PIN**: la primera vez pide crear un PIN de 4 a 8 números. Con SALIR, o a los 5 minutos sin uso, vuelve a la pantalla sin PIN.
2. **Carpeta del kiosco**: la primera vez pide elegir la carpeta donde están `kiosco.html` y `kiosco2.html`. Chrome pregunta dos veces: **Ver archivos** y **Guardar cambios**. Si ofrece **Permitir en cada visita**, elegirlo.
   Conviene que sea una carpeta propia, por ejemplo `C:\FATBOY` o `Escritorio\FATBOY`: Chrome no deja elegir el Escritorio o Descargas sueltos.
3. **Editar**: pestañas Burgers / Acompañamientos / Salsas / Bebidas / Extras. En cada artículo:
   - **EN VENTA / PAUSADO**: pausar cuando se agota. En el kiosco aparece **AGOTADO** / **SIN STOCK**.
   - **Precio**. En las burgers: precio de la simple y **% de recargo** para la doble y la triple (muestra el resultado, redondeado a $100). En "Más opciones" se puede cambiar a **precio único** (como los nuggets), el color y las barras de la ficha.
   - **Foto**: clic en la imagen y elegir un archivo. Se achica sola. "quitar foto" vuelve a la ilustración.
   - **Stock** (debajo de EN VENTA): cuántas unidades hay. Cada venta lo descuenta y al llegar a 0 el artículo aparece agotado solo. Vacío = sin límite. Volver a cargar un número arranca la cuenta de nuevo.
   - **▲ ▼** cambia el orden en el kiosco, **✕** borra. "Ninguno" / "Ninguna" siempre quedan al final.
   - **+ AGREGAR** al final de cada pestaña.
   - Precio vacío = **99999** (y se marca "FALTA PRECIO").

Cada cambio **se guarda solo** en `menu-datos.js`, en la carpeta del kiosco. Los dos kioscos vuelven a leer ese archivo cada 10 segundos y aplican el menú nuevo **cuando están en la pantalla de inicio** (nunca en medio de un pedido). No hace falta reiniciarlos.

- **Ventas** (pestaña amarilla): calendario del mes con lo vendido cada día. Al tocar un día (o HOY / AYER / ESTE MES, o un rango Desde/Hasta) muestra el total, la cantidad de pedidos, el promedio, cada kiosco y el **consolidado por artículo** (por ejemplo "20 Bacon Burger · 12 doble · 8 simple"). IMPRIMIR saca el consolidado en papel. Cada kiosco guarda sus pedidos en `pedidos-A-AAAA-MM.json` / `pedidos-B-…` en la carpeta (necesita estar conectado, ver abajo).
- **REINICIAR NUMERACIÓN**: el próximo pedido de cada kiosco vuelve a salir A001 / B001.
- **COPIAS** → "Descargar copia de seguridad" baja `menu-datos.js`; "Cargar una copia" lo restaura.
- Al actualizar el kiosco con un ZIP nuevo, copiar `menu-datos.js` a la carpeta nueva (o descomprimir encima): ahí están los precios y fotos.
- Si un kiosco está en otra PC, tiene que abrir `kiosco2.html` desde la misma carpeta (compartida en red), para leer el mismo `menu-datos.js`.

### Stock compartido entre los dos kioscos (una sola vez por kiosco)

Para que lo vendido en un kiosco descuente el stock del otro, cada kiosco guarda sus ventas en `ventas-A.js` / `ventas-B.js`, en la misma carpeta. Eso necesita permiso de Chrome, que se da una vez:

1. Si hay stock cargado y el kiosco no está conectado, en su pantalla de inicio aparece un **aviso amarillo** "KIOSCO A SIN CONECTAR A LA CARPETA". Hacer clic en el aviso con el mouse (o apretar **Ctrl+Shift+F**).
2. **ELEGIR CARPETA** → la carpeta del kiosco → **Ver archivos** / **Guardar cambios**.
3. Si al reiniciar el kiosco el aviso dice "FALTA DAR PERMISO A LA CARPETA", hacer clic y elegir **"Permitir en cada visita"**.

En el dashboard, arriba de la lista, se ve qué kioscos están conectados. Las ventas que un kiosco hizo antes de conectarse se comparten apenas se conecta.

Sin ese permiso el kiosco funciona igual, pero solo descuenta sus propias ventas.

## Pedidos en espera y para retirar

### En el dashboard: pestaña **Pedidos** (verde)

- **EN ESPERA**: cada pedido que sale de los kioscos aparece acá, del más viejo al más nuevo, con la hora, hace cuánto se hizo y qué lleva. Pasados 15 minutos la hora se pone en rojo. Suena un "ding" cuando entra uno nuevo.
- **Clic en el pedido** cuando está listo → pasa a **PARA RETIRAR** y aparece en la pantalla de clientes.
- En PARA RETIRAR, **clic** cuando el cliente lo retiró (**ENTREGADO**) y sale de la pantalla. Si nadie lo marca, sale solo a los 30 minutos. "↩ volver a espera" deshace un clic equivocado.
- "✕ cancelar pedido" lo saca de la lista y de la pantalla, esté en espera o para retirar (por ejemplo, si no se pagó). En Ventas sigue contando, y si se pagó con QR la devolución se hace desde Mercado Pago.
- La pestaña muestra cuántos hay en espera. Se actualiza sola cada 3 segundos.
- Se usa **sin PIN**: es lo primero que muestra el dashboard al abrirlo.

Se ven los pedidos de las últimas 12 horas de los kioscos **conectados a la carpeta** (ver "Stock compartido"). Lo que se marca queda en `retiros.json`, en la carpeta del kiosco.

### Pantalla de clientes: `abrir-pantalla.bat`

Para un televisor o monitor que vean los clientes. Doble clic en **`abrir-pantalla.bat`**: abre `pantalla.html` en Chrome a pantalla completa (para salir: **Alt+F4**).

- **Izquierda**: números **EN ESPERA**. **Derecha**: números **PARA RETIRAR** (el último marcado arriba, titilando). **Medio**: las imágenes, que van cambiando.
- Cuando la cocina marca un pedido listo, el número aparece en grande ("¡PEDIDO LISTO! A017") unos segundos con un sonido.
- **Imágenes**: al mover el mouse aparece el botón **CARGAR IMÁGENES**. Ahí se eligen una o varias (JPG, PNG), se borran con ✕ y se elige cada cuántos segundos cambian. Se guardan en la carpeta `pantalla-imagenes`, junto al kiosco. Sin imágenes se ve el logo.
- **La primera vez** pide elegir la carpeta del kiosco (la misma del dashboard) y dar permiso, igual que el dashboard. Si Chrome ofrece "Permitir en cada visita", elegirlo.
- Si la pantalla es un **segundo monitor** a la derecha del principal, editar `abrir-pantalla.bat` (clic derecho → Editar) y seguir la indicación de la línea `POSICION`.
- Si está en otra PC, tiene que abrir `pantalla.html` desde la misma carpeta compartida en red.

## Cobro con QR de Mercado Pago

El kiosco muestra un QR único para cada pedido, con el importe exacto. El número y los tickets salen **solo cuando Mercado Pago confirma el pago**.

### Una sola vez, en la notebook del servidor

1. En [Tus integraciones](https://www.mercadopago.com.ar/developers/panel/app) crear una aplicación para cobrar con **Código QR** y copiar el **Access Token** de producción.
2. Abrir **`configurar-mercadopago.bat`** con el mismo usuario de Windows que abre el servidor, pegar el token y elegir la sucursal (o crearla: la provincia se elige de una lista y, si Mercado Pago rechaza un dato, vuelve a pedir solo ese). Crea una caja por kiosco y prueba un QR de $100 que cancela enseguida.
3. Cerrar y volver a abrir `servidor-fatboy.bat`. En los kioscos, la opción QR se habilita sola en menos de un minuto.

Antes de usarlo con clientes: que no quede ningún artículo a la venta con el precio provisorio **99999** (el QR cobra lo que dice el menú) y hacer una compra real de poco importe.

El Access Token queda cifrado en `%LOCALAPPDATA%\Fatboy` de esa PC. No va en la carpeta del kiosco, en el repositorio ni en los kioscos.

### Cómo se comporta

- El cliente tiene **3 minutos** para pagar. Con "volver" o al terminar el tiempo, el QR se cancela.
- Si pagó justo antes de cancelar, el pedido sale igual. Lo mismo si se reinicia el kiosco o se corta internet: queda anotado en esa PC y se imprime cuando Mercado Pago lo confirma.
- Si no hay respuesta, manda al cliente a la caja y le avisa que no pague de nuevo.
- En la pestaña **Pedidos** del dashboard esos pedidos llevan la marca **PAGADO CON QR** (y **CRÉDITO** si se pagó así).
- Las devoluciones se hacen desde la app de Mercado Pago.
- **Crédito**: la API de QR de Mercado Pago no documenta una forma de excluir la tarjeta de crédito. La pantalla pide dinero en cuenta o débito, pero no puede impedirlo.

## Tienda online: fatboy.com.ar

Cualquier persona entra desde su celular, elige la sucursal, arma el pedido, paga con Mercado Pago y le queda el **número para retirar (C001, C002…)** en la pantalla. Cuando el dashboard lo marca listo, el celular muestra **¡LISTO PARA RETIRAR!**.

El pedido entra solo en la pestaña **Pedidos** de esa sucursal, con la marca **TIENDA ONLINE · PAGADO**. También descuenta stock, suma en Ventas y sale en la pantalla de clientes. La comanda se imprime con **imprimir comanda** en la tarjeta del pedido.

### Una sola vez: publicarla

1. En la notebook, abrir **`configurar-web.bat`**. Pide el nombre y la dirección de la sucursal y crea la **CLAVE_MAESTRA**. Dejar esa ventana abierta.
2. En DigitalOcean, abrir la app → **Settings** → **App Spec** → **Edit**. Reemplazar todo por el contenido de [`.do/app.yaml`](.do/app.yaml).
3. Arriba de todo, cambiar los dos `PEGAR_ACA` (sin borrar las comillas): la clave maestra y el **Access Token de producción** de Mercado Pago (de una aplicación con **Checkout Pro**). **Save**: se publica sola en unos minutos.
4. Volver a la ventana de `configurar-web.bat` y apretar Enter. Tiene que decir **LISTO**.

Las dos claves van solo en DigitalOcean: nunca en el repositorio, en la carpeta ni en un chat.

**Otra sucursal:** abrir `configurar-web.bat` en su notebook, con otro nombre y **la misma clave maestra**. Todas cobran en la misma cuenta. Para que una cobre en otra, agregar en DigitalOcean `MP_ACCESS_TOKEN_NOMBRE` (el nombre en mayúsculas, con `_` en lugar de espacios).

### Uso diario

- Dejar abierto `servidor-fatboy.bat`.
- En el dashboard, **ENTRAR CON PIN** → pestaña **Pedidos**: elegir la hora de cierre y tocar **ABRIR TIENDA ONLINE**. Se cierra sola a esa hora.
- Si la notebook se apaga o se queda sin internet, en un minuto y medio la sucursal aparece **CERRADA** y no se puede comprar ahí. Lo que ya se pagó baja al volver.

### Cómo se comporta

- El servidor calcula el precio. El número sale solo cuando Mercado Pago confirma el pago aprobado y por el total exacto.
- Lo que está en **99999**, pausado o sin stock no se puede comprar.
- El cliente tiene **15 minutos** para pagar; mientras tanto se le reserva el stock.
- No se ofrece tarjeta de crédito ni efectivo (Rapipago y similares). Para aceptar crédito: `MP_CREDITO` = `si` en DigitalOcean.
- Las devoluciones se hacen desde la app de Mercado Pago. Si alguien paga dos veces, el pedido lo avisa.

## Bloqueo a distancia, ventas del mes y PC autorizada (para el dueño)

Una planilla de Google del dueño sirve para tres cosas, por sucursal y sin servidor:

1. **Bloquear** una sucursal sola (su dashboard y sus kioscos) desde el celular, tildando una casilla.
2. **Ver las ventas brutas del mes** de cada sucursal, que cada dashboard anota solo.
3. **Una sola PC por sucursal**: si alguien copia la carpeta a otra computadora, ese dashboard queda trabado ("PC NO AUTORIZADA") y la planilla no le acepta datos.

El PIN del dashboard es del encargado. Esto usa otro, el **PIN maestro** del dueño, que se guarda **solo en Google** (en el script de la planilla): no está en ninguna PC ni en la carpeta.

### Una sola vez: la planilla

1. Crear una planilla de Google con estas columnas y una fila por sucursal:

   | sucursal | bloqueada | Mensaje | diciembre 26 | enero 27 | … |
   |---|---|---|---|---|---|
   | Rivadavia | ☐ | | | | |
   | parque | ☐ | | | | |
   | TODAS | ☐ | | | | |

   En "bloqueada" poner casillas (seleccionar la columna → **Insertar → Casilla de verificación**). La fila **TODAS** traba todas las sucursales juntas. Las columnas de meses son opcionales: si falta la del mes, el script la agrega.
2. **Compartir** → Acceso general: **"Cualquier persona con el enlace" · Lector** → **Copiar vínculo**. (Así las PC pueden leer las casillas. Para editarla sigue haciendo falta tu cuenta.)
3. **Extensiones → Apps Script**: borrar lo que haya, pegar todo [`planilla/ventas.gs`](planilla/ventas.gs) y guardar (ícono del disquete).
4. **Implementar → Nueva implementación** → engranaje → **Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier persona**. **Implementar** → **Autorizar acceso** → tu cuenta → **Configuración avanzada** → **Ir a … (no seguro)** → **Permitir**. (Dice "no seguro" porque el script es tuyo y Google no lo revisó.)
5. Copiar la **URL de la aplicación web** (termina en `/exec`).
6. Recargar la planilla: aparece el menú **FATBOY** → **Elegir PIN maestro**.

Si más adelante hay que pegar una versión nueva del script: **Implementar → Gestionar implementaciones → lápiz → Versión: Nueva versión → Implementar** (así el link `/exec` no cambia).

### Una sola vez en cada sucursal

En su dashboard: **BLOQUEO A DISTANCIA** → pegar el link de la planilla y el del script, escribir el nombre de la sucursal (igual que en la planilla), poner el PIN maestro y **GUARDAR Y AUTORIZAR ESTA PC**. Tiene que decir "esta PC quedó autorizada". Los kioscos de esa carpeta toman el bloqueo solos en unos segundos.

### Uso diario

- **Bloquear:** tildar la casilla de la sucursal en la app de Google Sheets. En menos de 2 minutos los kioscos muestran **FUERA DE SERVICIO** y el dashboard **SUCURSAL BLOQUEADA** con el Mensaje de la planilla.
- **Desbloquear:** destildarla. Estando en el local, el PIN maestro destraba el dashboard en el momento (hasta que destildes y vuelvas a tildar). El PIN maestro también entra al dashboard en lugar del PIN del encargado.
- **Ventas:** el dashboard anota el acumulado bruto del mes (lo mismo que la pestaña Ventas) al guardar y después **cada hora** mientras está abierto con la carpeta del kiosco. Los primeros 3 días del mes también cierra el mes anterior. Si no puede leer los pedidos no manda nada (nunca pisa con $ 0).
- **Sin internet** cada PC se queda como estaba: desenchufar el cable o reiniciar no destraba nada.

### Si alguien copia la carpeta a otra computadora

- Su dashboard muestra **PC NO AUTORIZADA** y no deja entrar. La planilla rechaza sus ventas.
- Si es la PC nueva del local, poner ahí el PIN maestro: queda autorizada y **la PC anterior de esa sucursal deja de funcionar** (se traba en menos de una hora).
- En la planilla, menú **FATBOY → Ver PCs autorizadas** muestra cuál está activa y su último envío, y **Quitar la PC de una sucursal** la traba a distancia.
- Los kioscos de una copia siguen la casilla de esa sucursal en la planilla: tildándola se traban también.
- Lo que sí trae una copia es lo que hay en la carpeta: el menú, los precios y el historial de pedidos. Para eso conviene que la PC del local tenga contraseña de Windows.
- Es una traba para el uso normal, no una caja fuerte: alguien que sepa de computación y tenga la PC autorizada en la mano puede saltearla. Para eso, el respaldo es entrar a la PC con Chrome Remote Desktop o AnyDesk.

## Menú y precios

El menú se edita desde el dashboard y queda en `menu-datos.js`. Si ese archivo no existe, el kiosco usa el menú de fábrica de [`src/menu.js`](src/menu.js), que tiene la misma forma:

- **Burgers**: precio base (simple) y % de recargo para la doble y para la triple. El precio final se redondea a $100.
- **Nuggets, acompañamientos, bebidas y extras**: un solo precio.
- **Salsas**: vienen en $0 (no tienen costo); se puede poner precio si algún día hace falta.
- Todos los artículos tienen `available` (pausar por falta de stock) e `image` (foto; si no hay, se usa la ilustración).

Los precios que todavía no tenemos están en **99999**, para cargarlos desde el dashboard.

`menu-datos.js` no se sube a GitHub (está en `.gitignore`): es el menú del local.

## Estructura

- `src/kiosk.js`: lógica pura del pedido (pantallas, cursor, carrito, reposo). Testeada.
- `src/input.js`: mapeo de teclado y joystick.
- `src/app.js`: dibuja cada pantalla y relee `menu-datos.js`.
- `src/menu-store.js`: lectura, validación y escritura de `menu-datos.js`. Testeado.
- `src/remote-lock.js`: bloqueo a distancia por sucursal, alta de la PC autorizada y envío de ventas del mes. Testeado.
- `planilla/ventas.gs`: script para pegar en la planilla de Google (PIN maestro, PC autorizada por sucursal y ventas del mes).
- `src/dashboard.js` + `dashboard.css`: el dashboard (`dashboard.dev.html` en desarrollo: http://localhost:8080/dashboard.dev.html).
- `src/qr-pay.js`: pago con QR del lado del kiosco (dibuja el QR, consulta el pago, guarda los pendientes). Testeado.
- `scripts/mercadopago.ps1`: la conexión con Mercado Pago, dentro del servidor de la notebook. `scripts/configurar-mercadopago.ps1`: la configuración inicial, con `scripts/ubicacion.ps1` para la dirección de la sucursal.
- `src/vendor/qrcode.js`: generador de QR ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), licencia MIT).
- `src/pickup.js`: estado de los pedidos (en espera / listo / entregado) y `retiros.json`. Testeado.
- `src/pauses.js`: registro de pausas y `pausas.json`. Testeado.
- `src/pantalla.js` + `pantalla.css`: la pantalla de clientes (`pantalla.dev.html` en desarrollo).
- `web/`: el servidor de la tienda online (Node y PostgreSQL). `web/orders.js`: precios, stock, claves y validación del pago. Testeado.
- `src/tienda.js` + `tienda.css`: la página para el celular. Se compila en `web/index.html`.
- `scripts/web-sync.ps1`: lleva menú y stock, y trae los pedidos C. Lo abre `servidor-fatboy.bat`.
- `src/burger-art.js`: ilustraciones SVG de las burgers y el logo (`assets/logo-fatboy.webp`, el logo oficial recortado en círculo).
- `styles.css`: estética (neón rosa / celeste, colores del mural, HUD arcade).
- Tipografía: [Anton](https://github.com/googlefonts/AntonFont) (SIL Open Font License, en `assets/fonts`).
