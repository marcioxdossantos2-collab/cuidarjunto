#!/bin/sh
# Aplica a troca de papel e a exclusão de paciente no servidor e roda os testes de segurança.
sh /srv/repo/tools/sql.sh /srv/repo/tools/papel2.sql 2>&1 | tail -4
echo "######## PAPEL"; sh /srv/repo/tools/teste-papel.sh 2>&1 | grep -vE '^OK '
echo "######## PAPEL2"; sh /srv/repo/tools/teste-papel2.sh 2>&1
echo FIM-APLICA-PAPEL2
