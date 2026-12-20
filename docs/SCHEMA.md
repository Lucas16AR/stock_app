# Base de datos (Supabase / Postgres)

Proyecto Supabase: **stockAPP** (región `sa-east-1`, org `Lucas16AR's Org`).

## Tablas

- **`categorias`** — `id`, `nombre` (único).
- **`lotes`** — lotes de compra. `id`, `fecha`, `costo_envio`, `nota`,
  `reparto_envio` (`'unidad'` parejo o `'precio'` según el precio de
  compra; migración 008).
- **`productos`** — una gorra = una tarjeta en la tienda. `id`,
  `nombre`, `descripcion`, `cantidad` (stock; desde la 006 solo lo tocan
  las funciones de compras y ventas), `precio_compra`,
  `costo_envio_unitario`, `costo_extra` (desde la 006 son un **caché**:
  el promedio ponderado de sus compras, ver abajo), `margen`
  (0 a 5, ej. `0.5` = 50%, **solo de referencia interna, nunca se
  muestra al público**), `precio_venta` (numeric, el precio real que
  ve el cliente — se carga a mano en el panel admin, no se calcula
  solo), `lote_id` (FK a `lotes`, `SET NULL` on delete; desde la 006 es
  un caché: el lote de la **última compra**, para el filtro "Sin lote"),
  `ref_interna` (text, nullable — ref. principal de la gorra, ej. `AFA
  12`; **solo admin**; cada compra tiene la suya), `visible_publico`
  (bool, default `true`), `fecha_creacion`.
- **`compras`** (tarea 006) — cada ingreso de unidades de una gorra.
  `id`, `producto_id` (FK, `CASCADE`), `lote_id` (FK, `SET NULL`),
  `unidades` (> 0), `precio_compra`, `costo_envio_unitario`,
  `costo_extra` (los tres por unidad, >= 0), `ref_interna` (la de esa
  compra), `fecha` (la del lote, o `now()` sin lote). **No se escribe
  directo**: pasa por las funciones de abajo.
- **`producto_categoria`** — tabla intermedia muchos-a-muchos
  (`producto_id`, `categoria_id`), habilita el embedding implícito de
  PostgREST (`select("*, categorias(*)")` funciona directo).
- **`fotos_producto`** — `id`, `producto_id` (FK, `CASCADE`), `path`
  (ruta dentro del bucket `productos`), `orden`. Máximo 10 fotos por
  producto (`MAX_FOTOS_POR_PRODUCTO` en `src/lib/fotos.ts`, validado en la
  server action, no en la base).
- **`ventas`** — `id`, `producto_id` (FK, `RESTRICT`), `cantidad`,
  `precio_venta`, `fecha` (timestamptz), `costo_unitario` (006: el costo
  de la gorra al venderse; la ganancia del dashboard usa este valor, así
  una recompra a otro precio no cambia ventas viejas). Desde la tarea 005
  **no se escribe directo**: registrar y anular pasan por las funciones
  de abajo, que tocan el stock en la misma transacción (no hay trigger).

## Funciones (tarea 005)

`supabase/migrations/20261115000001_005_funciones_ventas.sql`. Las dos
son `SECURITY INVOKER` (corren con el RLS del admin logueado), con
`EXECUTE` solo para `authenticated`: Supabase les da `EXECUTE` a `anon`
por defecto en toda función nueva, así que la migración se lo saca.

- **`registrar_venta(p_producto_id, p_cantidad, p_precio, p_fecha default
  now())`** → `bigint` (id de la venta). Bloquea la fila del producto
  (`FOR UPDATE`), valida, inserta la venta y descuenta el stock.
  Errores: `cantidad_invalida`, `precio_invalido`, `fecha_futura` (se
  mide en días de Argentina), `producto_no_encontrado` y
  `stock_insuficiente:<stock>`.
- **`anular_venta(p_venta_id)`** → borra la venta y devuelve la cantidad
  al stock. Error: `venta_no_encontrada`.

La server action manda `p_fecha` solo si la venta no es de hoy: en ese
caso, el mediodía de ese día en Argentina (`fechaParaGuardar()` en
`src/lib/fechas.ts`). Los errores se traducen en `src/lib/ventas.ts`.
Una función nueva necesita el mismo `revoke ... from public, anon`.

## Ventas de varios productos (tarea 009)

`supabase/migrations/20261212000002_009_ventas_conjuntas.sql`.

- **`ventas_conjuntas`** — `id`, `fecha`, `total_lista` (suma de los
  precios de lista de los ítems), `total_cobrado` (lo que pagó la
  persona). Sin lectura pública.
- Cada ítem sigue siendo una fila de `ventas`, con `conjunta_id` (FK,
  `RESTRICT`) y `precio_lista` (precio por unidad antes del descuento).
  Su `precio_venta` es lo cobrado por unidad después de repartir el
  descuento, así ganancia y métricas salen bien sin cambiar nada.
- **`registrar_venta_conjunta(p_items jsonb, p_total, p_fecha default
  now())`** → id. `p_items`: `[{producto_id, cantidad, precio}]`.
  Valida el stock de todos (error `stock_insuficiente:<stock>:<nombre>`),
  reparte `p_total` proporcional a precio × cantidad (cada línea redondeada
  a un múltiplo de su cantidad; el resto lo absorbe el ítem de 1 unidad más
  caro) y llama a `registrar_venta` por ítem. Otros errores: `sin_items`,
  `total_invalido`, `producto_repetido`. `repartirCobrado()`
  (`src/lib/ventas.ts`) hace la misma cuenta para mostrarla.
- **`anular_venta_conjunta(p_id)`**: devuelve el stock de todos los ítems
  y borra la venta. `anular_venta` sobre un ítem de una conjunta da
  `venta_en_conjunta`.

## Forma de pago (tarea 010)

`supabase/migrations/20261220000001_010_forma_pago.sql`.

- En **`ventas`**: `pago_efectivo`, `pago_transferencia` (pesos de cada
  forma) y `fiado` (bool, todavía sin cobrar; con `fiado` los dos montos
  van en null). Las ventas de antes de la 010 tienen los dos montos en
  null ("sin dato"). En una conjunta cada ítem guarda su parte: el
  efectivo se reparte proporcional a precio_venta × cantidad (el redondeo
  lo absorbe la línea más grande) y la transferencia es el resto de la
  línea. Check `ventas_pago_check`.
- **`fijar_pago(p_venta_id, p_forma, p_efectivo default null)`**: carga o
  corrige el pago de una venta (o de su conjunta entera). `p_forma`:
  `efectivo` | `transferencia` | `mixto` | `fiado`; con `mixto`,
  `p_efectivo` va de 0 al total y el resto es transferencia. Errores:
  `pago_invalido`, `efectivo_invalido:<total>`.
- **`registrar_venta_con_pago(p_producto_id, p_cantidad, p_precio,
  p_forma, p_efectivo, p_fecha)`** y
  **`registrar_venta_conjunta_con_pago(p_items, p_total, p_forma,
  p_efectivo, p_fecha)`**: las de siempre + `fijar_pago` en la misma
  transacción. Son las que usa el formulario de Ventas.

## Compras, costo promedio y envío por lote (tarea 006)

`supabase/migrations/20261117000001_006_compras.sql`. Todas
`SECURITY INVOKER`, con `EXECUTE` solo para `authenticated`.

- **Stock:** `productos.cantidad` sigue siendo el stock, pero solo lo
  cambian `registrar_compra` / `actualizar_compra` / `anular_compra` y
  `registrar_venta` / `anular_venta`. El formulario de producto ya no lo
  edita.
- **Costo de la gorra = promedio ponderado de sus compras** (por
  unidades), una columna por componente. Ej.: 2 a $ 8.000 + 3 a $ 9.500
  → $ 8.900. Lo guarda `recalcular_costos(p_producto_id)` en las columnas
  de `productos` (y el lote de la última compra en `lote_id`). Una gorra
  sin compras queda sin lote y con los costos como estaban.
- **Envío de un lote, automático:** cada compra del lote lleva
  `round(lotes.costo_envio / unidades de las compras del lote)` por
  unidad. Si el lote tiene `reparto_envio = 'precio'`, cada compra lleva
  `round(costo_envio × precio_compra / Σ unidades × precio_compra)`. Lo hace `repartir_envio_lote(p_lote_id)`, que llaman las
  funciones de compras y la server action al guardar un lote. Las
  compras sin lote tienen el envío cargado a mano.
- **Venta con costo congelado:** `registrar_venta` (misma firma que en
  la 005) guarda en `ventas.costo_unitario` el costo de la gorra en ese
  momento.

Funciones:
- **`registrar_compra(p_producto_id, p_lote_id, p_unidades, p_precio,
  p_extra default 0, p_ref default null, p_envio default 0)`** → id.
  Suma las unidades al stock, recalcula el costo y reparte el envío del
  lote (en un lote, `p_envio` se ignora).
- **`actualizar_compra(p_compra_id, p_unidades, p_precio, p_extra,
  p_ref, p_envio)`**: corrige una compra. Si cambian las unidades, el
  stock cambia por la diferencia y no puede quedar negativo. El envío
  solo se toma si la compra no tiene lote. No cambia el lote (para eso,
  anular y cargar de nuevo).
- **`anular_compra(p_compra_id)`**: borra la compra y saca sus unidades
  del stock, si todavía están (si el stock es menor, ya se vendieron).
- **`eliminar_lote(p_lote_id)`**: borra el lote; sus compras quedan sin
  lote con el último envío calculado y se recalcula el `lote_id` de
  esas gorras. Las gorras y su stock no cambian.
- `recalcular_costos` y `repartir_envio_lote` (las de arriba).

Errores (`mensajeErrorCompra()` en `src/lib/compras.ts`):
`unidades_invalidas`, `precio_invalido`, `producto_no_encontrado`,
`lote_no_encontrado`, `compra_no_encontrada` y
`unidades_vendidas:<stock>`.

Borrar una gorra (solo si no tiene ventas) borra sus compras en cascada;
la server action reparte de nuevo el envío de esos lotes.

**Costo promedio, no FIFO:** no se sabe de qué compra salió cada unidad
vendida. Por eso anular una compra solo mira el stock total de la gorra.

## Métricas del showroom (tarea 007)

`supabase/migrations/20261203000001_007_eventos.sql`. Tabla **`eventos`**:
`id`, `tipo` (`vista` o `whatsapp`), `producto_id` (FK, `SET NULL`; null
en la home o en el botón general), `visitante` (id al azar que guarda el
navegador, para contar personas distintas), `origen` (host de donde
llegó, solo en la primera página de la visita), `fecha`.

- La escribe `/api/evento` (`src/app/api/evento/route.ts`), que llama
  `RegistroVisitas` (componente del showroom) con `sendBeacon`. El
  endpoint descarta bots y al admin logueado.
- anon solo tiene `INSERT` de `tipo, producto_id, visitante, origen`
  (la `fecha` la pone la base); no puede leerla. El admin lee todo.
- La lee la página Métricas del admin (`/admin/metricas`), con las
  cuentas en `src/lib/metricas.ts`.

## Margen vs. precio de venta

`margen` es una referencia interna para el admin: sirve para calcular
un "precio sugerido" (no se guarda en la base, se calcula en
`src/lib/pricing.ts`), pero **nunca se muestra al público**:

```
costo_total = precio_compra + costo_envio_unitario + costo_extra
precio_sugerido = costo_total * (1 + margen)
```

El precio que efectivamente ven los clientes (showroom, detalle de
producto) es `productos.precio_venta`, un campo independiente que el
admin carga a mano al crear/editar el producto. El formulario de
alta/edición muestra el precio sugerido como referencia al lado del
campo de precio de venta, recalculado en vivo mientras se edita el
costo o el margen, pero el admin puede escribir cualquier valor ahí.

## Row Level Security

Todas las tablas tienen RLS habilitado:

- **Lectura pública** (rol `anon`):
  - `productos`: solo donde `visible_publico = true` (desde 2026-11-12 se
    incluyen las vendidas, `cantidad = 0`, para mostrarlas con el cartel
    "Vendida"; para sacar una del showroom se destilda `visible_publico`).
  - `fotos_producto` y `producto_categoria`: solo las filas cuyo producto
    padre cumple esa misma condición (la política hace un `exists` contra
    `productos`). Antes eran `USING (true)`, lo que filtraba las fotos de
    productos ocultos o sin stock — ver `docs/SECURITY.md`.
  - `categorias`: sin restricción, a propósito. El showroom la consulta
    suelta para armar el filtro de categorías y los nombres no son
    sensibles.
- **Sin lectura pública**: `ventas`, `lotes` y `compras` (datos de venta
  y costos de compra son inaccesibles para anónimos).
- **Todo permitido** para `authenticated` (el panel admin) en las 7
  tablas — no hay un rol "admin" separado, cualquier usuario logueado
  vía Supabase Auth tiene acceso total. Como no hay self-signup, la
  única forma de entrar es con un usuario creado a mano.

## Permisos de tabla del rol `anon` (tarea 001)

RLS decide **qué filas** ve un visitante; los permisos de tabla deciden
**qué columnas** y qué operaciones. Con la migración
`supabase/migrations/20261114000002_001b_permisos_anon.sql` (aplicada en
producción el 2026-11-14):

- `productos`: solo `SELECT` de `id`, `nombre`, `descripcion`,
  `cantidad`, `precio_venta`, `visible_publico`, `fecha_creacion`. Los
  costos, el margen, `lote_id` y `ref_interna` no son legibles; un
  `select=*` como anon da *permission denied* (42501).
- `fotos_producto`, `producto_categoria`, `categorias`: solo `SELECT`.
- `lotes`, `ventas`, `compras` (y su secuencia): ningún permiso.
- Sin `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` para anon en ninguna tabla.

Consecuencias para el código:

- El showroom tiene que pedir columnas explícitas: usa `SELECT_CATALOGO` /
  `COLUMNAS_PUBLICAS` (`src/lib/catalogo.ts`) y el tipo `ProductoPublico`.
- **Una columna nueva en `productos` no es legible por anon** hasta
  agregarla al `GRANT` (con una migración nueva), a `COLUMNAS_PUBLICAS` y
  a `ProductoPublico`.
- Las políticas RLS de `fotos_producto` y `producto_categoria` leen
  `productos.id` y `productos.visible_publico` como anon: esas columnas
  tienen que seguir en el `GRANT`.
- Una **tabla nueva** recibe de Supabase todos los permisos para anon por
  defecto: revisarlos en la misma migración que la crea.

## Migraciones

Desde la tarea 001, todo cambio de base va como archivo en
`supabase/migrations/` (`AAAAMMDDhhmmss_descripcion.sql`), con un
comentario que dice **cuándo se aplica respecto del deploy**. Las
anteriores (esquema inicial, RLS de fotos, vendidas, `precio_venta`) se
aplicaron sin archivo y están descritas en este documento y en
`docs/SECURITY.md`.

## Storage

Bucket **`productos`** (público):

- Lectura: cualquiera.
- Insert/update/delete: solo `authenticated`.
- Convención de `path`: `{producto_id}/{uuid}.{ext}`.

## Crear un usuario admin nuevo

No hay pantalla de registro. Para agregar un admin, desde el SQL editor
de Supabase (o pidiéndole a Claude que lo haga vía MCP):

```sql
with new_user as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data, is_super_admin,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
    'authenticated', 'authenticated', '<email>',
    crypt('<password>', gen_salt('bf')),
    now(), now(), now(), '{"provider":"email","providers":["email"]}',
    '{}', false, '', '', '', ''
  )
  returning id, email
)
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), new_user.id, new_user.id::text,
  jsonb_build_object('sub', new_user.id::text, 'email', new_user.email),
  'email', now(), now(), now()
from new_user;
```

Requiere la extensión `pgcrypto` (ya habilitada en este proyecto).
