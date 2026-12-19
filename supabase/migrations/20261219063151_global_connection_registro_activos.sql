
create or replace function public.gc_oex_tracking_coincide(a text,b text)
returns boolean language sql immutable security invoker set search_path='' as $$
 select coalesce(nullif(upper(btrim(a)),'')=nullif(upper(btrim(b)),'') or
 (least(length(btrim(a)),length(btrim(b)))>=18 and right(upper(btrim(a)),length(btrim(b)))=upper(btrim(b))) or
 (least(length(btrim(a)),length(btrim(b)))>=18 and right(upper(btrim(b)),length(btrim(a)))=upper(btrim(a))),false)
$$;
create or replace function public.gc_oex_motivo_duplicado(p_tracking text,p_almacen text)
returns text language plpgsql stable security invoker set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.usuarios u where u.id=auth.uid() and u.rol='admin') then raise exception 'Acceso restringido a administradores'; end if;
 if exists(select 1 from public.tracking_registros t where public.gc_oex_tracking_coincide(t.tracking,p_tracking) or nullif(btrim(t.almacen_id),'')=nullif(btrim(p_almacen),'')) then return 'Ya existe en trackings OEX'; end if;
 if exists(select 1 from public.envios e where public.gc_oex_tracking_coincide(e.tracking,p_tracking) or exists(
 select 1 from jsonb_array_elements(case when jsonb_typeof(e.trackings)='array' then e.trackings else '[]'::jsonb end) x
 where public.gc_oex_tracking_coincide(x->>'codigo',p_tracking) or public.gc_oex_tracking_coincide(x->>'tracking',p_tracking) or nullif(btrim(coalesce(x->>'almacenId',x->>'almacen_id')),'')=nullif(btrim(p_almacen),'')
 )) then return 'Ya existe en recibos OEX'; end if;
 return null;
end $$;
create or replace function public.gc_oex_pendientes()
returns table(recepcion_id uuid,motivo text) language plpgsql stable security invoker set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.usuarios u where u.id=auth.uid() and u.rol='admin') then raise exception 'Acceso restringido a administradores'; end if;
 return query select r.id,case when r.tracking_registro_id is not null or r.detalle?'historico_envio_id' then 'Ya vinculado en OEX' else public.gc_oex_motivo_duplicado(r.tracking,r.almacen_id) end
 from public.global_connection_recepciones r where r.estado='sin_asignar';
end $$;
create or replace function public.gc_oex_registrar(p_recepcion uuid,p_cliente bigint,p_destino text,p_tipo text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare r public.global_connection_recepciones%rowtype; c public.clientes%rowtype; v_id uuid; v_actor text; v_estado text; v_duplicado text; v_peso numeric; v_courier text;
begin
 select coalesce(u.nombre,u.email,'Usuario') into v_actor from public.usuarios u where u.id=auth.uid() and u.rol='admin';
 if v_actor is null then raise exception 'Acceso restringido a administradores'; end if;
 if p_destino is null or p_destino not in ('Managua','Ometepe') or p_tipo is null or p_tipo not in ('Aéreo','Marítimo') then raise exception 'Selecciona destino y tipo de envío válidos'; end if;
 -- Serialize this operation and other writes during the duplicate check.
 lock table public.tracking_registros,public.envios in share row exclusive mode;
 select * into r from public.global_connection_recepciones where id=p_recepcion for update;
 if not found or r.estado<>'sin_asignar' or r.tracking_registro_id is not null or r.detalle?'historico_envio_id' then raise exception 'Recepción ya vinculada o no disponible'; end if;
 if nullif(btrim(r.tracking),'') is null or nullif(btrim(r.almacen_id),'') is null then raise exception 'Tracking o almacén inválido'; end if;
 v_duplicado:=public.gc_oex_motivo_duplicado(r.tracking,r.almacen_id);
 if v_duplicado is not null then raise exception '%',v_duplicado; end if;
 select * into c from public.clientes where id=p_cliente;
 if not found then raise exception 'Cliente no encontrado'; end if;
 v_estado:=case lower(btrim(r.detalle->>'status_global')) when 'on hand' then 'Miami' when 'in transit' then 'Tránsito NI' when 'in country' then 'Nicaragua' else null end;
 if v_estado is null then raise exception 'Estado de Global sin confirmar; actualiza la lectura'; end if;
 select case when count(*)>0 and count(*)=count(*) filter(where jsonb_typeof(x->'peso_lb')='number' and (x->>'peso_lb')::numeric>0) then sum((x->>'peso_lb')::numeric) else 0 end into v_peso
 from jsonb_array_elements(case when jsonb_typeof(r.detalle->'logistica_global'->'filas')='array' then r.detalle->'logistica_global'->'filas' else '[]'::jsonb end) x;
 v_courier:=coalesce(nullif(btrim(r.detalle->'logistica_global'->>'transportista'),''),'N/A');
 insert into public.tracking_registros(cliente,contacto,tracking,estado,almacen_id,fecha_miami,destino,tipo_envio,proveedor_aduana_id,origen_registro,peso,courier,cliente_id,cliente_codigo,cliente_tipo,fecha,created_by,created_by_name)
 values(c.nombre,coalesce(c.telefono,c.whatsapp,''),btrim(r.tracking),v_estado,r.almacen_id,r.fecha_miami,p_destino,p_tipo,1,'global_connection',coalesce(v_peso,0),v_courier,c.id,c.codigo_cliente,coalesce(c.tipo_cliente,'General'),now(),auth.uid(),v_actor)
 returning id into v_id;
 update public.global_connection_recepciones set estado='asignado',tracking_registro_id=v_id,cliente_id=c.id,cliente_nombre=c.nombre,destino=p_destino,asignado_en=now(),asignado_por=auth.uid(),asignado_por_nombre=v_actor where id=r.id;
 return v_id;
end $$;
revoke execute on function public.gc_oex_tracking_coincide(text,text),public.gc_oex_motivo_duplicado(text,text),public.gc_oex_pendientes(),public.gc_oex_registrar(uuid,bigint,text,text) from public,anon;
grant execute on function public.gc_oex_tracking_coincide(text,text),public.gc_oex_motivo_duplicado(text,text),public.gc_oex_pendientes(),public.gc_oex_registrar(uuid,bigint,text,text) to authenticated;
