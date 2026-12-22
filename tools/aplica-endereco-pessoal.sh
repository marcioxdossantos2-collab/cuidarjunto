#!/bin/sh
# Faz app.cuidarjuntoapp.com.br/pessoal/ abrir o Meus Remédios (hoje o servidor entrega o app principal).
# Acrescenta 2 linhas na configuração do nginx, com cópia antes, teste fora do ar e volta automática se algo falhar.
# Uso: sh tools/aplica-endereco-pessoal.sh   (com /var/run/docker.sock e /docker/cuidarjunto-web montados no mesmo caminho)
D=${D:-/docker/cuidarjunto-web}
Y=$D/docker-compose.yml
C=$Y.antes-pessoal-$(date +%Y%m%d%H%M)
[ -f "$Y" ] || { echo "PAREI: não achei $Y"; exit 1; }
grep -q 'location = /pessoal/' "$Y" && { echo "já aplicado"; exit 0; }
[ "$(grep -c 'try_files \$\$uri /index.html;' "$Y")" = 1 ] || { echo "PAREI: a configuração não é a esperada. Nada foi trocado."; exit 1; }
cp "$Y" "$C" || { echo "COPIA FALHOU: nada foi trocado"; exit 1; }
echo "copia ok $C"
awk '/try_files \$\$uri \/index.html;/ {
  p=$0; sub(/location.*/, "", p)
  print p "location = /pessoal { absolute_redirect off; return 301 /pessoal/$$is_args$$args; }"
  print p "location = /pessoal/ { try_files /pessoal/index.html =404; }"
} { print }' "$C" > "$C.novo"
[ -n "$SO_EDITA" ] && { cat "$C.novo"; rm -f "$C.novo"; exit 0; }
# testa a configuração nova num nginx separado, sem encostar no que está no ar
awk '/^    content: \|/ {f=1; next} /^[a-z]/ {f=0} f' "$C.novo" | sed 's/^      //; s/\$\$/$/g' > /tmp/pessoal.conf
t=$(docker create nginx:alpine nginx -t) && docker cp /tmp/pessoal.conf "$t:/etc/nginx/conf.d/default.conf" >/dev/null
if ! docker start -a "$t" 2>&1 | grep 'test is successful'; then docker rm "$t" >/dev/null; rm -f "$C.novo"; echo "PAREI: a configuração nova não passou no teste. Nada foi trocado."; exit 1; fi
docker rm "$t" >/dev/null
sobe() { (cd "$D" && docker compose up -d --no-deps --force-recreate web 2>&1 | tail -2); sleep 4; }
ver() { docker exec cuidarjunto-web-web-1 wget -q -O - --header "Host: $1" "http://127.0.0.1$2" 2>/dev/null | grep -o '<title>[^<]*' | head -1; }
certo() { ver app.cuidarjuntoapp.com.br /pessoal/ | grep -q 'Meus Rem' && ver app.cuidarjuntoapp.com.br / | grep -q '>Cuidar Junto$' && ver cuidarjuntoapp.com.br / | grep -q 'cuidando junto'; }
cat "$C.novo" > "$Y"; rm -f "$C.novo"; sobe
if certo; then echo "OK: /pessoal/ abre o Meus Remédios; app e site continuam abrindo"
else echo "FALHOU, voltando a configuração anterior"; cat "$C" > "$Y"; sobe; ver app.cuidarjuntoapp.com.br /; ver cuidarjuntoapp.com.br /; fi
docker ps --filter name=cuidarjunto-web --format '{{.Names}} {{.Status}}'
echo FIM-ENDERECO-PESSOAL
