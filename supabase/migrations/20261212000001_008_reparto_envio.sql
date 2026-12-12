-- Tarea 008 — repartir el envío de un lote según el precio de compra.
--
-- CUÁNDO: ANTES del deploy. Es aditiva: la columna nueva tiene default
-- 'unidad', así que los lotes de siempre y el código viejo siguen igual.
-- El código nuevo lee y guarda `reparto_envio`: sin esta migración, guardar
-- un lote falla.
--
-- QUÉ HACE:
--   - `lotes.reparto_envio`: 'unidad' (parejo, lo de siempre) o 'precio'
--     (cada compra paga una parte del envío proporcional a su precio de
--     compra: sirve cuando en un lote hay cosas de precios muy distintos,
--     ej. lonas de $8.900 e individuales de $1.700).
--   - `repartir_envio_lote` respeta esa elección. Con 'precio', el envío
--     por unidad de cada compra es round(envío × precio / Σ unidades ×
--     precio). Si todas las compras tienen precio 0, reparte por unidad.
--   - El lote 3 (Mundo Sopye) pasa a 'precio' y se vuelve a repartir.
--
-- VUELTA ATRÁS: volver a crear repartir_envio_lote como en la 006 y
--   alter table public.lotes drop column reparto_envio;

alter table public.lotes
  add column if not exists reparto_envio text not null default 'unidad'
  check (reparto_envio in ('unidad', 'precio'));

create or replace function public.repartir_envio_lote(p_lote_id bigint) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_total bigint;
  v_valor numeric;
  v_costo numeric;
  v_reparto text;
  r record;
begin
  if p_lote_id is null then return; end if;
  select costo_envio, reparto_envio into v_costo, v_reparto from lotes where id = p_lote_id;
  select coalesce(sum(unidades), 0), coalesce(sum(unidades * precio_compra), 0)
    into v_total, v_valor
    from compras where lote_id = p_lote_id;
  if v_costo is null or v_total = 0 then return; end if;
  if v_reparto = 'precio' and v_valor > 0 then
    update compras set costo_envio_unitario = round(v_costo * precio_compra / v_valor)
     where lote_id = p_lote_id;
  else
    update compras set costo_envio_unitario = round(v_costo / v_total)
     where lote_id = p_lote_id;
  end if;
  for r in select distinct producto_id from compras where lote_id = p_lote_id loop
    perform recalcular_costos(r.producto_id);
  end loop;
end
$$;

update public.lotes set reparto_envio = 'precio' where id = 3 and nota like 'Lote 3 - 2026 - Mundo Sopye%';
select public.repartir_envio_lote(3);
