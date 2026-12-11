-- Esquema relacional · Plan de buses Oficina 1 (sin datos de personas)
create schema if not exists private;

create table public.tipos_personal (id smallint generated always as identity primary key, nombre text not null unique check (length(trim(nombre))>0));
create table public.areas (id smallint generated always as identity primary key, nombre text not null unique check (length(trim(nombre))>0));
create table public.distritos (id smallint generated always as identity primary key, nombre text not null unique check (length(trim(nombre))>0));
create table public.modos_transporte (id smallint generated always as identity primary key, nombre text not null unique check (length(trim(nombre))>0), es_corporativo boolean not null default false);
create table public.oficinas (
  id smallint generated always as identity primary key, nombre text not null unique, sede text not null,
  lat double precision not null check (lat between -13.5 and -11.0), lon double precision not null check (lon between -77.5 and -76.5),
  created_at timestamptz not null default now());
create table public.personas (
  id bigint generated always as identity primary key,
  tipo_id smallint not null references public.tipos_personal(id) on delete restrict,
  numero integer not null check (numero > 0),
  oficina_id smallint not null references public.oficinas(id) on delete restrict,
  area_id smallint not null references public.areas(id) on delete restrict,
  distrito_id smallint not null references public.distritos(id) on delete restrict,
  modo_id smallint not null references public.modos_transporte(id) on delete restrict,
  trabaja boolean not null default true,
  lat double precision not null check (lat between -13.5 and -11.0), lon double precision not null check (lon between -77.5 and -76.5),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (tipo_id, numero));
create index personas_oficina_idx on public.personas(oficina_id);
create index personas_area_idx on public.personas(area_id);
create index personas_distrito_idx on public.personas(distrito_id);
create index personas_modo_idx on public.personas(modo_id);
create table public.perfiles (user_id uuid primary key references auth.users(id) on delete cascade, email text not null,
  rol text not null default 'pendiente' check (rol in ('admin','lector','pendiente')), created_at timestamptz not null default now());
create table public.auditoria (id bigint generated always as identity primary key, fecha timestamptz not null default now(), usuario_id uuid, usuario_email text,
  tabla text not null, registro_id text, accion text not null check (accion in ('INSERT','UPDATE','DELETE')), antes jsonb, despues jsonb);
create index auditoria_fecha_idx on public.auditoria(fecha desc);

-- Roles: el primer usuario es admin; los demás quedan 'pendiente'
create function private.mi_rol() returns text language sql stable security definer set search_path='' as $$ select rol from public.perfiles where user_id=(select auth.uid()) $$;
create function private.es_admin() returns boolean language sql stable security definer set search_path='' as $$ select coalesce((select rol='admin' from public.perfiles where user_id=(select auth.uid())),false) $$;
create function private.puede_leer() returns boolean language sql stable security definer set search_path='' as $$ select coalesce((select rol in ('admin','lector') from public.perfiles where user_id=(select auth.uid())),false) $$;
revoke all on function private.mi_rol(), private.es_admin(), private.puede_leer() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.mi_rol(), private.es_admin(), private.puede_leer() to authenticated;

create function private.nuevo_usuario() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.perfiles(user_id,email,rol) values (new.id,coalesce(new.email,''),
  case when exists(select 1 from public.perfiles where rol='admin') then 'pendiente' else 'admin' end); return new; end $$;
revoke all on function private.nuevo_usuario() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.nuevo_usuario();

create function private.tocar_updated_at() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end $$;
create trigger personas_updated before update on public.personas for each row execute function private.tocar_updated_at();

create function private.proteger_ultimo_admin() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.rol='admin' and (tg_op='DELETE' or new.rol<>'admin') then
    if not exists(select 1 from public.perfiles where rol='admin' and user_id<>old.user_id) then raise exception 'Debe existir al menos un administrador'; end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
revoke all on function private.proteger_ultimo_admin() from public, anon, authenticated;
create trigger perfiles_ultimo_admin before update or delete on public.perfiles for each row execute function private.proteger_ultimo_admin();

create function private.registrar_auditoria() returns trigger language plpgsql security definer set search_path='' as $$
declare j jsonb; uid uuid:=(select auth.uid()); mail text;
begin
  select email into mail from public.perfiles where user_id=uid;
  j:=to_jsonb(case when tg_op='DELETE' then old else new end);
  insert into public.auditoria(usuario_id,usuario_email,tabla,registro_id,accion,antes,despues)
  values (uid,coalesce(mail,'sistema'),tg_table_name,coalesce(j->>'id',j->>'user_id'),tg_op,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end, case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return null;
end $$;
revoke all on function private.registrar_auditoria() from public, anon, authenticated;
create trigger aud_personas after insert or update or delete on public.personas for each row execute function private.registrar_auditoria();
create trigger aud_areas after insert or update or delete on public.areas for each row execute function private.registrar_auditoria();
create trigger aud_distritos after insert or update or delete on public.distritos for each row execute function private.registrar_auditoria();
create trigger aud_modos after insert or update or delete on public.modos_transporte for each row execute function private.registrar_auditoria();
create trigger aud_oficinas after insert or update or delete on public.oficinas for each row execute function private.registrar_auditoria();
create trigger aud_perfiles after update or delete on public.perfiles for each row execute function private.registrar_auditoria();

-- Row Level Security: lectura admin/lector; escritura solo admin
alter table public.tipos_personal enable row level security; alter table public.areas enable row level security;
alter table public.distritos enable row level security; alter table public.modos_transporte enable row level security;
alter table public.oficinas enable row level security; alter table public.personas enable row level security;
alter table public.perfiles enable row level security; alter table public.auditoria enable row level security;
create policy leer_tipos on public.tipos_personal for select to authenticated using (private.puede_leer());
create policy leer_areas on public.areas for select to authenticated using (private.puede_leer());
create policy leer_distritos on public.distritos for select to authenticated using (private.puede_leer());
create policy leer_modos on public.modos_transporte for select to authenticated using (private.puede_leer());
create policy leer_oficinas on public.oficinas for select to authenticated using (private.puede_leer());
create policy leer_personas on public.personas for select to authenticated using (private.puede_leer());
do $$ declare t text; begin
  foreach t in array array['areas','distritos','modos_transporte','oficinas','personas'] loop
    execute format('create policy ins_%1$s on public.%1$s for insert to authenticated with check (private.es_admin())',t);
    execute format('create policy upd_%1$s on public.%1$s for update to authenticated using (private.es_admin()) with check (private.es_admin())',t);
    execute format('create policy del_%1$s on public.%1$s for delete to authenticated using (private.es_admin())',t);
  end loop; end $$;
create policy ver_perfiles on public.perfiles for select to authenticated using (user_id=(select auth.uid()) or private.es_admin());
create policy upd_perfiles on public.perfiles for update to authenticated using (private.es_admin()) with check (private.es_admin());
create policy del_perfiles on public.perfiles for delete to authenticated using (private.es_admin());
create policy ver_auditoria on public.auditoria for select to authenticated using (private.es_admin());
revoke all on all tables in schema public from anon;

create view public.v_personas with (security_invoker=true) as
select p.id, t.nombre||' '||p.numero as nombre, t.nombre as tipo, p.numero, o.nombre as oficina, o.sede, a.nombre as area, d.nombre as distrito,
       m.nombre as modo, m.es_corporativo, p.trabaja, p.lat, p.lon, p.tipo_id, p.oficina_id, p.area_id, p.distrito_id, p.modo_id, p.created_at, p.updated_at
from public.personas p join public.tipos_personal t on t.id=p.tipo_id join public.oficinas o on o.id=p.oficina_id
join public.areas a on a.id=p.area_id join public.distritos d on d.id=p.distrito_id join public.modos_transporte m on m.id=p.modo_id;
revoke all on public.v_personas from anon; grant select on public.v_personas to authenticated;
