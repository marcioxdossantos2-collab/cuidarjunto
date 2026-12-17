-- Cuidar Junto: lembretes no celular com o app fechado (Web Push).
-- Quem liga no celular fica inscrito para um paciente:
--   o paciente recebe "Hora do remédio" no horário de cada dose;
--   a família e os cuidadores recebem um aviso se a dose passar 30 minutos sem ser marcada.
-- O envio é feito pelo serviço cuidarjunto-lembretes, que só usa as funções push_envio_* abaixo
-- com um usuário próprio do banco (cj_lembretes), sem acesso direto às tabelas.
-- A chave pública fica em push_config; a chave privada fica só no servidor, fora do banco e do repositório.
-- Aplicar com tools/aplica-lembretes.sh. Pode rodar de novo sem estragar nada.

create table if not exists public.push_config (
  k text primary key,
  v text not null
);

create table if not exists public.push_inscricoes (
  id          bigserial primary key,
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  endpoint    text not null check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh      text not null check (length(p256dh) between 20 and 200),
  auth        text not null check (length(auth) between 8 and 100),
  tipo        text not null check (tipo in ('lembrete','atraso')),
  criado_em   timestamptz not null default now(),
  falhas      int not null default 0,
  unique (endpoint, paciente_id)
);
create index if not exists push_inscricoes_paciente on public.push_inscricoes (paciente_id);

create table if not exists public.push_enviados (
  inscricao_id bigint not null references public.push_inscricoes(id) on delete cascade,
  chave        text not null,
  em           timestamptz not null default now(),
  primary key (inscricao_id, chave)
);

alter table public.push_config enable row level security;
alter table public.push_inscricoes enable row level security;
alter table public.push_enviados enable row level security;
-- Sem políticas: ninguém lê nem grava direto. Só pelas funções abaixo.
revoke all on table public.push_config, public.push_inscricoes, public.push_enviados from public, anon, authenticated;
revoke all on sequence public.push_inscricoes_id_seq from public, anon, authenticated;

-- O app pega a chave pública para inscrever o celular.
create or replace function public.push_chave() returns text
language sql stable security definer set search_path = public as $$
  select v from public.push_config where k = 'vapid_publica'
$$;

-- Liga os avisos deste celular para um paciente. O tipo vem do papel de quem liga.
create or replace function public.push_salvar(pid uuid, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare pap text := public.papel_em(pid);
begin
  if auth.uid() is null or pap is null then raise exception 'sem_permissao'; end if;
  insert into public.push_inscricoes as i (usuario_id, paciente_id, endpoint, p256dh, auth, tipo)
  values (auth.uid(), pid, p_endpoint, p_p256dh, p_auth,
          case when pap = 'paciente' then 'lembrete' else 'atraso' end)
  on conflict (endpoint, paciente_id) do update
    set usuario_id = excluded.usuario_id, p256dh = excluded.p256dh, auth = excluded.auth,
        tipo = excluded.tipo, falhas = 0;
end $$;

create or replace function public.push_remover(pid uuid, p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem_permissao'; end if;
  delete from public.push_inscricoes i
   where i.paciente_id = pid and i.endpoint = p_endpoint and i.usuario_id = auth.uid();
end $$;

create or replace function public.push_tem(pid uuid, p_endpoint text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.push_inscricoes i
                  where i.paciente_id = pid and i.endpoint = p_endpoint and i.usuario_id = auth.uid())
$$;

-- Para o serviço de envio: inscrições ainda válidas com os dados do paciente.
-- Quem saiu do círculo do paciente (ou mudou de papel) deixa de receber.
create or replace function public.push_envio_alvos()
returns table (inscricao_id bigint, endpoint text, p256dh text, auth text, tipo text, paciente_id uuid, nome text, dados jsonb)
language sql stable security definer set search_path = public as $$
  select i.id, i.endpoint, i.p256dh, i.auth, i.tipo, p.id, p.nome, p.dados
    from public.push_inscricoes i
    join public.pacientes p on p.id = i.paciente_id
   where (i.tipo = 'lembrete' and exists (select 1 from public.membros_paciente m
                                            where m.paciente_id = p.id and m.usuario_id = i.usuario_id and m.papel = 'paciente'))
      or (i.tipo = 'atraso' and (p.dono_id = i.usuario_id or exists (select 1 from public.membros_paciente m
                                            where m.paciente_id = p.id and m.usuario_id = i.usuario_id and m.papel <> 'paciente')))
$$;

-- Marca que o aviso foi mandado. Devolve falso se já tinha sido (assim nunca manda duas vezes).
create or replace function public.push_envio_marcar(iid bigint, ch text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.push_enviados (inscricao_id, chave) values (iid, ch) on conflict do nothing;
  return found;
end $$;

-- O celular não aceita mais (aplicativo apagado, aviso desligado): apaga a inscrição.
-- Outros erros contam falhas; depois de 20 seguidas, apaga também.
create or replace function public.push_envio_falhou(iid bigint, apagar boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if apagar then delete from public.push_inscricoes where id = iid;
  else update public.push_inscricoes set falhas = falhas + 1 where id = iid;
       delete from public.push_inscricoes where id = iid and falhas >= 20;
  end if;
end $$;

create or replace function public.push_envio_ok(iid bigint) returns void
language sql security definer set search_path = public as $$
  update public.push_inscricoes set falhas = 0 where id = iid and falhas > 0
$$;

create or replace function public.push_envio_limpar() returns void
language sql security definer set search_path = public as $$
  delete from public.push_enviados where em < now() - interval '3 days'
$$;

revoke all on function public.push_chave(), public.push_salvar(uuid, text, text, text), public.push_remover(uuid, text),
                       public.push_tem(uuid, text), public.push_envio_alvos(), public.push_envio_marcar(bigint, text),
                       public.push_envio_falhou(bigint, boolean), public.push_envio_ok(bigint), public.push_envio_limpar() from public, anon, authenticated;
grant execute on function public.push_chave() to anon, authenticated;
grant execute on function public.push_salvar(uuid, text, text, text), public.push_remover(uuid, text), public.push_tem(uuid, text) to authenticated;

-- Usuário do serviço de envio: só executa as funções push_envio_*.
-- A senha é posta pelo tools/aplica-lembretes.sh, gerada no servidor.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'cj_lembretes') then
    create role cj_lembretes login nosuperuser nocreatedb nocreaterole noinherit;
  end if;
end $$;
grant usage on schema public to cj_lembretes;
grant execute on function public.push_envio_alvos(), public.push_envio_marcar(bigint, text), public.push_envio_falhou(bigint, boolean),
                          public.push_envio_ok(bigint), public.push_envio_limpar() to cj_lembretes;
