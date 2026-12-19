create table public.global_connection_dario_verificaciones (
 recepcion_id uuid primary key references public.global_connection_recepciones(id) on delete cascade,
 almacen_id text not null,
 tracking text not null,
 estado text not null check (estado in ('registrado','no_encontrado')),
 verificado_en timestamptz not null,
 fuente text not null check (fuente in ('historial','portal','api')),
 detalle text
);
alter table public.global_connection_dario_verificaciones enable row level security;
revoke all on public.global_connection_dario_verificaciones from anon, authenticated;
grant select on public.global_connection_dario_verificaciones to authenticated;
grant select, insert, update, delete on public.global_connection_dario_verificaciones to service_role;
create policy "admin consulta verificacion dario" on public.global_connection_dario_verificaciones for select to authenticated using (exists(select 1 from public.usuarios u where u.id=(select auth.uid()) and u.rol='admin'));
insert into public.global_connection_dario_verificaciones(recepcion_id,almacen_id,tracking,estado,verificado_en,fuente,detalle)
select distinct on (g.id) g.id,g.almacen_id,g.tracking,'registrado',coalesce(d.ultimo_visto_en,d.actualizado_en,now()),'historial','Coincidencia en historial de Darío'
from public.global_connection_recepciones g join public.dario_tracking_sync d on (upper(trim(d.tracking_codigo))=upper(trim(g.tracking)) or trim(d.dario_guide_number)=trim(g.almacen_id))
order by g.id,d.ultimo_visto_en desc nulls last;

-- Portal-specific verification records are operational data, initialized separately.
