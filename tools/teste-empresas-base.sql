-- Banco de teste local: imita o que a migração precisa do Supabase do ar (sem dados reais).
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
grant usage on schema public to anon, authenticated;
create table public.perfis (id uuid primary key, nome text);
create table public.planos (codigo text primary key, max_pacientes int, max_cuidadores int);
insert into public.planos values ('gratis',1,2),('familia',3,10),('profissional',10,20),('empresas',null,20);
create table public.assinaturas (usuario_id uuid primary key, plano text, status text, vence_em timestamptz);
create table public.pacientes (id uuid primary key default gen_random_uuid(), dono_id uuid not null references auth.users(id), nome text, dados jsonb default '{}', versao int default 1, criado_em timestamptz default now());
create table public.membros_paciente (paciente_id uuid references public.pacientes(id) on delete cascade, usuario_id uuid references auth.users(id), papel text, criado_em timestamptz default now());
create unique index membros_paciente_uq on public.membros_paciente (paciente_id, usuario_id);
create publication supabase_realtime;
create function public.plano_efetivo(u uuid) returns text language sql stable security definer set search_path = public as $$
  select case when a.usuario_id is null then 'gratis' when a.status = 'bloqueada' then null
    when a.status in ('teste','ativa') and a.vence_em > now() then a.plano
    when a.status in ('ativa','atrasada') and a.vence_em + interval '7 days' > now() then a.plano else 'gratis' end
  from (select u as uid) x left join public.assinaturas a on a.usuario_id = x.uid $$;
create function public.papel_em(pid uuid) returns text language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.pacientes where id = pid and dono_id = auth.uid()) then 'dono'
    else (select papel from public.membros_paciente where paciente_id = pid and usuario_id = auth.uid() limit 1) end $$;
create function public.e_membro(pid uuid) returns boolean language sql stable security definer set search_path = public as $$ select public.papel_em(pid) is not null $$;
create function public.pode_editar_paciente(pid uuid) returns boolean language sql as $$ select false $$;
alter table public.pacientes enable row level security;
create policy pac_ver on public.pacientes for select using (public.e_membro(id));
create policy pac_criar on public.pacientes for insert with check (dono_id = auth.uid());
create policy pac_editar on public.pacientes for update using (public.pode_editar_paciente(id)) with check (public.pode_editar_paciente(id));
alter table public.membros_paciente enable row level security;
create policy mem_ver on public.membros_paciente for select using (usuario_id = auth.uid() or public.papel_em(paciente_id) = 'dono');
grant select, insert, update on public.pacientes to authenticated; grant select, delete on public.membros_paciente to authenticated;
-- pessoas de teste
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','gestor@teste.local'),('00000000-0000-0000-0000-00000000000b','sup@teste.local'),
 ('00000000-0000-0000-0000-00000000000c','cuid@teste.local'),('00000000-0000-0000-0000-00000000000d','familia@teste.local'),('00000000-0000-0000-0000-00000000000e','estranho@teste.local');
insert into public.perfis values ('00000000-0000-0000-0000-00000000000a','Gestora Ana'),('00000000-0000-0000-0000-00000000000b','Sup Bruno'),('00000000-0000-0000-0000-00000000000c','Cuidadora Carla'),('00000000-0000-0000-0000-00000000000d','Família Dora');
insert into public.assinaturas values ('00000000-0000-0000-0000-00000000000a','empresas','ativa',now()+interval '30 days'),('00000000-0000-0000-0000-00000000000d','familia','teste',now()+interval '10 days');
insert into public.pacientes (id,dono_id,nome) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Paciente Um'),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Paciente Dois'),('10000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-00000000000d','Paciente da Família');
