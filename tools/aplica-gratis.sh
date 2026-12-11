#!/bin/sh
sh /srv/repo/tools/sql.sh /srv/repo/tools/gratis.sql | tail -4
sh /srv/repo/tools/deploy-admin.sh 2>&1 | grep -E 'diagnostico|senha|rotina|FIM|erro' | cut -c1-200
echo "== armazenamento de fotos"; ls -la /opt/supabase/repo/docker/volumes/storage 2>&1 | head -5
docker inspect supabase-storage --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -E '^(STORAGE_BACKEND|FILE_STORAGE_BACKEND_PATH|FILE_SIZE_LIMIT)='
docker inspect supabase-storage --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'
echo FIM-APLICA
