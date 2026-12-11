-- Meus Remédios v2: acompanhar por link, receitas com foto.
begin;

-- ---------- acompanhar ----------
create table if not exists public.acomp_convites (
  codigo text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  criador_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('convidar', 'pedir')),
  ver_crises boolean not null default false,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '7 days',
  usado_por uuid references auth.users(id) on delete set null,
  usado_em timestamptz
);
create table if not exists public.acompanhamentos (
  dono_id uuid not null references auth.users(id) on delete cascade,
  seguidor_id uuid not null references auth.users(id) on delete cascade,
  ver_crises boolean not null default false,
  criado_em timestamptz not null default now(),
  primary key (dono_id, seguidor_id),
  constraint acomp_diferentes check (dono_id <> seguidor_id)
);
create index if not exists acomp_seguidor on public.acompanhamentos (seguidor_id);
alter table public.acomp_convites enable row level security;
alter table public.acompanhamentos enable row level security;
-- sem políticas: ninguém lê nem grava direto; tudo passa pelas funções abaixo
revoke all on public.acomp_convites, public.acompanhamentos from anon, authenticated;

create or replace function public.acomp_nome(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim((select d.dados->>'nome' from public.dados_pessoais d where d.usuario_id = u)), ''),
                  nullif(trim((select p.nome from public.perfis p where p.id = u)), ''),
                  split_part((select a.email from auth.users a where a.id = u), '@', 1))
$$;
revoke all on function public.acomp_nome(uuid) from public, anon, authenticated;

create or replace function public.acomp_criar_convite(p_tipo text, p_ver_crises boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare v_cod text;
begin
  if auth.uid() is null then raise exception 'sem_login'; end if;
  if p_tipo not in ('convidar', 'pedir') then raise exception 'tipo_invalido'; end if;
  if p_tipo = 'convidar' and not public.tem_acesso_pessoal() then raise exception 'sem_acesso'; end if;
  delete from public.acomp_convites where criador_id = auth.uid() and (expira_em < now() or usado_em is not null);
  if (select count(*) from public.acomp_convites where criador_id = auth.uid()) >= 10 then raise exception 'muitos_convites'; end if;
  insert into public.acomp_convites (criador_id, tipo, ver_crises) values (auth.uid(), p_tipo, coalesce(p_ver_crises, false)) returning codigo into v_cod;
  return v_cod;
end $$;

create or replace function public.acomp_ver_convite(p_codigo text) returns table (tipo text, nome text, valido boolean, meu boolean)
language sql stable security definer set search_path = public as $$
  select c.tipo, split_part(public.acomp_nome(c.criador_id), ' ', 1), (c.usado_em is null and c.expira_em > now()), (c.criador_id = auth.uid())
  from public.acomp_convites c where c.codigo = p_codigo
$$;

create or replace function public.acomp_aceitar(p_codigo text, p_ver_crises boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare c public.acomp_convites; v_dono uuid; v_seg uuid; v_crises boolean;
begin
  if auth.uid() is null then raise exception 'sem_login'; end if;
  select * into c from public.acomp_convites where codigo = p_codigo for update;
  if not found then raise exception 'convite_nao_existe'; end if;
  if c.usado_em is not null then raise exception 'convite_ja_usado'; end if;
  if c.expira_em < now() then raise exception 'convite_vencido'; end if;
  if c.criador_id = auth.uid() then raise exception 'convite_proprio'; end if;
  if c.tipo = 'convidar' then v_dono := c.criador_id; v_seg := auth.uid(); v_crises := c.ver_crises;
  else
    if not public.tem_acesso_pessoal() then raise exception 'sem_acesso'; end if;
    v_dono := auth.uid(); v_seg := c.criador_id; v_crises := coalesce(p_ver_crises, false);
  end if;
  if (select count(*) from public.acompanhamentos where dono_id = v_dono) >= 10 then raise exception 'muitas_pessoas'; end if;
  insert into public.acompanhamentos (dono_id, seguidor_id, ver_crises) values (v_dono, v_seg, v_crises)
    on conflict (dono_id, seguidor_id) do update set ver_crises = excluded.ver_crises;
  update public.acomp_convites set usado_por = auth.uid(), usado_em = now() where codigo = p_codigo;
  return 'ok';
end $$;

-- o que quem acompanha pode ver: remédios, doses e usos recentes; crises só se o dono permitiu
create or replace function public.acomp_resumo(p_dados jsonb, p_crises boolean) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'nome', coalesce(p_dados->'nome', '""'::jsonb),
    'meds', coalesce((select jsonb_agg(m - 'obs' - 'compras') from jsonb_array_elements(case when jsonb_typeof(p_dados->'meds') = 'array' then p_dados->'meds' else '[]'::jsonb end) m), '[]'::jsonb),
    'doses', coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(case when jsonb_typeof(p_dados->'doses') = 'object' then p_dados->'doses' else '{}'::jsonb end) e
                       where left(e.key, 10) >= to_char(now() - interval '2 days', 'YYYY-MM-DD')), '{}'::jsonb),
    'sos', coalesce((select jsonb_agg(x) from jsonb_array_elements(case when jsonb_typeof(p_dados->'sos') = 'array' then p_dados->'sos' else '[]'::jsonb end) x
                     where jsonb_typeof(x->'ts') = 'number' and (x->>'ts')::numeric >= extract(epoch from now() - interval '31 days') * 1000), '[]'::jsonb),
    'eventos', case when p_crises then coalesce((select jsonb_agg(jsonb_build_object('id', x->'id', 'tipo', x->'tipo', 'ts', x->'ts', 'int', x->'int', 'titulo', x->'titulo'))
                     from jsonb_array_elements(case when jsonb_typeof(p_dados->'eventos') = 'array' then p_dados->'eventos' else '[]'::jsonb end) x
                     where jsonb_typeof(x->'ts') = 'number' and (x->>'ts')::numeric >= extract(epoch from now() - interval '31 days') * 1000), '[]'::jsonb) else null end)
$$;
revoke all on function public.acomp_resumo(jsonb, boolean) from public, anon, authenticated;

create or replace function public.acomp_lista() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'me_seguem', coalesce((select jsonb_agg(jsonb_build_object('id', a.seguidor_id, 'nome', public.acomp_nome(a.seguidor_id), 'email', (select u.email from auth.users u where u.id = a.seguidor_id), 'ver_crises', a.ver_crises, 'desde', a.criado_em) order by a.criado_em)
                           from public.acompanhamentos a where a.dono_id = auth.uid()), '[]'::jsonb),
    'eu_sigo', coalesce((select jsonb_agg(jsonb_build_object('id', a.dono_id, 'nome', public.acomp_nome(a.dono_id), 'ver_crises', a.ver_crises, 'desde', a.criado_em,
                           'atualizado_em', d.atualizado_em, 'dados', case when d.usuario_id is null then null else public.acomp_resumo(d.dados, a.ver_crises) end) order by a.criado_em)
                         from public.acompanhamentos a left join public.dados_pessoais d on d.usuario_id = a.dono_id where a.seguidor_id = auth.uid()), '[]'::jsonb),
    'convites', coalesce((select jsonb_agg(jsonb_build_object('codigo', c.codigo, 'tipo', c.tipo, 'ver_crises', c.ver_crises, 'expira_em', c.expira_em) order by c.criado_em desc)
                          from public.acomp_convites c where c.criador_id = auth.uid() and c.usado_em is null and c.expira_em > now()), '[]'::jsonb)) end
$$;

create or replace function public.acomp_remover(p_outro uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.acompanhamentos where (dono_id = auth.uid() and seguidor_id = p_outro) or (dono_id = p_outro and seguidor_id = auth.uid())
$$;
create or replace function public.acomp_crises(p_seguidor uuid, p_ver boolean) returns void
language sql security definer set search_path = public as $$
  update public.acompanhamentos set ver_crises = coalesce(p_ver, false) where dono_id = auth.uid() and seguidor_id = p_seguidor
$$;
create or replace function public.acomp_cancelar_convite(p_codigo text) returns void
language sql security definer set search_path = public as $$
  delete from public.acomp_convites where codigo = p_codigo and criador_id = auth.uid()
$$;
create or replace function public.acomp_sou_seguidor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.acompanhamentos where seguidor_id = auth.uid())
$$;
revoke all on function public.acomp_criar_convite(text, boolean), public.acomp_aceitar(text, boolean), public.acomp_lista(), public.acomp_remover(uuid), public.acomp_crises(uuid, boolean), public.acomp_cancelar_convite(text), public.acomp_sou_seguidor() from public, anon;
grant execute on function public.acomp_criar_convite(text, boolean), public.acomp_aceitar(text, boolean), public.acomp_lista(), public.acomp_remover(uuid), public.acomp_crises(uuid, boolean), public.acomp_cancelar_convite(text), public.acomp_sou_seguidor() to authenticated;
revoke all on function public.acomp_ver_convite(text) from public;
grant execute on function public.acomp_ver_convite(text) to anon, authenticated;

-- ---------- receitas ----------
create table if not exists public.receitas_pessoais (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now(),
  imagem text not null,
  mini text,
  texto text,
  itens jsonb not null default '[]'::jsonb,
  constraint receita_imagem check (imagem like 'data:image/jpeg;base64,%' and octet_length(imagem) < 1000000),
  constraint receita_mini check (mini is null or (mini like 'data:image/jpeg;base64,%' and octet_length(mini) < 40000)),
  constraint receita_texto check (texto is null or octet_length(texto) < 20000),
  constraint receita_itens check (octet_length(itens::text) < 20000)
);
create index if not exists receitas_usuario on public.receitas_pessoais (usuario_id, criado_em desc);
alter table public.receitas_pessoais enable row level security;
drop policy if exists rc_ler on public.receitas_pessoais;
create policy rc_ler on public.receitas_pessoais for select using (usuario_id = auth.uid());
drop policy if exists rc_criar on public.receitas_pessoais;
create policy rc_criar on public.receitas_pessoais for insert with check (usuario_id = auth.uid() and public.tem_acesso_pessoal());
drop policy if exists rc_editar on public.receitas_pessoais;
create policy rc_editar on public.receitas_pessoais for update using (usuario_id = auth.uid() and public.tem_acesso_pessoal()) with check (usuario_id = auth.uid());
drop policy if exists rc_apagar on public.receitas_pessoais;
create policy rc_apagar on public.receitas_pessoais for delete using (usuario_id = auth.uid());
revoke all on public.receitas_pessoais from anon;
grant select, insert, update, delete on public.receitas_pessoais to authenticated;

create or replace function public.receita_limite() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.receitas_pessoais where usuario_id = new.usuario_id) >= 30 then raise exception 'limite_receitas'; end if;
  return new;
end $$;
drop trigger if exists receita_limite on public.receitas_pessoais;
create trigger receita_limite before insert on public.receitas_pessoais for each row execute function public.receita_limite();

commit;
select 'PESSOAL-V2 OK';
