#!/bin/sh
# Só lê: como um convite de "paciente" virou outro papel. Mostra o código das funções e gatilhos, sem nomes, e-mails ou dados de saúde.
q(){ docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -At -F " | " -h 127.0.0.1 -U supabase_admin -d postgres' 2>&1; }
cat <<'SQL' | q
begin;
select '== aceitar_convite no ar';
select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='aceitar_convite';
select '== mudar_papel no ar';
select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='mudar_papel';
select '== gatilhos em membros_paciente e convites (tabela | gatilho | função)';
select c.relname, t.tgname, t.tgfoid::regproc from pg_trigger t join pg_class c on c.oid=t.tgrelid
 where not t.tgisinternal and c.relname in ('membros_paciente','convites') order by 1,2;
select '== código das funções desses gatilhos';
select '-- '||t.tgfoid::regproc||E'\n'||pg_get_functiondef(t.tgfoid) from pg_trigger t join pg_class c on c.oid=t.tgrelid
 where not t.tgisinternal and c.relname in ('membros_paciente','convites');
select '== colunas de membros_paciente (nome | padrão)';
select column_name, coalesce(column_default,'-') from information_schema.columns where table_schema='public' and table_name='membros_paciente' order by ordinal_position;
select '== quem usou cada link (pac | papel do link | usado por | papel dessa pessoa hoje | usado em)';
select left(c.paciente_id::text,4), c.papel, left(c.usado_por::text,4), coalesce(m.papel,'(não participa)'),
  to_char(c.usado_em at time zone 'America/Sao_Paulo','DD/MM HH24:MI:SS')
from public.convites c left join public.membros_paciente m on m.paciente_id=c.paciente_id and m.usuario_id=c.usado_por
where c.usado_por is not null order by c.usado_em;
select '== equipe da empresa (dono | pessoa | papel na equipe | entrou)';
select left(e.dono_id::text,4), left(e.usuario_id::text,4), e.papel, to_char(e.criado_em at time zone 'America/Sao_Paulo','DD/MM HH24:MI') from public.equipe e order by e.criado_em;
rollback;
SQL
echo FIM-DIAGNOSTICO
