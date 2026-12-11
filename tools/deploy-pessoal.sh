#!/bin/sh
# Aplica o banco do Meus Remédios v2 e publica a função "pessoal" (e-mail de receita e relatório).
set -e
sh /srv/repo/tools/sql.sh /srv/repo/tools/pessoal-v2.sql | tail -4
D=/opt/supabase/repo/docker
mkdir -p $D/volumes/functions/pessoal
cp /srv/repo/supabase/functions/pessoal/index.ts $D/volumes/functions/pessoal/index.ts
docker restart supabase-edge-functions >/dev/null
sleep 8
apk add --no-cache curl >/dev/null 2>&1
A=$(grep '^ANON_KEY=' $D/.env | cut -d= -f2-)
echo "== sem login (deve dar 401): $(curl -s -m 60 -o /dev/null -w '%{http_code}' -X POST http://supabase-envoy:8000/functions/v1/pessoal -H "apikey: $A" -H "Authorization: Bearer $A" -H 'Content-Type: application/json' -d '{"acao":"receita"}')"
docker logs --since 1m supabase-edge-functions 2>&1 | grep -iE 'error' | tail -5
echo FIM-DEPLOY-PESSOAL
