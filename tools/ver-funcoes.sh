#!/bin/sh
cd /opt/supabase/repo/docker
echo "== funcoes"; ls volumes/functions; for d in volumes/functions/*/; do echo "$d $(wc -l < $d/index.ts 2>/dev/null)"; done
echo "== override"; cat docker-compose.override.yml
echo "== chaves .env"; cut -d= -f1 .env | grep -v '^#' | tr '\n' ' '; echo
echo "== smtp"; grep -E '^(SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_ADMIN_EMAIL|SMTP_SENDER_NAME)=' .env
F=${1:-}
[ -n "$F" ] && { echo "=== $F"; tr '\n' '\r' < volumes/functions/$F/index.ts | sed 's/\r/ ⏎ /g' | fold -w 3000; echo; }
echo FIM-FUNC
