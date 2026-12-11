-- Família conectada: pacientes na nuvem, convites, membros e acesso pelo plano do dono.
begin;

alter table public.pacientes add column if not exists versao int not null default 0;
alter table public.pacientes add column if not exists atualizado_por uuid;
alter table public.pacientes alter column dados set default '{}'::jsonb;

-- Papel de quem está logado em um paciente: dono, cuidador (registra) ou leitura (só acompanha)
create or replace function public.papel_em(pid uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.pacientes where id = pid and dono_id = auth.uid()) then 'dono'
    else (select papel from public.membros_paciente where paciente_id = pid and usuario_id = auth.uid() limit 1)
  end
$$;

create or replace function public.e_membro(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.papel_em(pid) is not null
$$;

-- Papéis válidos para membros
alter table public.membros_paciente drop constraint if exists membros_paciente_papel_check;
alter table public.membros_paciente drop constraint if exists membros_papel_ok;
update public.membros_paciente set papel = 'cuidador' where papel not in ('dono','cuidador','leitura');
alter table public.membros_paciente add constraint membros_papel_ok check (papel in ('dono','cuidador','leitura'));
create unique index if not exists membros_paciente_uq on public.membros_paciente (paciente_id, usuario_id);

-- Quem é membro pode sair sozinho
drop policy if exists mem_sair on public.membros_paciente;
create policy mem_sair on public.membros_paciente for delete using (usuario_id = auth.uid());

-- Limite de pacientes pelo plano do dono
create or replace function public.checar_limite_pacientes() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int; n int;
begin
  select p.max_pacientes into lim from public.assinaturas a join public.planos p on p.codigo = a.plano where a.usuario_id = new.dono_id;
  select count(*) into n from public.pacientes where dono_id = new.dono_id;
  if lim is not null and n >= lim then
    raise exception 'limite_pacientes' using hint = 'Seu plano permite até ' || lim || ' paciente(s).';
  end if;
  return new;
end $$;
drop trigger if exists pacientes_limite on public.pacientes;
create trigger pacientes_limite before insert on public.pacientes for each row execute function public.checar_limite_pacientes();

-- Convites
create table if not exists public.convites (
  codigo text primary key,
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  papel text not null check (papel in ('cuidador','leitura')),
  criado_por uuid not null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '7 days',
  usado_por uuid,
  usado_em timestamptz
);
alter table public.convites enable row level security; -- só pelas funções abaixo

create or replace function public.criar_convite(pid uuid, p_papel text default 'cuidador') returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if public.papel_em(pid) is distinct from 'dono' then raise exception 'so_o_dono_convida'; end if;
  if p_papel not in ('cuidador','leitura') then raise exception 'papel_invalido'; end if;
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 14);
  insert into public.convites (codigo, paciente_id, papel, criado_por) values (c, pid, p_papel, auth.uid());
  return c;
end $$;

create or replace function public.ver_convite(p_codigo text) returns table (paciente text, convidou text, papel text, valido boolean)
language sql stable security definer set search_path = public as $$
  select split_part(coalesce(pa.nome, 'Paciente'), ' ', 1), coalesce(pf.nome, 'Um familiar'), c.papel,
         (c.usado_por is null and c.expira_em > now())
  from public.convites c join public.pacientes pa on pa.id = c.paciente_id left join public.perfis pf on pf.id = c.criado_por
  where c.codigo = p_codigo
$$;

create or replace function public.aceitar_convite(p_codigo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.convites; dono uuid; lim int; n int;
begin
  if auth.uid() is null then raise exception 'entre_na_conta'; end if;
  select * into c from public.convites where codigo = p_codigo for update;
  if not found then raise exception 'convite_nao_existe'; end if;
  select dono_id into dono from public.pacientes where id = c.paciente_id;
  if dono = auth.uid() or exists (select 1 from public.membros_paciente where paciente_id = c.paciente_id and usuario_id = auth.uid()) then
    return c.paciente_id;
  end if;
  if c.usado_por is not null then raise exception 'convite_ja_usado'; end if;
  if c.expira_em < now() then raise exception 'convite_expirado'; end if;
  select p.max_cuidadores into lim from public.assinaturas a join public.planos p on p.codigo = a.plano where a.usuario_id = dono;
  select count(*) + 1 into n from public.membros_paciente where paciente_id = c.paciente_id;
  if lim is not null and n >= lim then raise exception 'limite_pessoas'; end if;
  insert into public.membros_paciente (paciente_id, usuario_id, papel) values (c.paciente_id, auth.uid(), c.papel);
  update public.convites set usado_por = auth.uid(), usado_em = now() where codigo = p_codigo;
  return c.paciente_id;
end $$;

-- Quem participa de um paciente (para a tela Família)
create or replace function public.membros_de(pid uuid) returns table (usuario_id uuid, nome text, email text, papel text)
language sql stable security definer set search_path = public as $$
  select pa.dono_id, pf.nome, u.email::text, 'dono'
    from public.pacientes pa left join public.perfis pf on pf.id = pa.dono_id left join auth.users u on u.id = pa.dono_id
   where pa.id = pid and public.e_membro(pid)
  union all
  select m.usuario_id, pf.nome, u.email::text, m.papel
    from public.membros_paciente m left join public.perfis pf on pf.id = m.usuario_id left join auth.users u on u.id = m.usuario_id
   where m.paciente_id = pid and m.papel <> 'dono' and public.e_membro(pid)
$$;

-- Situação de acesso: a própria assinatura ou, para convidados, a do dono do paciente
create or replace function public.minha_situacao() returns table (plano text, status text, vence_em timestamptz, convidado boolean)
language sql stable security definer set search_path = public as $$
  select a.plano, a.status::text, a.vence_em,
         (not public.acesso_ativo(auth.uid())) and exists (
           select 1 from public.membros_paciente m join public.pacientes pa on pa.id = m.paciente_id
            where m.usuario_id = auth.uid() and public.acesso_ativo(pa.dono_id))
  from public.assinaturas a where a.usuario_id = auth.uid()
$$;

revoke all on function public.criar_convite(uuid, text), public.aceitar_convite(text), public.membros_de(uuid), public.minha_situacao() from public, anon;
grant execute on function public.criar_convite(uuid, text), public.aceitar_convite(text), public.membros_de(uuid), public.minha_situacao() to authenticated;
grant execute on function public.ver_convite(text) to anon, authenticated;

-- Tempo real
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pacientes') then
    alter publication supabase_realtime add table public.pacientes;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'membros_paciente') then
    alter publication supabase_realtime add table public.membros_paciente;
  end if;
end $$;
alter table public.membros_paciente replica identity full;

commit;
select 'FAMILIA OK';
