#!/bin/sh
# Backup diário do banco, guarda 14 dias em /opt/supabase/backups (no host).
while true; do
  f=/backups/banco-$(date +%F-%H%M).sql.gz
  if docker exec supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dumpall -h 127.0.0.1 -U supabase_admin' | gzip > "$f.tmp" && [ -s "$f.tmp" ]; then
    mv "$f.tmp" "$f"; echo "$(date) backup ok $f $(du -h "$f" | cut -f1)"
  else
    rm -f "$f.tmp"; echo "$(date) BACKUP FALHOU"
  fi
  find /backups -name 'banco-*.sql.gz' -mtime +14 -delete
  sleep 86400
done
