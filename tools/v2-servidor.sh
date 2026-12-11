#!/bin/sh
# Publica o servidor do Meus Remédios v2, roda os testes de segurança e prepara as contas do teste com navegador.
sh /srv/repo/tools/deploy-pessoal.sh
sh /srv/repo/tools/teste-pessoal2.sh
sh /srv/repo/tools/teste-pessoal.sh | grep -vE '^OK '
sh /srv/repo/tools/sql.sh /srv/repo/tools/prep-e2e-pessoal.sql | tail -3
echo FIM-V2-SERVIDOR
