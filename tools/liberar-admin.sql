-- Libera a conta do administrador (dono do sistema) por 1 ano, plano Profissional.
begin;
update public.assinaturas a set status='ativa', plano='profissional', vence_em = now() + interval '365 days',
  observacao_admin = coalesce(observacao_admin||' | ','') || 'Conta do dono do sistema liberada em '||to_char(now(),'DD/MM/YYYY')
from public.perfis p where p.id = a.usuario_id and p.is_admin;
select 'admin: '||u.email||' -> '||a.plano||' '||a.status||' ate '||to_char(a.vence_em,'DD/MM/YYYY')
from public.assinaturas a join public.perfis p on p.id=a.usuario_id join auth.users u on u.id=a.usuario_id where p.is_admin;
commit;
