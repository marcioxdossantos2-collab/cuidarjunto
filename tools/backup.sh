#!/bin/sh
# Backup diário do banco, guarda 14 dias em /opt/supabase/backups (no host).
while true; do
  f=/backups/banco-$(date +%F-%H%M).sql.gz
  if docker exec supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dumpall -h 127.0.0.1 -U supabase_admin' | gzip > "$f.tmp" && [ -s "$f.tmp" ]; then
    mv "$f.tmp" "$f"; T=$(du -h "$f" | cut -f1); echo "$(date) backup ok $f $T"
    docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -qc \"insert into public.eventos_sistema(tipo,detalhe) values ('backup','$(basename $f) $T')\"" >/dev/null 2>&1 || true
  else
    rm -f "$f.tmp"; echo "$(date) BACKUP FALHOU"
    docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -qc \"insert into public.eventos_sistema(tipo,detalhe) values ('backup_erro','falhou')\"" >/dev/null 2>&1 || true
  fi
  # fotos (ficam em arquivos, fora do banco): guarda as 3 cópias mais recentes
  if [ -d /fotos ]; then ff=/backups/fotos-$(date +%F).tar.gz; tar -czf "$ff.tmp" -C /fotos . 2>/dev/null && mv "$ff.tmp" "$ff" && echo "$(date) fotos ok $ff $(du -h "$ff" | cut -f1)"; ls -1t /backups/fotos-*.tar.gz 2>/dev/null | tail -n +4 | xargs -r rm -f; fi
  find /backups -name 'banco-*.sql.gz' -mtime +14 -delete
  sleep 86400
done
