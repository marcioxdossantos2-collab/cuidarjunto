#!/bin/sh
sh /srv/repo/tools/sql.sh /srv/repo/tools/limpa-e2e.sql | grep -E 'DELETE|restam|pacientes'
docker exec supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc "select (select count(*) from public.dados_pessoais)||chr(32)||(select count(*) from public.acesso_pessoal)"'
echo FIM-POS-PESSOAL
