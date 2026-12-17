-- Só leitura: como estão os pacientes, quem participa e os convites (primeiros nomes, sem e-mails)
\pset footer off
select 'PAC' t, left(pa.id::text, 6) pac, split_part(coalesce(pa.nome, '?'), ' ', 1) nome,
       split_part(coalesce(pf.nome, '(sem nome)'), ' ', 1) dono, to_char(pa.criado_em, 'MM-DD HH24:MI') criado,
       coalesce(jsonb_array_length(case when jsonb_typeof(pa.dados->'meds') = 'array' then pa.dados->'meds' end), 0) meds,
       (select count(*) from jsonb_array_elements(case when jsonb_typeof(pa.dados->'meds') = 'array' then pa.dados->'meds' else '[]'::jsonb end) m where m->>'src' = 'paciente') meds_pac
  from public.pacientes pa left join public.perfis pf on pf.id = pa.dono_id order by pa.criado_em;
select 'MEM' t, left(m.paciente_id::text, 6) pac, m.papel, split_part(coalesce(pf.nome, '(sem nome)'), ' ', 1) nome,
       to_char(m.criado_em, 'MM-DD HH24:MI') entrou,
       (select count(*) from public.pacientes x where x.dono_id = m.usuario_id) pacientes_proprios
  from public.membros_paciente m left join public.perfis pf on pf.id = m.usuario_id order by m.criado_em;
select 'CONV' t, left(c.paciente_id::text, 6) pac, c.papel, split_part(coalesce(c.nome, '-'), ' ', 1) nome,
       to_char(c.criado_em, 'MM-DD HH24:MI') criado, c.usado_por is not null usado, to_char(c.usado_em, 'MM-DD HH24:MI') usado_em,
       c.expira_em < now() expirou
  from public.convites c order by c.criado_em desc limit 15;
select 'CONTA' t, to_char(u.created_at, 'MM-DD HH24:MI') criada, split_part(coalesce(pf.nome, '(sem nome)'), ' ', 1) nome,
       (select count(*) from public.pacientes x where x.dono_id = u.id) pacientes_proprios,
       (select string_agg(m.papel, ',') from public.membros_paciente m where m.usuario_id = u.id) participa
  from auth.users u left join public.perfis pf on pf.id = u.id order by u.created_at desc limit 10;
