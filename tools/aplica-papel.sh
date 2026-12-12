#!/bin/sh
# Aplica o papel "paciente" no servidor e roda os testes de segurança (novos e os que já existiam).
sh /srv/repo/tools/sql.sh /srv/repo/tools/papel-paciente.sql 2>&1 | tail -4
echo "######## PAPEL"; sh /srv/repo/tools/teste-papel.sh 2>&1
echo "######## FAMILIA"; sh /srv/repo/tools/teste-familia.sh 2>&1 | cut -c1-220
echo "######## GRATIS"; sh /srv/repo/tools/teste-gratis.sh 2>&1 | grep -vE '^OK '
echo FIM-APLICA-PAPEL
