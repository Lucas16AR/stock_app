@AGENTS.md

# Stock Gorras — guía para trabajar en este repo

Ver también `README.md` (setup) y `docs/SCHEMA.md` (base de datos).

## Qué es esto

Reemplazo del viejo `stock_app` (Flask). App de stock/venta de gorras:
showroom público sin carrito (con botón de WhatsApp por producto) + panel
admin protegido con login para cargar stock, lotes de compra y ventas.

## Stack y estructura

- Next.js 16 (App Router, TypeScript), Tailwind v4, Supabase (Postgres +
  Auth + Storage).
- `src/app/page.tsx` y `src/app/producto/[id]/page.tsx`: showroom público.
  Solo muestran productos con `visible_publico = true` (impuesto también
  por RLS, no solo por el query); los de `cantidad = 0` (vendidas) **nunca
  muestran precio**: en la home van aparte, abajo de todo, en la sección
  "Ya vendidos" con `SoldCard` (tarjeta chica, en blanco y negro), y en
  su página solo con el cartel "Vendido".
- `src/app/admin/login/`: login (fuera del route group protegido).
- `src/app/admin/(panel)/`: todo lo protegido (dashboard, productos, lotes,
  ventas, categorías, inventario) comparte `layout.tsx` con la nav. Las
  server actions de mutaciones viven en `src/app/admin/(panel)/actions.ts`.
- `src/proxy.ts` (antes `middleware.ts` — Next 16 renombró la convención):
  redirige a `/admin/login` si no hay sesión en rutas `/admin/*`.
- `src/lib/config.ts`: URL y anon key de Supabase + número de WhatsApp.
  Son valores públicos (protegidos por RLS, no por secreto), están
  hardcodeados como fallback y se pueden pisar con env vars si hace falta
  rotarlos.

## Supabase

- Proyecto: `stockAPP` (ver `docs/SCHEMA.md` para las tablas y políticas
  RLS completas).
- Bucket de Storage `productos` (público para lectura, solo `authenticated`
  puede escribir/borrar).
- Usuario admin creado directamente en `auth.users` vía SQL (no hay
  self-signup). Para crear otro admin, insertar en Supabase Auth desde el
  dashboard o pedir que se genere otro usuario por SQL.

## Convenciones

- Todo el texto de la UI está en español (es el público del showroom).
  La tienda ya no vende solo gorras: en la UI se dice **producto/s**
  (en masculino: "vendido", "publicado", "Ningún producto…"), nunca
  "gorra/s". Los nombres internos del código (`CargarGorras`,
  `GorraVendible`, etc.) quedaron como estaban.
- Los nombres de tablas/columnas en la base están en español
  (`productos`, `cantidad`, `precio_compra`, etc.) — mantené esa
  convención si agregás columnas.
- Las mutaciones son Server Actions (`"use server"`), no hay API routes
  para CRUD.
- **Toda Server Action del admin devuelve `Resultado`**
  (`src/lib/acciones.ts`: `exito(mensaje, redirigirA?)` o
  `fallo(error)`), nunca ignora el `error` de Supabase y no usa
  `redirect()`: si hay que ir a otra página, devuelve `redirigirA` y
  navega el cliente después de mostrar el aviso. `mensajeError()` traduce
  los errores de Postgres a castellano. En un archivo `"use server"` solo
  se exportan acciones (todo lo exportado queda invocable desde el
  navegador); los helpers van en `src/lib/`.
- Componentes del admin para esas acciones (`src/components/admin/`):
  - `FormAccion` — el `<form>`: llama a la acción, muestra el aviso con
    sonido y navega si hace falta. No vacía el formulario si hubo error.
  - `BotonEnviar` — botón de envío con spinner, deshabilitado mientras
    corre (`textoPendiente`: "Guardando…", "Registrando…").
  - `BotonBorrar` — **toda acción destructiva** pasa por acá: diálogo de
    confirmación con `titulo`, `detalle` (consecuencias) o `bloqueo`
    (cuando no se puede borrar y qué hacer en su lugar). Para acciones
    que no son "borrar" se cambia el texto del botón con
    `textoConfirmar` / `textoPendiente` (ej. "Anular venta" / "Anulando…")
    y el ícono con `children`; con `tipoAviso="exito"` suena como un
    "listo" en vez de un borrado (ej. repartir el envío de un lote).
  - `NoExiste` — aviso dentro del panel cuando algo ya no existe. Lo usan
    los `not-found.tsx` del panel (lote, gorra y uno general), así un
    `notFound()` no muestra el 404 genérico de Next.
  - `avisar.exito / borrado / error` (`avisar.ts`) para avisos sueltos;
    `<Avisos />` va una sola vez en el layout del panel.
  - Clases de botón en `estilos.ts` (`btnPrimario`, `btnSecundario`,
    `btnBorrarIcono`, `btnIcono`), todas con `active:scale-95`.
  - `BotonBorrar` acepta `tituloBloqueo` cuando la acción no es borrar
    (ej. "No se puede anular esta compra").
  - `MiniaturaProducto` — foto cuadrada de la gorra en los listados (o
    ícono de gorra si no tiene). La portada sale de `primeraFoto()`
    (`src/lib/fotos.ts`).
  - `Interruptor` — el switch. `SwitchVisible` lo usa en el listado
    (optimista, llama a `cambiarVisible`) y `CampoVisible` en el
    formulario de producto. Una gorra con precio de venta 0 no se publica
    (`MENSAJE_SIN_PRECIO`).
  - `Buscador` + `FiltrosRapidos` — búsqueda sin tildes
    (`textoBuscable` / `coincide` de `src/lib/busqueda.ts`) y chips con
    contador. `ListaProductos` además ordena por columna (clic en el
    encabezado: ascendente → descendente → sin orden; en el celular, un
    select "Ordenar"). Las gorras sin dato (sin precio, sin categoría)
    quedan siempre al final.
- **Ventas**: nunca se insertan ni borran directo en la tabla. Se usan
  las funciones `registrar_venta` / `anular_venta` con `supabase.rpc`,
  que tocan el stock en la misma transacción (ver `docs/SCHEMA.md`). Sus
  errores se traducen con `mensajeErrorVenta()` (`src/lib/ventas.ts`).
- **Venta de varios productos (tarea 009)**: el formulario de Ventas
  arma una lista; con un solo ítem va por `registrar_venta`, con varios
  por `registrar_venta_conjunta`, que reparte el "cobrado en total" entre
  los ítems proporcional a su precio (`repartirCobrado()` muestra la misma
  cuenta). En el historial (`HistorialVentas`) la conjunta es un bloque
  desplegable que se anula entera (`anularVentaConjunta`).
- **Forma de pago (tarea 010)**: cada venta se cobra en efectivo,
  transferencia, una parte de cada una o queda fiada. El formulario usa
  `CamposPago` y registra con `registrar_venta_con_pago` /
  `registrar_venta_conjunta_con_pago`; en el historial, `BotonPago` (el
  chip de cada venta) la corrige o cobra una fiada con `fijar_pago`
  (acción `cambiarPago`). Helpers en `src/lib/ventas.ts` (`leerPago`,
  `pagoDeVenta`, `sumarPagos`). Ventas muestra cuánto entró en efectivo y
  por transferencia en el día o el mes; Separar no cuenta las fiadas y
  muestra el efectivo / transferencia de lo elegido.
- **Historial por día**: en Ventas, `CalendarioVentas` despliega un
  calendario con los días que tuvieron ventas marcados (`totalesPorDia()`
  de `src/lib/ventas.ts`) y lleva a `/admin/ventas?dia=AAAA-MM-DD`, que
  muestra todas las ventas de ese día (sin el tope de 50) y su total.
  El rango del día sale de `rangoDiaAR()`.
- **Fechas del admin en hora argentina**: el servidor corre en UTC. Usá
  `formatFecha()` / `hoyAR()` de `src/lib/fechas.ts`, nunca
  `toLocaleDateString` sin `timeZone`. Un día elegido en un formulario
  (venta, lote) se guarda con `fechaParaGuardar()`: si es hoy, `now()`;
  si no, el mediodía de ese día en Argentina.
- **Compras (tarea 006)**: cada ingreso de unidades de una gorra es una
  fila de `compras` (lote, unidades, precio, envío y extra por unidad,
  ref.). Nunca se escribe directo en `compras`, ni en `cantidad`,
  `precio_compra`, `costo_envio_unitario`, `costo_extra` o `lote_id` de
  `productos`: se usan `registrar_compra` / `actualizar_compra` /
  `anular_compra` / `eliminar_lote` / `repartir_envio_lote` con
  `supabase.rpc`, que mantienen el stock, el **costo promedio
  ponderado** de la gorra y el **envío repartido por unidad** del lote
  (ver `docs/SCHEMA.md`). Sus errores se traducen con
  `mensajeErrorCompra()` y los campos de un formulario de compra
  (`compra_*`) se leen con `leerCompra()` (`src/lib/compras.ts`).
  - Una recompra se carga como compra nueva de la misma gorra (desde el
    lote con "Cargar gorras" → "Ya la tengo", o desde la gorra con
    "+ Sumar compra"), **no** como gorra repetida: la tienda tiene que
    mostrar una sola tarjeta. Al crear una gorra, `NombreConAviso`
    muestra las parecidas (`parecidas()` de `src/lib/busqueda.ts`).
  - Componentes: `CamposCompra` (los campos, con el envío estimado si
    hay lote), `ListaCompras` (corregir / anular), `CargarGorras`,
    `SumarCompra`, `PrimeraCompra` (gorra nueva) y `ChipCompras`.
  - La ganancia usa `ventas.costo_unitario` (el costo al venderse).
- **Lotes**: un lote se cuenta por sus compras: "50 gorras · 49
  modelos" (`resumenCompras()`). El envío se reparte solo al cargar,
  corregir o anular una compra y al guardar el lote (`actualizarLote`
  llama a `repartir_envio_lote`); no hay botón de repartir. Cada lote
  elige cómo (`reparto_envio`, migración 008): parejo por unidad o según
  el precio de compra (para lotes que mezclan cosas caras y baratas).
  `envioPorGorra()` / `envioDeCompra()` (`src/lib/lotes.ts`) hacen la misma cuenta que la
  base, solo para mostrarla.
- **Métricas (tarea 007)**: `/admin/metricas` junta ventas por mes,
  más vendidas, plata en stock, gorras sin movimiento y, del showroom,
  personas, páginas vistas, clics a WhatsApp por gorra y de dónde llegan.
  Las cuentas son funciones puras en `src/lib/metricas.ts`; el gráfico es
  `Barras` (divs, sin librerías). Las visitas las registra
  `RegistroVisitas` (va en la home y en el detalle de gorra; detecta
  cualquier link a `wa.me`) → `/api/evento` → tabla `eventos`. Una
  página nueva del showroom tiene que incluir `<RegistroVisitas />`.
- **Separar plata**: `/admin/separar` es una calculadora (sin base de
  datos propia) que reparte lo cobrado: 57% recompra, 21% facultad, 15%
  reinversión, 7% personal. Los porcentajes viven en `REPARTO`
  (`src/lib/separar.ts`); `separarPlata()` redondea a pesos y el resto va a
  recompra. Tiene dos modos: **Según lo vendido** (por defecto) elige
  ventas registradas (hoy, ayer, este mes o el anterior, con casillas para
  sacar las fiadas o ya separadas) y usa `separarSegunCosto()`: la
  recompra es el costo real (`ventas.costo_unitario`) y la ganancia se
  reparte 21 : 15 : 7; marca los productos cuyo costo pasa el 57% y
  muestra cuánto faltaría o sobraría con el 57% fijo. **Monto a mano**
  usa los % fijos. Las fiadas (marcadas como fiado en Ventas) no se
  pueden tildar hasta cobrarlas.
- Los listados con interacción se separan en dos: la página (server
  component) hace el select y arma filas planas; la lista (client
  component, ej. `ListaProductos`) busca, filtra y dibuja. En el celular
  las filas son tarjetas; en la compu, una grilla tipo tabla (los
  bloques con `md:contents` se convierten en celdas).
- El showroom **nunca** usa `select("*")` sobre `productos`: el rol anon
  solo puede leer ciertas columnas (ver "Permisos de tabla del rol anon"
  en `docs/SCHEMA.md`). Usá `SELECT_CATALOGO` de `src/lib/catalogo.ts` y
  el tipo `ProductoPublico`. Una columna nueva que tenga que verse en la
  página necesita también una migración con su `GRANT`.
- Los cambios de base van como archivo en `supabase/migrations/`, con un
  comentario de cuándo se aplican respecto del deploy.
- `revalidatePath` se llama después de cada mutación relevante (incluyendo
  siempre `"/"` cuando afecta al showroom público).

## Marca y temas (INDY CAPS)

- La identidad visual es **INDY CAPS**: acento rojo `#d6301f`, tipografía
  display Bebas Neue + Inter. Los logos están en `public/brand/`: los
  `.png` son los originales y las páginas usan las versiones livianas
  (`mark.webp` isotipo para los headers, `logo.webp` completo para el
  login).
- **Las imágenes no pasan por el optimizador de Vercel**
  (`images.unoptimized` en `next.config.ts`): el plan gratis tiene un tope
  mensual y al pasarlo las fotos salen rotas. Se muestran tal cual están
  guardadas, así que toda imagen nueva tiene que subirse ya liviana.
- El sitio tiene **modo claro y oscuro**. Los colores viven como tokens en
  `src/app/globals.css` (`--background`, `--foreground`, `--card`,
  `--border`, `--input-border`, `--muted`, `--hover`, `--accent`,
  `--exito` — verde de los avisos de "listo" del admin), con los
  valores del modo oscuro bajo `.dark`. Además hay tokens de marca que
  **no** cambian con el tema: `ink` (superficie siempre oscura: banner,
  badges sobre fotos), `paper` (crema sobre `ink`), `mark-bg` (fondo
  exacto de `mark.png`) y `whatsapp` (verde de los botones). El variant se declara con
  `@custom-variant dark (&:where(.dark, .dark *))`.
- **No uses colores fijos en los componentes** (ni `bg-neutral-900` ni
  `bg-[#f5f2ec]`): usá las clases de token (`bg-background`,
  `text-foreground`, `bg-card`, `border-border`, `text-muted`, etc.), así
  un solo cambio de clase en `<html>` repinta todo el sitio.
- `src/components/ThemeToggle.tsx` alterna la clase `dark` en `<html>` y
  guarda la preferencia en `localStorage`. Está en el header del showroom,
  el del panel admin y el login.
- `src/app/layout.tsx` tiene un script inline que aplica el tema guardado
  (o el del sistema vía `prefers-color-scheme`) **antes** de pintar, para
  evitar el flash de tema equivocado. Si tocás el layout, no lo saques.

## App instalable (PWA)

`src/app/manifest.ts` hace que el sitio se instale en el celular como
app "Indy Caps" (abre en `/admin`; sin sesión, el proxy manda al login).
Los íconos están en `public/pwa/` (192/512 normales y `maskable` con el
logo más chico para que Android lo pueda recortar en círculo), generados
desde `public/brand/mark.png` sobre el fondo `mark-bg`. El color de la
barra va en `viewport.themeColor` de `src/app/layout.tsx`.

## Estado del deploy

En producción en Vercel: **https://stock-app-six-woad.vercel.app**
El proyecto se importó manualmente desde el dashboard de Vercel (el
conector automático no tenía permisos para crear proyectos). Cada push a
`master` redeploya solo.

Supabase está en el plan gratis, que pausa el proyecto tras ~7 días sin
actividad (el showroom queda vacío sin error y el login no anda). Para
evitarlo, `vercel.json` define un cron diario que llama a
`/api/keepalive` (`src/app/api/keepalive/route.ts`), que hace una consulta
liviana a la base. Si se define `CRON_SECRET` en Vercel, el endpoint solo
acepta la llamada del cron.
