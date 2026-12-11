#!/bin/sh
# Publica a função "admin" e ajusta o ambiente das funções (sem mostrar segredos).
set -e
D=/opt/supabase/repo/docker
cd $D
mkdir -p volumes/functions/admin
cp /srv/repo/supabase/functions/admin/index.ts volumes/functions/admin/index.ts
cp /srv/repo/app/email-cobranca.js volumes/functions/admin/timbrado.js
grep -q '^ROTINA_TOKEN=' .env || echo "ROTINA_TOKEN=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> .env
cat > docker-compose.override.yml <<'YML'
services:
  api-gw:
    labels:
      - traefik.enable=true
      - traefik.http.routers.supa.rule=Host(`api.cuidarjuntoapp.com.br`)
      - traefik.http.routers.supa.entrypoints=websecure
      - traefik.http.routers.supa.tls.certresolver=letsencrypt
      - traefik.http.services.supa.loadbalancer.server.port=8000
  functions:
    environment:
      ASAAS_API_KEY: ${ASAAS_API_KEY}
      ASAAS_WEBHOOK_TOKEN: ${ASAAS_WEBHOOK_TOKEN}
      ASAAS_BASE_URL: https://api.asaas.com/v3
      APP_ORIGINS: https://app.cuidarjuntoapp.com.br,https://cuidarjuntoapp.com.br
      SMTP_HOST: ${SMTP_HOST}
      SMTP_USER: ${SMTP_USER}
      SMTP_PASS: ${SMTP_PASS}
      IMAP_HOST: imap.hostinger.com
      ROTINA_TOKEN: ${ROTINA_TOKEN}
YML
docker compose version >/dev/null 2>&1 || apk add --no-cache docker-cli-compose >/dev/null
docker compose up -d functions 2>&1 | tail -3
sleep 8
apk add --no-cache curl >/dev/null 2>&1
TK=$(grep '^ROTINA_TOKEN=' .env | cut -d= -f2-); A=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
chama() { curl -s -m 120 -X POST http://supabase-envoy:8000/functions/v1/admin -H "apikey: $A" -H "Authorization: Bearer $A" -H "x-rotina-token: $TK" -H 'Content-Type: application/json' -d "$1"; echo; }
echo "== porta 993:"; timeout 8 nc -zv 172.65.188.64 993 2>&1 | tail -1; timeout 8 nc -zv 172.65.188.64 465 2>&1 | tail -1
echo "== diagnostico (1a vez baixa as bibliotecas)"; chama '{"acao":"diagnostico"}'
echo "== rotina simulada"; chama '{"acao":"rotina","simular":true}'
echo "== sem token (deve recusar)"; curl -s -X POST http://supabase-envoy:8000/functions/v1/admin -H "apikey: $A" -H 'Content-Type: application/json' -d '{"acao":"caixa"}'; echo
docker logs --since 3m supabase-edge-functions 2>&1 | grep -iE 'error|admin' | tail -8
echo FIM-DEPLOY
