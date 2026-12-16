#!/bin/sh
# Localização do paciente no servidor: copia o banco inteiro, aplica tools/localizacao.sql
# e confere que pacientes, membros, perfis, assinaturas e planos continuam iguais.
# Uso: sh tools/aplica-localizacao.sh   (com /var/run/docker.sock e /opt/supabase montados)
R=$(cd "$(dirname "$0")/.." && pwd)
B=/opt/supabase/backups
q(){ docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -At -h 127.0.0.1 -U supabase_admin -d postgres'; }
conta(){ printf "%s\n" "select 'pacientes '||count(*) from public.pacientes;" "select 'membros '||count(*) from public.membros_paciente;" \
  "select 'perfis '||count(*) from public.perfis;" "select 'assinaturas '||count(*) from public.assinaturas;" \
  "select 'planos '||string_agg(codigo||':'||coalesce(max_pacientes::text,'-')||'/'||coalesce(max_cuidadores::text,'-'),' ' order by codigo) from public.planos;" | q; }
echo "######## ANTES"; conta
mkdir -p $B
F=$B/antes-localizacao-$(date +%Y%m%d%H%M).sql.gz
if docker exec supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dumpall -h 127.0.0.1 -U supabase_admin' | gzip > "$F.tmp" && zcat "$F.tmp" | tail -5 | grep -q "dump complete"; then
  mv "$F.tmp" "$F"; echo "copia ok $F $(wc -c < "$F") bytes"
else
  rm -f "$F.tmp"; echo "COPIA FALHOU: nada foi aplicado"; exit 1
fi
echo "######## APLICA"; sh "$R/tools/sql.sh" "$R/tools/localizacao.sql" | tail -8
echo "######## DEPOIS"; conta
printf "%s\n" "select 'funcoes '||count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('loc_enviar','loc_pausar','loc_apagar','loc_ver');" \
  "select 'tabela '||count(*) from pg_tables where schemaname='public' and tablename='localizacoes';" \
  "select 'linhas '||count(*) from public.localizacoes;" | q
echo "######## PERMISSIONS-POLICY"
for c in $(docker ps --format '{{.Names}}' | grep -i cuidarjunto); do
  echo "-- $c"; docker exec "$c" sh -c 'grep -ri -e permissions-policy -e feature-policy /etc/nginx 2>/dev/null' | head -5
done
echo FIM-APLICA-LOCALIZACAO
