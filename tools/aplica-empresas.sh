#!/bin/sh
# Plano Empresas no servidor: copia o banco inteiro, mostra a regra de registro atual,
# aplica tools/empresas.sql e confere que os outros planos continuam iguais.
# Uso: sh tools/aplica-empresas.sh   (com /var/run/docker.sock e /opt/supabase montados)
R=$(cd "$(dirname "$0")/.." && pwd)
B=/opt/supabase/backups
q(){ docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -At -h 127.0.0.1 -U supabase_admin -d postgres'; }
conta(){ printf "%s\n" "select 'regra_md5 '||md5(pg_get_functiondef('public.pode_editar_paciente(uuid)'::regprocedure));" \
  "select 'pacientes '||count(*) from public.pacientes;" "select 'membros '||count(*) from public.membros_paciente;" \
  "select 'perfis '||count(*) from public.perfis;" "select 'assinaturas '||count(*) from public.assinaturas;" \
  "select 'planos '||string_agg(codigo||':'||coalesce(max_pacientes::text,'-')||'/'||coalesce(max_cuidadores::text,'-'),' ' order by codigo) from public.planos;" | q; }
echo "######## ANTES"; conta
mkdir -p $B
F=$B/antes-empresas-$(date +%Y%m%d%H%M).sql.gz
if docker exec supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dumpall -h 127.0.0.1 -U supabase_admin' | gzip > "$F.tmp" && zcat "$F.tmp" | tail -5 | grep -q "dump complete"; then
  mv "$F.tmp" "$F"; echo "copia ok $F $(wc -c < "$F") bytes"
else
  rm -f "$F.tmp"; echo "COPIA FALHOU: nada foi aplicado"; exit 1
fi
echo "select pg_get_functiondef('public.pode_editar_paciente(uuid)'::regprocedure);" | q > $B/pode_editar_paciente-antes-empresas.sql
echo "regra antiga guardada em $B/pode_editar_paciente-antes-empresas.sql"
echo "######## APLICA"; sh "$R/tools/sql.sh" "$R/tools/empresas.sql" | tail -6
echo "######## DEPOIS"; conta
printf "%s\n" "select 'funcoes '||count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('minhas_empresas','equipe_criar_convite','equipe_aceitar','equipe_lista','empresa_salvar');" \
  "select 'tabelas '||count(*) from pg_tables where schemaname='public' and tablename in ('empresas','equipe','equipe_convites','escalas');" | q
echo FIM-APLICA-EMPRESAS
