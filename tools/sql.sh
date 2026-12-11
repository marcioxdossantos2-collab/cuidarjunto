#!/bin/sh
# Aplica um arquivo SQL no banco: sql.sh /srv/repo/tools/arquivo.sql
docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -v ON_ERROR_STOP=1 -h 127.0.0.1 -U supabase_admin -d postgres' < "$1" 2>&1
echo "FIM-SQL $?"
