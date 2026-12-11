#!/bin/sh
# Roda os dois testes com navegador (Meus Remédios e Cuidar Junto) contra os endereços publicados.
mkdir -p /tmp/e && cp /srv/repo/tools/e2e-pessoal.mjs /srv/repo/tools/e2e.mjs /tmp/e/ && cd /tmp/e && npm i playwright@1.49.1 >/dev/null 2>&1
node e2e-pessoal.mjs
node e2e.mjs 2>&1 | grep -vE '^OK '
echo FIM-E2E
