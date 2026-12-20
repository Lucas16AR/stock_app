-- Tarea 010 — forma de pago de cada venta: efectivo, transferencia, una
-- parte de cada una, o fiado (todavía sin cobrar).
--
-- CUÁNDO: ANTES del deploy. Es aditiva: agrega columnas con valores por
-- defecto y funciones nuevas; registrar_venta y registrar_venta_conjunta
-- no cambian, así que el código viejo sigue andando. El código nuevo SÍ la
-- necesita (lee las columnas y llama a las funciones nuevas).
--
-- QUÉ HACE:
--   - En `ventas`: `pago_efectivo` y `pago_transferencia` (pesos cobrados
--     de cada forma) y `fiado` (true: se vendió pero todavía no se cobró).
--     Las ventas de antes quedan con los dos montos en null ("sin dato").
--     En una venta de varios productos, cada ítem guarda su parte del
--     efectivo, proporcional a lo que se cobró por él; la suma de los
--     ítems da exacto lo que se cargó.
--   - fijar_pago(p_venta_id, p_forma, p_efectivo): carga o corrige la
--     forma de pago de una venta (si es parte de una venta de varios
--     productos, la de la venta entera). Sirve para cobrar una fiada.
--     p_forma: 'efectivo' | 'transferencia' | 'mixto' | 'fiado'. Con
--     'mixto', p_efectivo es la parte en efectivo (de 0 al total) y el
--     resto es transferencia: así la cuenta usa el total que quedó en la
--     base, con el reparto de la venta conjunta ya hecho.
--   - registrar_venta_con_pago / registrar_venta_conjunta_con_pago: lo
--     mismo que registrar_venta / registrar_venta_conjunta, más la forma de
--     pago, todo en una transacción.
--
-- ERRORES (src/lib/ventas.ts): los de registrar_venta(_conjunta), más
--   pago_invalido y efectivo_invalido:<total>.
--
-- VUELTA ATRÁS (y volver a desplegar la versión anterior del código):
--   drop function public.registrar_venta_con_pago(bigint, int, numeric, text, numeric, timestamptz);
--   drop function public.registrar_venta_conjunta_con_pago(jsonb, numeric, text, numeric, timestamptz);
--   drop function public.fijar_pago(bigint, text, numeric);
--   alter table public.ventas drop constraint ventas_pago_check,
--     drop column pago_efectivo, drop column pago_transferencia, drop column fiado;

alter table public.ventas
  add column if not exists pago_efectivo numeric,
  add column if not exists pago_transferencia numeric,
  add column if not exists fiado boolean not null default false;

alter table public.ventas drop constraint if exists ventas_pago_check;
alter table public.ventas add constraint ventas_pago_check check (
  coalesce(pago_efectivo, 0) >= 0
  and coalesce(pago_transferencia, 0) >= 0
  and (not fiado or (pago_efectivo is null and pago_transferencia is null))
);

create or replace function public.fijar_pago(
  p_venta_id bigint,
  p_forma text,
  p_efectivo numeric default null
) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_conjunta bigint;
  v_total numeric;
  v_usado numeric := 0;
  v_ultimo bigint;
  v_parte numeric;
  v_efectivo numeric;
  r record;
begin
  select conjunta_id into v_conjunta from ventas where id = p_venta_id for update;
  if not found then
    raise exception 'venta_no_encontrada';
  end if;

  -- Las filas de la venta: ella sola, o todos los ítems de su conjunta.
  if v_conjunta is not null then
    perform 1 from ventas where conjunta_id = v_conjunta for update;
  end if;

  if p_forma is null or p_forma not in ('efectivo', 'transferencia', 'mixto', 'fiado') then
    raise exception 'pago_invalido';
  end if;

  if p_forma = 'fiado' then
    update ventas set fiado = true, pago_efectivo = null, pago_transferencia = null
     where id = p_venta_id or conjunta_id = v_conjunta;
    return;
  end if;

  select sum(precio_venta * cantidad) into v_total
    from ventas where id = p_venta_id or conjunta_id = v_conjunta;
  v_efectivo := case p_forma
    when 'efectivo' then v_total
    when 'transferencia' then 0
    else p_efectivo
  end;
  if v_efectivo is null or v_efectivo < 0 or v_efectivo > v_total then
    raise exception 'efectivo_invalido:%', v_total;
  end if;

  -- El efectivo se reparte proporcional a cada línea; el redondeo lo
  -- absorbe la línea más grande. La transferencia es lo que falta.
  select id into v_ultimo from ventas
   where id = p_venta_id or conjunta_id = v_conjunta
   order by precio_venta * cantidad desc, id limit 1;
  for r in select id, precio_venta * cantidad as linea from ventas
            where id = p_venta_id or conjunta_id = v_conjunta
            order by (id = v_ultimo), id loop
    if r.id = v_ultimo then
      v_parte := v_efectivo - v_usado;
    elsif v_total > 0 then
      v_parte := round(v_efectivo * r.linea / v_total, 2);
    else
      v_parte := 0;
    end if;
    v_parte := least(greatest(v_parte, 0), r.linea);
    v_usado := v_usado + v_parte;
    update ventas
       set fiado = false, pago_efectivo = v_parte, pago_transferencia = r.linea - v_parte
     where id = r.id;
  end loop;
end
$$;

create or replace function public.registrar_venta_con_pago(
  p_producto_id bigint,
  p_cantidad int,
  p_precio numeric,
  p_forma text,
  p_efectivo numeric default null,
  p_fecha timestamptz default now()
) returns bigint
language plpgsql security invoker set search_path = public as $$
declare
  v_id bigint;
begin
  v_id := registrar_venta(p_producto_id, p_cantidad, p_precio, p_fecha);
  perform fijar_pago(v_id, p_forma, p_efectivo);
  return v_id;
end
$$;

create or replace function public.registrar_venta_conjunta_con_pago(
  p_items jsonb,
  p_total numeric,
  p_forma text,
  p_efectivo numeric default null,
  p_fecha timestamptz default now()
) returns bigint
language plpgsql security invoker set search_path = public as $$
declare
  v_id bigint;
  v_venta bigint;
begin
  v_id := registrar_venta_conjunta(p_items, p_total, p_fecha);
  select id into v_venta from ventas where conjunta_id = v_id limit 1;
  perform fijar_pago(v_venta, p_forma, p_efectivo);
  return v_id;
end
$$;

revoke all on function public.fijar_pago(bigint, text, numeric) from public, anon;
revoke all on function public.registrar_venta_con_pago(bigint, int, numeric, text, numeric, timestamptz) from public, anon;
revoke all on function public.registrar_venta_conjunta_con_pago(jsonb, numeric, text, numeric, timestamptz) from public, anon;
grant execute on function public.fijar_pago(bigint, text, numeric) to authenticated;
grant execute on function public.registrar_venta_con_pago(bigint, int, numeric, text, numeric, timestamptz) to authenticated;
grant execute on function public.registrar_venta_conjunta_con_pago(jsonb, numeric, text, numeric, timestamptz) to authenticated;
