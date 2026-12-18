#!/bin/sh
# Atualiza só o programa do serviço de lembretes (cuidarjunto-lembretes) no servidor.
# Não mexe no banco, nas chaves VAPID nem na senha (continuam em /opt/cuidarjunto/push.env).
#  1. guarda uma cópia do envia.mjs que está rodando;
#  2. copia o envia.mjs novo do repositório e reinicia o serviço;
#  3. confere que o serviço ficou ligado e sem erro; se não, volta a cópia e reinicia de novo.
# Uso: sh tools/atualiza-lembretes.sh   (com /var/run/docker.sock e /opt/cuidarjunto montados)
set -u
R=$(cd "$(dirname "$0")/.." && pwd)
O=/opt/cuidarjunto
IMG=node:22-alpine
SVC=cuidarjunto-lembretes
docker ps --filter name=$SVC --format '{{.Names}} {{.Status}}' | grep -q "^$SVC Up" || { echo "SERVICO NAO ESTA LIGADO: nada foi mudado"; exit 1; }
node_ok=$(tar -C "$R/tools/lembretes" -cf - envia.mjs | docker run --rm -i $IMG sh -c 'mkdir -p /n && tar -C /n -xf - && node --check /n/envia.mjs' 2>&1) || { echo "ENVIA.MJS COM ERRO: nada foi mudado"; echo "$node_ok"; exit 1; }
F=envia-antes-$(date +%Y%m%d%H%M).mjs
docker run --rm -v $O/lembretes:/app $IMG sh -c "cp /app/envia.mjs /app/$F" && echo "copia do atual: $O/lembretes/$F"
tar -C "$R/tools/lembretes" -cf - envia.mjs | docker run --rm -i -v $O/lembretes:/app $IMG sh -c 'tar -C /app -xf -' && echo "envia.mjs novo copiado"
docker restart $SVC > /dev/null && echo "servico reiniciado"
sleep 20
docker ps --filter name=$SVC --format '{{.Names}} {{.Status}}'
L=$(docker logs --since 30s $SVC 2>&1); echo "$L" | tail -8
if docker ps --filter name=$SVC --format '{{.Status}}' | grep -q '^Up' && echo "$L" | grep -q 'ligado' && ! echo "$L" | grep -qi 'erro\|error'; then
  echo "LEMBRETES ATUALIZADOS"
else
  echo "PROBLEMA: voltando o envia.mjs anterior"
  docker run --rm -v $O/lembretes:/app $IMG sh -c "cp /app/$F /app/envia.mjs" && docker restart $SVC > /dev/null
  sleep 10; docker ps --filter name=$SVC --format '{{.Names}} {{.Status}}'; echo "VOLTOU A VERSAO ANTERIOR"
fi
echo FIM-ATUALIZA-LEMBRETES
