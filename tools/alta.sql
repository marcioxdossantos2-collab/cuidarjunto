-- Cuidar Junto: alta e arquivo de pacientes.
-- A saída fica dentro dos dados do paciente (dados->'alta'); o histórico continua no banco.
-- Aqui só muda a contagem do painel do admin: pacientes ativos (sem saída) e arquivados, para a cobrança do plano Empresas.
begin;
drop function if exists public.admin_uso();
create function public.admin_uso() returns table (usuario_id uuid, pacientes_dono bigint, membros bigint, convidado_em bigint, ultima_atividade timestamptz, pacientes_ativos bigint, pacientes_arquivados bigint)
language sql stable security definer set search_path = public as $$
  select u.id,
    (select count(*) from public.pacientes p where p.dono_id = u.id),
    (select count(*) from public.membros_paciente m join public.pacientes p on p.id = m.paciente_id where p.dono_id = u.id),
    (select count(*) from public.membros_paciente m where m.usuario_id = u.id),
    greatest(u.last_sign_in_at, (select max(p.atualizado_em) from public.pacientes p where p.dono_id = u.id or p.atualizado_por = u.id)),
    (select count(*) from public.pacientes p where p.dono_id = u.id and jsonb_typeof(p.dados->'alta') is distinct from 'object'),
    (select count(*) from public.pacientes p where p.dono_id = u.id and jsonb_typeof(p.dados->'alta') = 'object')
  from auth.users u where public.is_admin()
$$;
revoke all on function public.admin_uso() from public, anon;
grant execute on function public.admin_uso() to authenticated;
commit;
