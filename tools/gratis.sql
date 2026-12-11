-- Plano Grátis de verdade + fotos fora dos dados do paciente.
begin;

-- Plano que vale agora para a conta: o contratado (teste ou pago em dia), senão Grátis; nulo = bloqueada pelo administrador.
create or replace function public.plano_efetivo(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when a.usuario_id is null then 'gratis'
    when a.status = 'bloqueada' then null
    when a.status in ('teste','ativa') and a.vence_em > now() then a.plano
    when a.status in ('ativa','atrasada') and a.vence_em + interval '7 days' > now() then a.plano
    else 'gratis'
  end
  from (select u as uid) x left join public.assinaturas a on a.usuario_id = x.uid
$$;

-- Quem pode registrar em um paciente: dono ou cuidador, dentro dos limites do plano do dono.
-- Se a conta tem mais pacientes ou pessoas do que o plano permite (ex.: o teste acabou), valem os mais antigos; o resto fica só para leitura.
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
  if v_papel is distinct from 'cuidador' then return false; end if;
  if maxc is not null then
    select t.n into pos from (select m2.usuario_id, row_number() over (order by m2.criado_em, m2.usuario_id) n from public.membros_paciente m2 where m2.paciente_id = pid and m2.papel <> 'dono') t where t.usuario_id = auth.uid();
    if pos > maxc - 1 then return false; end if;
  end if;
  return true;
end $$;

drop policy if exists pac_criar on public.pacientes;
create policy pac_criar on public.pacientes for insert with check (dono_id = auth.uid() and public.plano_efetivo(auth.uid()) is not null);
drop policy if exists pac_editar on public.pacientes;
create policy pac_editar on public.pacientes for update using (public.pode_editar_paciente(id)) with check (public.pode_editar_paciente(id));

create or replace function public.checar_limite_pacientes() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int; n int; pl text;
begin
  pl := public.plano_efetivo(new.dono_id);
  if pl is null then raise exception 'conta_bloqueada'; end if;
  select max_pacientes into lim from public.planos where codigo = pl;
  select count(*) into n from public.pacientes where dono_id = new.dono_id;
  if lim is not null and n >= lim then
    raise exception 'limite_pacientes' using hint = 'Seu plano permite até ' || lim || ' paciente(s).';
  end if;
  return new;
end $$;

create or replace function public.aceitar_convite(p_codigo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.convites; dono uuid; lim int; n int; pl text;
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
  pl := public.plano_efetivo(dono);
  if pl is null then raise exception 'conta_bloqueada'; end if;
  select max_cuidadores into lim from public.planos where codigo = pl;
  select count(*) + 1 into n from public.membros_paciente where paciente_id = c.paciente_id;
  if lim is not null and n >= lim then raise exception 'limite_pessoas'; end if;
  insert into public.membros_paciente (paciente_id, usuario_id, papel) values (c.paciente_id, auth.uid(), c.papel);
  update public.convites set usado_por = auth.uid(), usado_em = now() where codigo = p_codigo;
  return c.paciente_id;
end $$;

-- Situação para o app: plano contratado, plano que vale agora e limites
drop function if exists public.minha_situacao();
create function public.minha_situacao() returns table (plano text, status text, vence_em timestamptz, convidado boolean, efetivo text, max_pacientes int, max_pessoas int)
language sql stable security definer set search_path = public as $$
  select a.plano, a.status::text, a.vence_em,
         public.plano_efetivo(auth.uid()) = 'gratis' and not exists (select 1 from public.pacientes where dono_id = auth.uid())
           and exists (select 1 from public.membros_paciente m where m.usuario_id = auth.uid()),
         public.plano_efetivo(auth.uid()), p.max_pacientes, p.max_cuidadores
  from public.assinaturas a left join public.planos p on p.codigo = public.plano_efetivo(auth.uid())
  where a.usuario_id = auth.uid()
$$;
revoke all on function public.minha_situacao() from public, anon;
grant execute on function public.minha_situacao() to authenticated;
revoke all on function public.plano_efetivo(uuid), public.pode_editar_paciente(uuid) from public, anon;
grant execute on function public.plano_efetivo(uuid), public.pode_editar_paciente(uuid) to authenticated, service_role;

-- Quais pacientes este usuário pode editar agora (o app usa para avisar o que ficou só para leitura)
create or replace function public.meus_pacientes_editaveis() returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from public.pacientes p where public.e_membro(p.id) and public.pode_editar_paciente(p.id)
$$;
revoke all on function public.meus_pacientes_editaveis() from public, anon;
grant execute on function public.meus_pacientes_editaveis() to authenticated;

update public.planos set max_pacientes = 1, max_cuidadores = 2 where codigo = 'gratis';

-- ---------- fotos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.paciente_da_foto(nome text) returns uuid
language plpgsql immutable as $$
begin
  return split_part(nome, '/', 1)::uuid;
exception when others then return null;
end $$;

drop policy if exists fotos_ler on storage.objects;
create policy fotos_ler on storage.objects for select to authenticated using (bucket_id = 'fotos' and public.e_membro(public.paciente_da_foto(name)));
drop policy if exists fotos_gravar on storage.objects;
create policy fotos_gravar on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and public.pode_editar_paciente(public.paciente_da_foto(name)));
drop policy if exists fotos_trocar on storage.objects;
create policy fotos_trocar on storage.objects for update to authenticated using (bucket_id = 'fotos' and public.pode_editar_paciente(public.paciente_da_foto(name))) with check (bucket_id = 'fotos' and public.pode_editar_paciente(public.paciente_da_foto(name)));

commit;
select 'GRATIS OK';
