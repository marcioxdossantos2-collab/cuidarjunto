#!/bin/sh
# Checagem de saúde do servidor (só leitura, sem segredos na saída).
apk add --no-cache curl openssl >/dev/null 2>&1
cd /opt/supabase/repo/docker 2>/dev/null || true; df -h /opt/supabase | tail -1
echo "== DISCO E MEMORIA (host)"
df -h / | tail -1
free -m 2>/dev/null | head -2
docker system df 2>/dev/null | head -5
echo "== CERTIFICADOS"
for d in cuidarjuntoapp.com.br app.cuidarjuntoapp.com.br api.cuidarjuntoapp.com.br; do
  e=$(echo | openssl s_client -servername $d -connect $d:443 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  c=$(curl -s -o /dev/null -w '%{http_code}' https://$d/)
  echo "$d  http=$c  vence=$e"
done
echo "== PAGINAS"
for u in https://cuidarjuntoapp.com.br/img/compartilhar.jpg https://app.cuidarjuntoapp.com.br/config.js https://app.cuidarjuntoapp.com.br/admin.html https://app.cuidarjuntoapp.com.br/pessoal/index.html https://api.cuidarjuntoapp.com.br/auth/v1/health; do
  echo "$(curl -s -o /dev/null -w '%{http_code}' $u)  $u"
done
echo "== CONTAINERS COM REINICIOS OU FORA DO AR"
docker ps -a --format '{{.Names}} {{.Status}}' | grep -v -E 'Up .*(healthy|hours|days|minutes)' || echo "todos de pe"
for c in $(docker ps --format '{{.Names}}'); do r=$(docker inspect -f '{{.RestartCount}}' $c); [ "$r" != "0" ] && echo "$c reinicios=$r"; done
echo "== PORTAS ABERTAS NO HOST (0.0.0.0)"
docker ps --format '{{.Names}} {{.Ports}}' | grep '0.0.0.0' || echo nenhuma
echo "== BANCO"
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
Q "select 'tamanho '||pg_size_pretty(pg_database_size('postgres'))"
Q "select 'usuarios '||count(*) from auth.users"
Q "select 'assinaturas '||status||' '||count(*) from public.assinaturas group by status"
Q "select 'pagamentos '||coalesce(status,'?')||' '||count(*) from public.pagamentos group by status"
Q "select 'ultimo evento admin '||max(criado_em) from public.eventos_admin"
Q "select 'acesso_pessoal '||count(*) from public.acesso_pessoal"
Q "select 'tabelas sem RLS: '||coalesce(string_agg(relname,', '),'nenhuma') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity"
echo "== ERROS RECENTES (24h)"
for c in supabase-auth supabase-edge-functions supabase-rest supabase-envoy; do
  n=$(docker logs --since 24h $c 2>&1 | grep -ciE '"level":"error"|\berror\b|panic' ); echo "$c: $n linhas com erro"
done
docker logs --since 24h supabase-edge-functions 2>&1 | grep -iE 'error|asaas' | tail -5
docker logs --since 24h supabase-auth 2>&1 | grep -iE 'smtp|mail' | grep -iE 'error|fail' | tail -3
echo "== CONFIG (sem valores secretos)"
for k in GOTRUE_SMTP_HOST SMTP_HOST ENABLE_EMAIL_AUTOCONFIRM SITE_URL; do grep "^$k=" .env 2>/dev/null; done
for k in ASAAS_API_KEY ASAAS_WEBHOOK_TOKEN SMTP_PASS DASHBOARD_PASSWORD; do v=$(grep "^$k=" .env | cut -d= -f2-); [ -n "$v" ] && echo "$k: preenchido" || echo "$k: VAZIO"; done
grep -q 'sandbox' .env && echo "ASAAS: SANDBOX" || echo "ASAAS: producao"
echo "== BACKUP"
ls -la /opt/supabase/backups 2>/dev/null | tail -3 || echo "nenhuma pasta de backup"
echo FIM-SAUDE
