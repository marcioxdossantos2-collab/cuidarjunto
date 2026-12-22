#!/bin/sh
# E-mails do plano Pessoal: troca só a função "admin" e o modelo de e-mails no servidor, com cópia antes.
# Não mexe no banco nem na cobrança. Se a função não responder, volta sozinha para a versão anterior.
# Uso: sh tools/aplica-emails-pessoal.sh   (com /var/run/docker.sock e /opt/supabase montados)
GW=${GW:-http://supabase-envoy:8000}   # o job precisa estar na rede supabase_default
R=$(cd "$(dirname "$0")/.." && pwd)
D=/opt/supabase/repo/docker
F=$D/volumes/functions/admin
B=/opt/supabase/backups
T=$(date +%Y%m%d%H%M)
# versão 8a84917 da função e cae1814 do modelo: as que estão no ar antes desta troca (conferido em 22/12)
VI=f3f3d163db572e501475188a140b8403f50bef2abe63f48d0170501e8528b081
VT=9461aabd1feb604fe9e13fafadc0dfc2fee59090a1e8ec6b46e6d6e7eff53b2b
soma() { sha256sum "$1" | cut -d' ' -f1; }
if [ "$(soma $F/index.ts)" != "$VI" ] || [ "$(soma $F/timbrado.js)" != "$VT" ]; then
  echo "PAREI: o que está no servidor não é a versão esperada. Nada foi trocado."; soma $F/index.ts; soma $F/timbrado.js; exit 1
fi
mkdir -p $B && cp $F/index.ts $B/admin-antes-emails-$T.ts && cp $F/timbrado.js $B/timbrado-antes-emails-$T.js || { echo "COPIA FALHOU: nada foi trocado"; exit 1; }
echo "copias ok $T"
apk add --no-cache curl >/dev/null 2>&1
chama() {
  TK=$(grep '^ROTINA_TOKEN=' $D/.env | cut -d= -f2-); A=$(grep '^ANON_KEY=' $D/.env | cut -d= -f2-)
  curl -s -m 120 -X POST $GW/functions/v1/admin -H "apikey: $A" -H "Authorization: Bearer $A" -H "x-rotina-token: $TK" -H 'Content-Type: application/json' -d '{"acao":"rotina","simular":true}'
}
reinicia() { docker restart supabase-edge-functions >/dev/null; sleep 12; }
cp "$R/supabase/functions/admin/index.ts" $F/index.ts && cp "$R/app/email-cobranca.js" $F/timbrado.js && reinicia
# a primeira chamada pode demorar, então tenta 3 vezes; mostra só a quantidade, sem nome nem e-mail de cliente
for i in 1 2 3; do S=$(chama); echo "$S" | grep -q '"total":' && break; sleep 10; done
if echo "$S" | grep -q '"total":'; then
  echo "funcao ok, $(echo "$S" | grep -o '"total":[0-9]*') na simulacao (nada enviado)"
else
  echo "FALHOU, voltando a versao anterior"
  cp $B/admin-antes-emails-$T.ts $F/index.ts; cp $B/timbrado-antes-emails-$T.js $F/timbrado.js; reinicia
  chama | grep -o '"total":[0-9]*' || echo "ATENCAO: conferir a funcao admin"
fi
docker ps --filter name=supabase-edge-functions --format '{{.Names}} {{.Status}}'
echo FIM-EMAILS-PESSOAL
