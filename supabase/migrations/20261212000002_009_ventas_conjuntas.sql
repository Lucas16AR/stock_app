-- Tarea 009 — una venta con varios productos y un precio final para todo.
--
-- CUÁNDO: ANTES del deploy. Es aditiva: las ventas sueltas siguen igual
-- (registrar_venta no cambia) y el código viejo sigue andando. El código
-- nuevo la necesita para registrar o anular una venta de varios productos.
--
-- QUÉ HACE:
--   - `ventas_conjuntas`: la venta "de mostrador" con varios ítems: fecha,
--     total de lista (la suma de los precios de cada ítem) y total cobrado
--     (lo que pagó la persona, ej. $ 51.500 → $ 50.000).
--   - Cada ítem sigue siendo una fila de `ventas` (así el dashboard y las
--     métricas no cambian), con `conjunta_id` y `precio_lista` (el precio
--     antes del descuento). Su `precio_venta` es lo que se cobró por esa
--     unidad después de repartir el descuento.
--   - El descuento (o recargo) se reparte proporcional al precio de lista
--     de cada ítem; el redondeo lo absorbe el ítem más caro, así la suma de
--     los ítems da exacto el total cobrado.
--   - registrar_venta_conjunta(p_items, p_total, p_fecha) → id. p_items es
--     un array JSON de {producto_id, cantidad, precio} (precio de lista por
--     unidad). Registra todo en una transacción (si un ítem no tiene stock,
--     no se registra nada).
--   - anular_venta_conjunta(p_id): anula todos los ítems y devuelve el
--     stock. anular_venta de un ítem suelto de una conjunta da error
--     `venta_en_conjunta` (se anula la venta entera).
--
-- ERRORES (src/lib/ventas.ts): los de registrar_venta, más sin_items,
--   total_invalido, producto_repetido, venta_en_conjunta y
--   stock_insuficiente:<stock>:<nombre>.
--
-- VUELTA ATRÁS (y volver a desplegar la versión anterior del código):
--   drop function public.registrar_venta_conjunta(jsonb, numeric, timestamptz);
--   drop function public.anular_venta_conjunta(bigint);
--   volver a crear anular_venta como en la 005;
--   alter table public.ventas drop column conjunta_id, drop column precio_lista;
--   drop table public.ventas_conjuntas;

-- ---------- Tablas ----------

create table if not exists public.ventas_conjuntas (
  id bigint generated always as identity primary key,
  fecha timestamptz not null default now(),
  total_lista numeric not null check (total_lista >= 0),
  total_cobrado numeric not null check (total_cobrado >= 0)
);

alter table public.ventas
  add column if not exists conjunta_id bigint references public.ventas_conjuntas(id) on delete restrict,
  add column if not exists precio_lista numeric;
create index if not exists ventas_conjunta_idx on public.ventas(conjunta_id);

alter table public.ventas_conjuntas enable row level security;
drop policy if exists admin_all_ventas_conjuntas on public.ventas_conjuntas;
create policy admin_all_ventas_conjuntas on public.ventas_conjuntas
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

revoke all on table public.ventas_conjuntas from anon, public;
grant select, insert, update, delete on table public.ventas_conjuntas to authenticated;
revoke all on sequence public.ventas_conjuntas_id_seq from anon, public;
grant usage, select on sequence public.ventas_conjuntas_id_seq to authenticated;

-- ---------- Funciones ----------

create or replace function public.registrar_venta_conjunta(
  p_items jsonb,
  p_total numeric,
  p_fecha timestamptz default now()
) returns bigint
language plpgsql security invoker set search_path = public as $$
declare
  v_fecha timestamptz := coalesce(p_fecha, now());
  v_lista numeric := 0;
  v_peso_total numeric;
  v_usado numeric := 0;
  v_ajuste int;          -- índice del ítem que absorbe el redondeo
  v_linea numeric;
  v_id bigint;
  v_venta bigint;
  v_stock int;
  v_nombre text;
  r record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'sin_items';
  end if;
  if p_total is null or p_total < 0 then
    raise exception 'total_invalido';
  end if;

  drop table if exists _items;
  create temp table _items on commit drop as
    select (ord - 1)::int as i,
           (e->>'producto_id')::bigint as producto_id,
           (e->>'cantidad')::int as cantidad,
           (e->>'precio')::numeric as precio
      from jsonb_array_elements(p_items) with ordinality as t(e, ord);

  if exists (select 1 from _items where cantidad is null or cantidad <= 0) then
    raise exception 'cantidad_invalida';
  end if;
  if exists (select 1 from _items where precio is null or precio < 0) then
    raise exception 'precio_invalido';
  end if;
  if exists (select producto_id from _items group by producto_id having count(*) > 1) then
    raise exception 'producto_repetido';
  end if;

  -- Stock de todos antes de tocar nada, en orden de id (sin deadlocks), y
  -- con el nombre en el error para saber cuál falta.
  for r in select it.producto_id, it.cantidad from _items it order by it.producto_id loop
    select cantidad, nombre into v_stock, v_nombre from productos where id = r.producto_id for update;
    if not found then
      raise exception 'producto_no_encontrado';
    end if;
    if v_stock < r.cantidad then
      raise exception 'stock_insuficiente:%:%', v_stock, v_nombre;
    end if;
  end loop;

  select sum(precio * cantidad) into v_lista from _items;

  -- Peso de cada ítem en el reparto: su precio de lista; si todo es $ 0,
  -- por unidades.
  if v_lista > 0 then
    select sum(precio * cantidad) into v_peso_total from _items;
  else
    select sum(cantidad) into v_peso_total from _items;
  end if;

  -- Absorbe el redondeo el ítem de 1 unidad más caro (así su precio queda
  -- entero); si no hay, el más caro.
  select i into v_ajuste from _items
   order by (cantidad = 1) desc, precio * cantidad desc, i limit 1;

  insert into ventas_conjuntas (fecha, total_lista, total_cobrado)
  values (v_fecha, v_lista, p_total)
  returning id into v_id;

  for r in select * from _items order by (i = v_ajuste), i loop
    if r.i = v_ajuste then
      v_linea := p_total - v_usado;
    else
      -- Múltiplo de la cantidad: el precio por unidad queda entero.
      v_linea := round(p_total * (case when v_lista > 0 then r.precio * r.cantidad else r.cantidad end)
                       / v_peso_total / r.cantidad) * r.cantidad;
      v_usado := v_usado + v_linea;
    end if;
    v_venta := registrar_venta(r.producto_id, r.cantidad, round(v_linea / r.cantidad, 2), v_fecha);
    update ventas set conjunta_id = v_id, precio_lista = r.precio where id = v_venta;
  end loop;

  return v_id;
end
$$;

create or replace function public.anular_venta_conjunta(p_id bigint) returns void
language plpgsql security invoker set search_path = public as $$
declare
  r record;
begin
  perform 1 from ventas_conjuntas where id = p_id for update;
  if not found then
    raise exception 'venta_no_encontrada';
  end if;
  for r in select id, producto_id, cantidad from ventas where conjunta_id = p_id order by producto_id loop
    update productos set cantidad = cantidad + r.cantidad where id = r.producto_id;
    delete from ventas where id = r.id;
  end loop;
  delete from ventas_conjuntas where id = p_id;
end
$$;

-- anular_venta como en la 005, pero un ítem de una conjunta no se anula
-- suelto (dejaría mal el total cobrado).
create or replace function public.anular_venta(p_venta_id bigint) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_producto bigint;
  v_cantidad int;
  v_conjunta bigint;
begin
  select producto_id, cantidad, conjunta_id into v_producto, v_cantidad, v_conjunta
    from ventas where id = p_venta_id for update;
  if not found then
    raise exception 'venta_no_encontrada';
  end if;
  if v_conjunta is not null then
    raise exception 'venta_en_conjunta';
  end if;
  update productos set cantidad = cantidad + v_cantidad where id = v_producto;
  delete from ventas where id = p_venta_id;
end
$$;

revoke all on function public.registrar_venta_conjunta(jsonb, numeric, timestamptz) from public, anon;
revoke all on function public.anular_venta_conjunta(bigint) from public, anon;
revoke all on function public.anular_venta(bigint) from public, anon;
grant execute on function public.registrar_venta_conjunta(jsonb, numeric, timestamptz) to authenticated;
grant execute on function public.anular_venta_conjunta(bigint) to authenticated;
grant execute on function public.anular_venta(bigint) to authenticated;
