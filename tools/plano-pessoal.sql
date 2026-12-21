-- Plano Pessoal (app Meus Remédios em /pessoal/): R$ 9,90 por mês ou R$ 79,90 por ano, depois de 14 dias grátis.
-- Aplicado por tools/aplica-plano-pessoal.sh (cópia do banco antes). Conferido no servidor em 21/12/2026:
--   tem_acesso_pessoal era: is_admin() ou e-mail em acesso_pessoal; planos tem nome (obrigatório) e ativo;
--   assinaturas.plano é chave para planos; o gatilho novo_usuario cria a assinatura de teste para qualquer cadastro.
begin;

-- preço que o site e o painel leem
insert into public.planos (codigo, nome, preco_mensal, preco_anual, max_pacientes, max_cuidadores)
values ('pessoal', 'Pessoal', 9.90, 79.90, 1, 4)
on conflict (codigo) do update set nome = excluded.nome, preco_mensal = excluded.preco_mensal, preco_anual = excluded.preco_anual;

-- Quem usa o Meus Remédios para os próprios remédios: o administrador e quem ele liberou (como antes),
-- quem está no teste de 14 dias, ou quem tem um plano pago em dia (Pessoal, Família, Profissional ou Empresas).
-- Só acompanhar outra pessoa continua grátis (não passa por aqui).
create or replace function public.tem_acesso_pessoal() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or exists (select 1 from public.acesso_pessoal where email = lower(coalesce(auth.jwt() ->> 'email', '')))
    or (auth.uid() is not null and coalesce(public.plano_efetivo(auth.uid()), 'gratis') in ('pessoal', 'familia', 'profissional', 'empresas'))
$$;
grant execute on function public.tem_acesso_pessoal() to authenticated;

-- avisa se alguma regra da tabela de assinaturas não aceitar o plano novo
do $$ declare r record; begin
  for r in select conname, pg_get_constraintdef(oid) d from pg_constraint
           where conrelid = 'public.assinaturas'::regclass and contype = 'c' loop
    if r.d like '%profissional%' and r.d not like '%pessoal%' then
      raise notice 'ATENÇÃO: a regra % de assinaturas não aceita o plano pessoal: %', r.conname, r.d;
    end if;
  end loop;
end $$;

commit;
