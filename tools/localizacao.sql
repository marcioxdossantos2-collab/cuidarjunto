-- Cuidar Junto: localização em tempo real (só com o app aberto).
-- O paciente liga, pausa e desliga. A família e os cuidadores do paciente só veem.
-- Guarda só a última posição de cada paciente, e ela some depois de 24 horas.
-- Aplicar com tools/sql.sh depois de copiar o banco. Pode rodar de novo sem estragar nada.

create table if not exists public.localizacoes (
  paciente_id uuid primary key references public.pacientes(id) on delete cascade,
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  precisao    real check (precisao is null or precisao >= 0),
  estado      text not null default 'ativo' check (estado in ('ativo','pausado')),
  em          timestamptz not null default now()
);

alter table public.localizacoes enable row level security;
-- Sem políticas: ninguém lê nem grava a tabela direto. Só pelas funções abaixo.
revoke all on table public.localizacoes from public, anon, authenticated;

-- O paciente envia a própria posição. Apaga posições com mais de 24 horas.
create or replace function public.loc_enviar(pid uuid, p_lat double precision, p_lng double precision, p_precisao real default null)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare agora timestamptz := now();
begin
  if auth.uid() is null or public.papel_em(pid) is distinct from 'paciente' then raise exception 'so_o_paciente'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'posicao_invalida'; end if;
  delete from public.localizacoes where em < agora - interval '24 hours';
  insert into public.localizacoes (paciente_id, usuario_id, lat, lng, precisao, estado, em)
  values (pid, auth.uid(), p_lat, p_lng, least(coalesce(p_precisao, 0), 100000), 'ativo', agora)
  on conflict (paciente_id) do update
    set usuario_id = excluded.usuario_id, lat = excluded.lat, lng = excluded.lng,
        precisao = excluded.precisao, estado = 'ativo', em = excluded.em;
  return agora;
end $$;

-- O paciente pausa: a família vê que está pausado, sem a posição.
create or replace function public.loc_pausar(pid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.papel_em(pid) is distinct from 'paciente' then raise exception 'so_o_paciente'; end if;
  update public.localizacoes set estado = 'pausado', em = now() where paciente_id = pid and usuario_id = auth.uid();
end $$;

-- Desligar apaga a posição. O paciente ou o responsável (dono) podem apagar.
create or replace function public.loc_apagar(pid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.papel_em(pid) not in ('paciente','dono') then raise exception 'sem_permissao'; end if;
  delete from public.localizacoes where paciente_id = pid;
end $$;

-- Quem é do círculo do paciente vê a última posição das últimas 24 horas.
-- Se pausado, devolve só o estado e a hora, sem a posição.
-- Se quem enviou não é mais paciente desse cadastro, não devolve nada.
create or replace function public.loc_ver(pid uuid)
returns table (lat double precision, lng double precision, precisao real, estado text, em timestamptz)
language sql stable security definer set search_path = public as $$
  select case when l.estado = 'ativo' then l.lat end,
         case when l.estado = 'ativo' then l.lng end,
         case when l.estado = 'ativo' then l.precisao end,
         l.estado, l.em
    from public.localizacoes l
   where l.paciente_id = pid
     and public.e_membro(pid)
     and l.em > now() - interval '24 hours'
     and exists (select 1 from public.membros_paciente m
                  where m.paciente_id = pid and m.usuario_id = l.usuario_id and m.papel = 'paciente')
$$;

revoke all on function public.loc_enviar(uuid, double precision, double precision, real), public.loc_pausar(uuid),
                       public.loc_apagar(uuid), public.loc_ver(uuid) from public, anon;
grant execute on function public.loc_enviar(uuid, double precision, double precision, real), public.loc_pausar(uuid),
                          public.loc_apagar(uuid), public.loc_ver(uuid) to authenticated;
