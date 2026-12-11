-- Painel de controle: e-mails, configurações, eventos do sistema e planos editáveis.
begin;

create table if not exists public.emails_enviados (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  para text not null,
  assunto text not null,
  tipo text not null default 'manual',
  usuario_id uuid,
  referencia text,
  status text not null default 'enviado',
  erro text,
  enviado_por uuid
);
create index if not exists emails_enviados_usuario on public.emails_enviados (usuario_id, tipo, referencia);
alter table public.emails_enviados enable row level security;
drop policy if exists emails_admin on public.emails_enviados;
create policy emails_admin on public.emails_enviados for select using (public.is_admin());

create table if not exists public.config_admin (
  chave text primary key,
  valor jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
alter table public.config_admin enable row level security;
drop policy if exists config_admin_ler on public.config_admin;
create policy config_admin_ler on public.config_admin for select using (public.is_admin());
drop policy if exists config_admin_gravar on public.config_admin;
create policy config_admin_gravar on public.config_admin for all using (public.is_admin()) with check (public.is_admin());
insert into public.config_admin (chave, valor) values
  ('automacoes', '{"boas_vindas": true, "teste_aviso": true, "dias_antes": 3, "teste_fim": true, "atraso": false}')
on conflict (chave) do nothing;

create table if not exists public.eventos_sistema (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  tipo text not null,
  detalhe text
);
alter table public.eventos_sistema enable row level security;
drop policy if exists eventos_sistema_admin on public.eventos_sistema;
create policy eventos_sistema_admin on public.eventos_sistema for select using (public.is_admin());

-- Planos: todos leem (site mostra os preços), só o admin altera
alter table public.planos enable row level security;
drop policy if exists planos_publico on public.planos;
create policy planos_publico on public.planos for select using (true);
drop policy if exists planos_admin on public.planos;
create policy planos_admin on public.planos for update using (public.is_admin()) with check (public.is_admin());
grant select on public.planos to anon, authenticated;
grant update on public.planos to authenticated;

-- Números de uso por cliente (para o painel)
create or replace function public.admin_uso() returns table (usuario_id uuid, pacientes_dono bigint, membros bigint, convidado_em bigint, ultima_atividade timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id,
    (select count(*) from public.pacientes p where p.dono_id = u.id),
    (select count(*) from public.membros_paciente m join public.pacientes p on p.id = m.paciente_id where p.dono_id = u.id),
    (select count(*) from public.membros_paciente m where m.usuario_id = u.id),
    greatest(u.last_sign_in_at, (select max(p.atualizado_em) from public.pacientes p where p.dono_id = u.id or p.atualizado_por = u.id))
  from auth.users u where public.is_admin()
$$;
revoke all on function public.admin_uso() from public, anon;
grant execute on function public.admin_uso() to authenticated;

-- Lista de contas para a rotina do servidor (só a chave de serviço chama)
create or replace function public.admin_clientes_servico() returns table (usuario_id uuid, email text, nome text, cadastrado_em timestamptz, admin boolean)
language sql stable security definer set search_path = public as $$
  select u.id, u.email::text, pf.nome, u.created_at, coalesce(pf.is_admin, false) from auth.users u left join public.perfis pf on pf.id = u.id
$$;
revoke all on function public.admin_clientes_servico() from public, anon, authenticated;
grant execute on function public.admin_clientes_servico() to service_role;

commit;
select 'ADMIN OK';
