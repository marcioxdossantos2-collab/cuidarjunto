-- Cuidar Junto: plano Empresas (home care e casas de repouso).
-- Equipe com papéis (gestor, supervisor, cuidador), convite da equipe por link, escalas de plantão.
-- Quem entra na equipe passa a participar de todos os pacientes da empresa como cuidador (usa as regras de acesso que já existem).
-- Só mexe em contas com plano Empresas; nada muda para Grátis, Família e Profissional.
begin;

create table if not exists public.empresas (
  dono_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 80),
  criado_em timestamptz not null default now()
);
create table if not exists public.equipe (
  dono_id uuid not null references auth.users(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  papel text not null check (papel in ('supervisor','cuidador')),
  criado_em timestamptz not null default now(),
  primary key (dono_id, usuario_id),
  check (dono_id <> usuario_id)
);
create index if not exists equipe_usuario on public.equipe (usuario_id);
create table if not exists public.equipe_convites (
  codigo text primary key,
  dono_id uuid not null references auth.users(id) on delete cascade,
  papel text not null check (papel in ('supervisor','cuidador')),
  nome text check (nome is null or char_length(nome) <= 60),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '7 days',
  usado_por uuid,
  usado_em timestamptz
);
create table if not exists public.escalas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  paciente_id uuid references public.pacientes(id) on delete cascade, -- vazio = todos os pacientes
  inicio timestamptz not null,
  fim timestamptz not null,
  obs text check (obs is null or char_length(obs) <= 200),
  criado_por uuid,
  criado_em timestamptz not null default now(),
  check (fim > inicio and fim - inicio <= interval '48 hours')
);
create index if not exists escalas_dono_inicio on public.escalas (dono_id, inicio);
create index if not exists escalas_usuario_inicio on public.escalas (usuario_id, inicio);

alter table public.empresas enable row level security;
alter table public.equipe enable row level security;
alter table public.equipe_convites enable row level security; -- só pelas funções abaixo
alter table public.escalas enable row level security;

-- A conta do gestor está no plano Empresas agora?
create or replace function public.empresa_ativa(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.plano_efetivo(d) = 'empresas', false)
$$;
-- Quem logou gerencia a empresa de d? (o próprio gestor ou um supervisor da equipe)
create or replace function public.gere_empresa(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = d or exists (select 1 from public.equipe e where e.dono_id = d and e.usuario_id = auth.uid() and e.papel = 'supervisor')
$$;
create or replace function public.na_empresa(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = d or exists (select 1 from public.equipe e where e.dono_id = d and e.usuario_id = auth.uid())
$$;

drop policy if exists emp_ver on public.empresas;
create policy emp_ver on public.empresas for select using (public.na_empresa(dono_id));
drop policy if exists eq_ver on public.equipe;
create policy eq_ver on public.equipe for select using (public.na_empresa(dono_id));
drop policy if exists esc_ver on public.escalas;
create policy esc_ver on public.escalas for select using (usuario_id = auth.uid() or public.gere_empresa(dono_id));
drop policy if exists esc_criar on public.escalas;
create policy esc_criar on public.escalas for insert with check (
  public.gere_empresa(dono_id) and public.empresa_ativa(dono_id)
  and exists (select 1 from public.equipe e where e.dono_id = escalas.dono_id and e.usuario_id = escalas.usuario_id)
  and (paciente_id is null or exists (select 1 from public.pacientes p where p.id = escalas.paciente_id and p.dono_id = escalas.dono_id)));
drop policy if exists esc_mudar on public.escalas;
create policy esc_mudar on public.escalas for update using (public.gere_empresa(dono_id)) with check (
  public.gere_empresa(dono_id) and public.empresa_ativa(dono_id)
  and exists (select 1 from public.equipe e where e.dono_id = escalas.dono_id and e.usuario_id = escalas.usuario_id)
  and (paciente_id is null or exists (select 1 from public.pacientes p where p.id = escalas.paciente_id and p.dono_id = escalas.dono_id)));
drop policy if exists esc_apagar on public.escalas;
create policy esc_apagar on public.escalas for delete using (public.gere_empresa(dono_id));
grant select, insert, update, delete on public.escalas to authenticated;
grant select on public.empresas, public.equipe to authenticated;

-- Nome da empresa (aparece no convite e na tela da equipe)
create or replace function public.empresa_salvar(p_nome text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := left(trim(coalesce(p_nome, '')), 80);
begin
  if not public.empresa_ativa(auth.uid()) then raise exception 'so_plano_empresas'; end if;
  if char_length(n) < 2 then raise exception 'nome_curto'; end if;
  insert into public.empresas (dono_id, nome) values (auth.uid(), n) on conflict (dono_id) do update set nome = excluded.nome;
end $$;

create or replace function public.equipe_criar_convite(p_papel text default 'cuidador', p_nome text default null) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.empresa_ativa(auth.uid()) then raise exception 'so_plano_empresas'; end if;
  if p_papel not in ('supervisor','cuidador') then raise exception 'papel_invalido'; end if;
  delete from public.equipe_convites where dono_id = auth.uid() and usado_por is null and expira_em < now();
  if (select count(*) from public.equipe_convites where dono_id = auth.uid() and usado_por is null) >= 50 then raise exception 'muitos_convites'; end if;
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 14);
  insert into public.equipe_convites (codigo, dono_id, papel, nome) values (c, auth.uid(), p_papel, nullif(left(trim(coalesce(p_nome, '')), 60), ''));
  return c;
end $$;

create or replace function public.equipe_ver_convite(p_codigo text) returns table (empresa text, convidou text, papel text, valido boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(e.nome, pf.nome, 'a empresa'), coalesce(pf.nome, 'O gestor'), c.papel,
         (c.usado_por is null and c.expira_em > now() and public.empresa_ativa(c.dono_id))
  from public.equipe_convites c left join public.empresas e on e.dono_id = c.dono_id left join public.perfis pf on pf.id = c.dono_id
  where c.codigo = p_codigo
$$;

create or replace function public.equipe_aceitar(p_codigo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.equipe_convites;
begin
  if auth.uid() is null then raise exception 'entre_na_conta'; end if;
  select * into c from public.equipe_convites where codigo = p_codigo for update;
  if not found then raise exception 'convite_nao_existe'; end if;
  if c.dono_id = auth.uid() or exists (select 1 from public.equipe where dono_id = c.dono_id and usuario_id = auth.uid()) then return c.dono_id; end if;
  if c.usado_por is not null then raise exception 'convite_ja_usado'; end if;
  if c.expira_em < now() then raise exception 'convite_expirado'; end if;
  if not public.empresa_ativa(c.dono_id) then raise exception 'empresa_inativa'; end if;
  insert into public.equipe (dono_id, usuario_id, papel) values (c.dono_id, auth.uid(), c.papel);
  insert into public.membros_paciente (paciente_id, usuario_id, papel)
    select p.id, auth.uid(), 'cuidador' from public.pacientes p where p.dono_id = c.dono_id
    on conflict (paciente_id, usuario_id) do nothing;
  update public.equipe_convites set usado_por = auth.uid(), usado_em = now() where codigo = p_codigo;
  return c.dono_id;
end $$;

-- Equipe da empresa (o gestor aparece primeiro). Quem não é da empresa não vê nada.
create or replace function public.equipe_lista(p_dono uuid default null) returns table (usuario_id uuid, nome text, email text, papel text, desde timestamptz)
language sql stable security definer set search_path = public as $$
  with d as (select coalesce(p_dono, auth.uid()) as id)
  select d.id, pf.nome, u.email::text, 'gestor', null::timestamptz
    from d left join public.perfis pf on pf.id = d.id left join auth.users u on u.id = d.id
   where public.na_empresa(d.id) and (public.empresa_ativa(d.id) or exists (select 1 from public.equipe e2 where e2.dono_id = d.id))
  union all
  select e.usuario_id, pf.nome, case when public.gere_empresa(e.dono_id) or e.usuario_id = auth.uid() then u.email::text end, e.papel, e.criado_em
    from d join public.equipe e on e.dono_id = d.id left join public.perfis pf on pf.id = e.usuario_id left join auth.users u on u.id = e.usuario_id
   where public.na_empresa(d.id)
$$;

-- Empresas de que eu participo (para a tela Minha escala)
create or replace function public.minhas_empresas() returns table (dono_id uuid, empresa text, papel text, ativa boolean)
language sql stable security definer set search_path = public as $$
  select auth.uid(), coalesce(em.nome, pf.nome, 'Minha empresa'), 'gestor', public.empresa_ativa(auth.uid())
    from (select 1) x left join public.empresas em on em.dono_id = auth.uid() left join public.perfis pf on pf.id = auth.uid()
   where public.empresa_ativa(auth.uid()) or em.dono_id is not null or exists (select 1 from public.equipe where dono_id = auth.uid())
  union all
  select e.dono_id, coalesce(em.nome, pf.nome, 'Empresa'), e.papel, public.empresa_ativa(e.dono_id)
    from public.equipe e left join public.empresas em on em.dono_id = e.dono_id left join public.perfis pf on pf.id = e.dono_id
   where e.usuario_id = auth.uid()
$$;

create or replace function public.equipe_convites_pendentes() returns table (codigo text, papel text, nome text, expira_em timestamptz)
language sql stable security definer set search_path = public as $$
  select c.codigo, c.papel, c.nome, c.expira_em from public.equipe_convites c
   where c.dono_id = auth.uid() and c.usado_por is null and c.expira_em > now()
   order by c.criado_em desc
$$;
create or replace function public.equipe_cancelar_convite(p_codigo text) returns void
language sql security definer set search_path = public as $$
  delete from public.equipe_convites where codigo = p_codigo and dono_id = auth.uid() and usado_por is null
$$;

create or replace function public.equipe_mudar_papel(p_usuario uuid, p_papel text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_papel not in ('supervisor','cuidador') then raise exception 'papel_invalido'; end if;
  update public.equipe set papel = p_papel where dono_id = auth.uid() and usuario_id = p_usuario;
  if not found then raise exception 'nao_e_da_equipe'; end if;
end $$;

-- Tira da equipe: sai de todos os pacientes da empresa (como cuidador) e das escalas que ainda não aconteceram
create or replace function public.equipe_remover(p_usuario uuid, p_dono uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare d uuid := coalesce(p_dono, auth.uid());
begin
  if not (auth.uid() = d or auth.uid() = p_usuario) then raise exception 'sem_permissao'; end if;
  delete from public.equipe where dono_id = d and usuario_id = p_usuario;
  if not found then return; end if;
  delete from public.membros_paciente m using public.pacientes p
   where m.paciente_id = p.id and p.dono_id = d and m.usuario_id = p_usuario and m.papel = 'cuidador';
  delete from public.escalas where dono_id = d and usuario_id = p_usuario and fim > now();
end $$;

-- Paciente novo da empresa: toda a equipe já participa
create or replace function public.equipe_no_paciente_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.membros_paciente (paciente_id, usuario_id, papel)
    select new.id, e.usuario_id, 'cuidador' from public.equipe e where e.dono_id = new.dono_id
    on conflict (paciente_id, usuario_id) do nothing;
  return new;
end $$;
drop trigger if exists pacientes_equipe on public.pacientes;
create trigger pacientes_equipe after insert on public.pacientes for each row execute function public.equipe_no_paciente_novo();

-- Quem pode registrar: igual a antes; a equipe de uma empresa não entra no limite de pessoas por paciente
create or replace function public.pode_editar_paciente(pid uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare dono uuid; pl text; maxp int; maxc int; pos int; v_papel text;
begin
  if auth.uid() is null or pid is null then return false; end if;
  select dono_id into dono from public.pacientes where id = pid;
  if dono is null then return false; end if;
  pl := public.plano_efetivo(dono);
  if pl is null then return false; end if;
  select max_pacientes, max_cuidadores into maxp, maxc from public.planos where codigo = pl;
  if maxp is not null then
    select t.n into pos from (select p2.id, row_number() over (order by p2.criado_em, p2.id) n from public.pacientes p2 where p2.dono_id = dono) t where t.id = pid;
    if pos > maxp then return false; end if;
  end if;
  if dono = auth.uid() then return true; end if;
  select m.papel into v_papel from public.membros_paciente m where m.paciente_id = pid and m.usuario_id = auth.uid();
  if v_papel is null or v_papel not in ('cuidador','paciente') then return false; end if;
  if pl = 'empresas' and exists (select 1 from public.equipe e where e.dono_id = dono and e.usuario_id = auth.uid()) then return true; end if;
  if maxc is not null then
    select t.n into pos from (select m2.usuario_id, row_number() over (order by m2.criado_em, m2.usuario_id) n from public.membros_paciente m2 where m2.paciente_id = pid and m2.papel <> 'dono') t where t.usuario_id = auth.uid();
    if pos > maxc - 1 then return false; end if;
  end if;
  return true;
end $$;

revoke all on function public.empresa_ativa(uuid), public.gere_empresa(uuid), public.na_empresa(uuid), public.empresa_salvar(text),
  public.equipe_criar_convite(text, text), public.equipe_aceitar(text), public.equipe_lista(uuid), public.minhas_empresas(),
  public.equipe_convites_pendentes(), public.equipe_cancelar_convite(text), public.equipe_mudar_papel(uuid, text),
  public.equipe_remover(uuid, uuid), public.equipe_ver_convite(text), public.equipe_no_paciente_novo() from public, anon;
grant execute on function public.empresa_ativa(uuid), public.gere_empresa(uuid), public.na_empresa(uuid), public.empresa_salvar(text),
  public.equipe_criar_convite(text, text), public.equipe_aceitar(text), public.equipe_lista(uuid), public.minhas_empresas(),
  public.equipe_convites_pendentes(), public.equipe_cancelar_convite(text), public.equipe_mudar_papel(uuid, text),
  public.equipe_remover(uuid, uuid), public.equipe_ver_convite(text) to authenticated;
grant execute on function public.equipe_ver_convite(text) to anon;
revoke all on function public.pode_editar_paciente(uuid) from public, anon;
grant execute on function public.pode_editar_paciente(uuid) to authenticated, service_role;

-- Tempo real: a escala muda na tela de quem está de plantão
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'escalas') then
    alter publication supabase_realtime add table public.escalas;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
select 'EMPRESAS OK';
