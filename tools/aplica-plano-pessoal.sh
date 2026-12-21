#!/bin/sh
# Plano Pessoal no servidor: copia o banco inteiro, aplica tools/plano-pessoal.sql, deixa a função "assinar"
# aceitar o plano 'pessoal' (com cópia da versão anterior), atualiza a função "admin" e confere tudo.
# Uso: sh tools/aplica-plano-pessoal.sh   (com /var/run/docker.sock e /opt/supabase montados)
R=$(cd "$(dirname "$0")/.." && pwd)
B=/opt/supabase/backups
FN=/opt/supabase/repo/docker/volumes/functions
T=$(date +%Y%m%d%H%M)
q(){ docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -At -h 127.0.0.1 -U supabase_admin -d postgres'; }
conta(){ printf "%s\n" "select 'pacientes '||count(*) from public.pacientes;" "select 'membros '||count(*) from public.membros_paciente;" \
  "select 'perfis '||count(*) from public.perfis;" "select 'assinaturas '||count(*) from public.assinaturas;" \
  "select 'acesso_pessoal '||count(*) from public.acesso_pessoal;" "select 'dados_pessoais '||count(*) from public.dados_pessoais;" \
  "select 'planos '||string_agg(codigo||':'||coalesce(preco_mensal::text,'-')||'/'||coalesce(preco_anual::text,'-'),' ' order by codigo) from public.planos;" | q; }
echo "######## ANTES"; conta
mkdir -p $B
F=$B/antes-plano-pessoal-$T.sql.gz
if docker exec supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dumpall -h 127.0.0.1 -U supabase_admin' | gzip > "$F.tmp" && zcat "$F.tmp" | tail -5 | grep -q "dump complete"; then
  mv "$F.tmp" "$F"; echo "copia ok $F $(wc -c < "$F") bytes"
else
  rm -f "$F.tmp"; echo "COPIA FALHOU: nada foi aplicado"; exit 1
fi
printf "%s\n" "select pg_get_functiondef('public.tem_acesso_pessoal()'::regprocedure);" | q > $B/tem_acesso_pessoal-antes-$T.sql
cp $FN/assinar/index.ts $B/assinar-antes-$T.ts && cp $FN/admin/index.ts $B/admin-antes-$T.ts && echo "copias das funcoes ok"
echo "######## APLICA SQL"; sh "$R/tools/sql.sh" "$R/tools/plano-pessoal.sql" | tail -8
echo "######## DEPOIS"; conta
printf "%s\n" "select 'acesso usa plano: '||(pg_get_functiondef('public.tem_acesso_pessoal()'::regprocedure) like '%plano_efetivo%');" | q
echo "######## ASSINAR"
if grep -q "\['familia', 'profissional'\]" $FN/assinar/index.ts; then
  sed -i "s/\['familia', 'profissional'\]/['pessoal', 'familia', 'profissional']/" $FN/assinar/index.ts
fi
grep -n "includes(plano)" $FN/assinar/index.ts | cut -c1-160
echo "######## ADMIN"
# só troca se a única diferença for a linha do nome do plano no e-mail de atraso
N=$(diff "$FN/admin/index.ts" "$R/supabase/functions/admin/index.ts" | grep -c '^[<>]')
if [ "$N" = 2 ]; then cp "$R/supabase/functions/admin/index.ts" $FN/admin/index.ts && echo "admin atualizado: $(grep -c "'Pessoal'" $FN/admin/index.ts)"; else echo "ADMIN NAO TROCADO: diferenca de $N linhas"; fi
docker restart supabase-edge-functions >/dev/null && echo "funcoes reiniciadas"
sleep 12
docker ps --filter name=supabase-edge-functions --format '{{.Names}} {{.Status}}'
docker logs --since 1m supabase-edge-functions 2>&1 | grep -iE 'error|exception' | tail -5
echo FIM-APLICA-PLANO-PESSOAL
