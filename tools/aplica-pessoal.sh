#!/bin/sh
# Cria a tabela do Meus Remédios na nuvem e roda o teste de segurança.
sh /srv/repo/tools/sql.sh /srv/repo/tools/pessoal-nuvem.sql | tail -4
sh /srv/repo/tools/teste-pessoal.sh
