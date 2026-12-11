#!/bin/sh
# Agendador: chama a rotina de e-mails automáticos de hora em hora (a função só envia das 9h às 19h).
apk add --no-cache curl >/dev/null 2>&1
while true; do
  TK=$(grep '^ROTINA_TOKEN=' /cfg/.env | cut -d= -f2-); A=$(grep '^ANON_KEY=' /cfg/.env | cut -d= -f2-)
  echo "$(date) $(curl -s -m 170 -X POST http://supabase-envoy:8000/functions/v1/admin -H "apikey: $A" -H "Authorization: Bearer $A" -H "x-rotina-token: $TK" -H 'Content-Type: application/json' -d '{"acao":"rotina"}' | cut -c1-300)"
  sleep 3600
done
