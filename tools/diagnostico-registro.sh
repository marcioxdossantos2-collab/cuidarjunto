#!/bin/sh
# Só lê: por que alguém não consegue registrar (por exemplo, o paciente marcar que tomou o remédio).
# Não mostra nomes, e-mails nem dados de saúde: só papéis, posições, plano e se a regra deixa gravar.
# Pacientes e pessoas aparecem pelos 4 primeiros caracteres do id. Nada é gravado (a transação é desfeita no fim).
q(){ docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -At -F " | " -h 127.0.0.1 -U supabase_admin -d postgres' 2>&1; }
cat <<'SQL' | q
begin;
select '== regra no ar: md5 '||md5(pg_get_functiondef('public.pode_editar_paciente(uuid)'::regprocedure))
  ||' | aceita papel paciente: '||(position('''paciente''' in pg_get_functiondef('public.pode_editar_paciente(uuid)'::regprocedure))>0);
select '== planos (codigo | max_pacientes | max_pessoas)';
select codigo, coalesce(max_pacientes::text,'-'), coalesce(max_cuidadores::text,'-') from public.planos order by codigo;
select '== pacientes (pac | dono | plano efetivo do dono | posição entre os pacientes do dono | criado | atualizado)';
select left(p.id::text,4), left(p.dono_id::text,4), coalesce(public.plano_efetivo(p.dono_id),'BLOQUEADO'),
  row_number() over (partition by p.dono_id order by p.criado_em, p.id),
  to_char(p.criado_em at time zone 'America/Sao_Paulo','DD/MM HH24:MI'), to_char(p.atualizado_em at time zone 'America/Sao_Paulo','DD/MM HH24:MI')
from public.pacientes p order by p.dono_id, p.criado_em;
select '== assinaturas dos donos (dono | plano | status | vence)';
select left(a.usuario_id::text,4), a.plano, a.status, to_char(a.vence_em at time zone 'America/Sao_Paulo','DD/MM/YYYY')
from public.assinaturas a where a.usuario_id in (select dono_id from public.pacientes) order by 1;
select '== pessoas (pac | pessoa | papel | posição entre quem não é dono | entrou em | regra deixa gravar)';
create temp table _d(pac text, pessoa text, papel text, pos text, entrou text, grava boolean) on commit drop;
do $$ declare m record; ok boolean; begin
  for m in select * from public.membros_paciente order by paciente_id, criado_em loop
    perform set_config('request.jwt.claim.sub', m.usuario_id::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub',m.usuario_id::text,'role','authenticated')::text, true);
    ok := public.pode_editar_paciente(m.paciente_id);
    insert into _d values (left(m.paciente_id::text,4), left(m.usuario_id::text,4), m.papel,
      case when m.papel='dono' then '-' else (select t.n::text from (select m2.usuario_id, row_number() over (order by m2.criado_em, m2.usuario_id) n
        from public.membros_paciente m2 where m2.paciente_id=m.paciente_id and m2.papel<>'dono') t where t.usuario_id=m.usuario_id) end,
      to_char(m.criado_em at time zone 'America/Sao_Paulo','DD/MM HH24:MI'), ok);
  end loop; end $$;
select * from _d;
select '== links (pac | papel | usado | criado | vence)';
select left(c.paciente_id::text,4), c.papel, (c.usado_em is not null), to_char(c.criado_em at time zone 'America/Sao_Paulo','DD/MM HH24:MI'),
  to_char(c.expira_em at time zone 'America/Sao_Paulo','DD/MM HH24:MI') from public.convites c order by c.criado_em;
rollback;
SQL
echo FIM-DIAGNOSTICO
