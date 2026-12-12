-- Cuidar Junto: convite com o papel "paciente" (a própria pessoa marca o que tomou), nome de quem recebe o link e lista de convites em aberto.
begin;
alter table public.membros_paciente drop constraint if exists membros_papel_ok;
alter table public.membros_paciente add constraint membros_papel_ok check (papel in ('dono','cuidador','leitura','paciente'));
alter table public.convites drop constraint if exists convites_papel_check;
alter table public.convites add constraint convites_papel_check check (papel in ('cuidador','leitura','paciente'));
alter table public.convites add column if not exists nome text;
alter table public.convites drop constraint if exists convites_nome_tam;
alter table public.convites add constraint convites_nome_tam check (nome is null or char_length(nome) <= 60);

drop function if exists public.criar_convite(uuid, text);
create or replace function public.criar_convite(pid uuid, p_papel text default 'cuidador', p_nome text default null) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if public.papel_em(pid) is distinct from 'dono' then raise exception 'so_o_dono_convida'; end if;
  if p_papel not in ('cuidador','leitura','paciente') then raise exception 'papel_invalido'; end if;
  delete from public.convites where paciente_id = pid and usado_por is null and expira_em < now();
  if (select count(*) from public.convites where paciente_id = pid and usado_por is null) >= 20 then raise exception 'muitos_convites'; end if;
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 14);
  insert into public.convites (codigo, paciente_id, papel, criado_por, nome) values (c, pid, p_papel, auth.uid(), nullif(left(trim(coalesce(p_nome, '')), 60), ''));
  return c;
end $$;

create or replace function public.convites_pendentes(pid uuid) returns table (codigo text, papel text, nome text, expira_em timestamptz)
language sql stable security definer set search_path = public as $$
  select c.codigo, c.papel, c.nome, c.expira_em from public.convites c
   where c.paciente_id = pid and c.usado_por is null and c.expira_em > now() and public.papel_em(pid) = 'dono'
   order by c.criado_em desc
$$;

create or replace function public.cancelar_convite(p_codigo text) returns void
language sql security definer set search_path = public as $$
  delete from public.convites c where c.codigo = p_codigo and c.usado_por is null and public.papel_em(c.paciente_id) = 'dono'
$$;

-- Quem pode registrar: dono, cuidador ou o próprio paciente, dentro dos limites do plano do dono.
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
  if maxc is not null then
    select t.n into pos from (select m2.usuario_id, row_number() over (order by m2.criado_em, m2.usuario_id) n from public.membros_paciente m2 where m2.paciente_id = pid and m2.papel <> 'dono') t where t.usuario_id = auth.uid();
    if pos > maxc - 1 then return false; end if;
  end if;
  return true;
end $$;

revoke all on function public.criar_convite(uuid, text, text), public.convites_pendentes(uuid), public.cancelar_convite(text) from public, anon;
grant execute on function public.criar_convite(uuid, text, text), public.convites_pendentes(uuid), public.cancelar_convite(text) to authenticated;
revoke all on function public.pode_editar_paciente(uuid) from public, anon;
grant execute on function public.pode_editar_paciente(uuid) to authenticated, service_role;
commit;
notify pgrst, 'reload schema';
select 'PAPEL-PACIENTE OK';
