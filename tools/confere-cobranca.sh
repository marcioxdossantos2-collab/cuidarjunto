#!/bin/sh
# Confere que a ação de cobrança da empresa recusa quem não está logado como administrador (não chama o Asaas).
apk add --no-cache curl >/dev/null 2>&1
A=$(grep '^ANON_KEY=' /opt/supabase/repo/docker/.env | cut -d= -f2-)
echo "== cobranca sem login (deve recusar):"
curl -s -X POST http://supabase-envoy:8000/functions/v1/admin -H "apikey: $A" -H 'Content-Type: application/json' -d '{"acao":"empresa_cobranca","simular":true}'; echo
