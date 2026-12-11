#!/bin/sh
cd /opt/supabase/repo/docker
echo "== funcoes"; ls -la volumes/functions
echo "== override"; cat docker-compose.override.yml
echo "== chaves .env"; cut -d= -f1 .env | grep -v '^#' | tr '\n' ' '; echo
for f in volumes/functions/*/index.ts; do echo "=== $f"; cat "$f"; done
echo FIM-FUNC
