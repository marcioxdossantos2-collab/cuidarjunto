-- Meus Remédios: dados salvos na conta de cada pessoa (um documento por usuário).
begin;
create table if not exists public.dados_pessoais (
  usuario_id uuid primary key references auth.users(id) on delete cascade,
  dados jsonb not null default '{}'::jsonb,
  versao int not null default 1,
  atualizado_em timestamptz not null default now(),
  constraint dados_pessoais_tamanho check (octet_length(dados::text) < 3000000)
);
alter table public.dados_pessoais enable row level security;
drop policy if exists dp_ler on public.dados_pessoais;
create policy dp_ler on public.dados_pessoais for select using (usuario_id = auth.uid());
drop policy if exists dp_criar on public.dados_pessoais;
create policy dp_criar on public.dados_pessoais for insert with check (usuario_id = auth.uid() and public.tem_acesso_pessoal());
drop policy if exists dp_editar on public.dados_pessoais;
create policy dp_editar on public.dados_pessoais for update using (usuario_id = auth.uid() and public.tem_acesso_pessoal()) with check (usuario_id = auth.uid() and public.tem_acesso_pessoal());
grant select, insert, update on public.dados_pessoais to authenticated;
revoke all on public.dados_pessoais from anon;

-- A hora da última gravação vem do servidor, não do relógio do celular
create or replace function public.dp_carimbo() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists dp_carimbo on public.dados_pessoais;
create trigger dp_carimbo before insert or update on public.dados_pessoais for each row execute function public.dp_carimbo();

-- Para o painel: quem já tem dados salvos e quando sincronizou por último
create or replace function public.admin_uso_pessoal() returns table (email text, atualizado_em timestamptz, remedios int, kb int)
language sql stable security definer set search_path = public as $$
  select u.email::text, d.atualizado_em, coalesce(jsonb_array_length(d.dados->'meds'), 0), (octet_length(d.dados::text) / 1024)::int
  from public.dados_pessoais d join auth.users u on u.id = d.usuario_id where public.is_admin()
$$;
revoke all on function public.admin_uso_pessoal() from public, anon;
grant execute on function public.admin_uso_pessoal() to authenticated;
commit;
select 'PESSOAL OK';
