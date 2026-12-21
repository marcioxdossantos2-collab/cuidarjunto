-- Plano Pessoal (app Meus Remédios em /pessoal/): R$ 9,90 por mês ou R$ 79,90 por ano, depois de 14 dias grátis.
-- AINDA NÃO APLICADO. Antes de aplicar, com o sim do Márcio:
--   1) cópia do banco (tools/backup.sh);
--   2) conferir no servidor a definição atual de tem_acesso_pessoal e as colunas de planos (tools/colunas.sh),
--      e se a função "assinar" aceita plano = 'pessoal' (ela só existe no servidor, não neste repositório);
--   3) conferir se o cadastro feito pelo Meus Remédios também ganha o teste de 14 dias (assinaturas com status 'teste').
begin;

-- preço que o site e o painel leem
insert into public.planos (codigo, preco_mensal, preco_anual, max_pacientes, max_cuidadores)
values ('pessoal', 9.90, 79.90, 1, 4)
on conflict (codigo) do update set preco_mensal = excluded.preco_mensal, preco_anual = excluded.preco_anual;

-- Quem usa o Meus Remédios para os próprios remédios: quem o administrador liberou (como hoje),
-- quem está no teste de 14 dias, ou quem tem um plano pago em dia (Pessoal, Família, Profissional ou Empresas).
-- Só acompanhar outra pessoa continua grátis (não passa por aqui).
create or replace function public.tem_acesso_pessoal() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from public.acesso_pessoal ap where lower(ap.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
    or coalesce(public.plano_efetivo(auth.uid()), 'gratis') in ('pessoal', 'familia', 'profissional', 'empresas'))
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
