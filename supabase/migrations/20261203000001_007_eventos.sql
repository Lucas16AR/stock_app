-- Tarea 007 — métricas del showroom: visitas y clics a WhatsApp.
--
-- CUÁNDO: ANTES del deploy (o en cualquier momento). Es aditiva: crea una
-- tabla nueva y no toca nada de lo que usa el código en producción. Sin
-- ella el código nuevo sigue andando: el registro de eventos falla callado
-- y la página Métricas muestra las visitas en cero.
--
-- QUÉ HACE:
--   - `eventos`: una fila por página vista del showroom (`vista`) y por
--     clic a un botón de WhatsApp (`whatsapp`). `producto_id` es la gorra
--     (null en la home o en el botón general), `visitante` es un id al azar
--     que guarda el navegador (para contar personas distintas; no
--     identifica a nadie) y `origen` el sitio de donde llegó (ej.
--     `instagram.com`), solo en la primera página de la visita.
--   - anon (el visitante) solo puede INSERTAR, con los valores acotados
--     por la política; no puede leer ni borrar nada. El admin lee todo.
--
-- VUELTA ATRÁS: drop table public.eventos;

create table if not exists public.eventos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('vista', 'whatsapp')),
  producto_id bigint references public.productos(id) on delete set null,
  visitante text check (char_length(visitante) <= 64),
  origen text check (char_length(origen) <= 100),
  fecha timestamptz not null default now()
);
create index if not exists eventos_fecha_idx on public.eventos(fecha);

alter table public.eventos enable row level security;

drop policy if exists anon_insert_eventos on public.eventos;
create policy anon_insert_eventos on public.eventos
  for insert to anon
  with check (fecha > now() - interval '1 minute' and fecha < now() + interval '1 minute');

drop policy if exists admin_all_eventos on public.eventos;
create policy admin_all_eventos on public.eventos
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- Supabase le da todos los permisos a anon en cada tabla nueva: se los
-- saca y le deja solo INSERT de las columnas que manda el showroom.
revoke all on table public.eventos from anon, public;
grant insert (tipo, producto_id, visitante, origen) on table public.eventos to anon;
grant select, insert, update, delete on table public.eventos to authenticated;
