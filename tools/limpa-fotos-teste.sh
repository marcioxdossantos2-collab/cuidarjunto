#!/bin/sh
# Apaga do armazenamento as fotos dos pacientes das contas de teste (antes de apagar as contas).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker; G=http://supabase-envoy:8000; SK=$(grep '^SERVICE_ROLE_KEY=' .env | cut -d= -f2-)
for p in $(docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"select id from public.pacientes where dono_id in (select id from auth.users where email like 'teste-%@exemplo.com')\""); do
  N=$(curl -s -X POST $G/storage/v1/object/list/fotos -H "apikey: $SK" -H "Authorization: Bearer $SK" -H 'Content-Type: application/json' -d "{\"prefix\":\"$p\",\"limit\":1000}" | jq -c "[.[]?|\"$p/\"+.name]")
  [ "$N" != "[]" ] && curl -s -o /dev/null -X DELETE $G/storage/v1/object/fotos -H "apikey: $SK" -H "Authorization: Bearer $SK" -H 'Content-Type: application/json' -d "{\"prefixes\":$N}" && echo "fotos apagadas de $p: $(echo "$N" | jq length)"
done
echo "fotos no armazenamento: $(docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"select count(*) from storage.objects where bucket_id='fotos'\"")"
