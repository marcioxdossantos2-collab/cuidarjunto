#!/bin/sh
# Teste de ponta a ponta da família conectada (roda na VPS; cria e apaga usuários de teste).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker
G=http://supabase-envoy:8000; A=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
cad() { curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"$2\"}}"; }
T0=$(date +%s)
R1=$(cad "teste-fam-a-$T0@exemplo.com" Ana); TA=$(echo "$R1" | jq -r .access_token); UA=$(echo "$R1" | jq -r .user.id)
R2=$(cad "teste-fam-b-$T0@exemplo.com" Pedro); TB=$(echo "$R2" | jq -r .access_token)
R3=$(cad "teste-fam-c-$T0@exemplo.com" Lu); TC=$(echo "$R3" | jq -r .access_token)
H() { echo "-H apikey:$A -H Authorization:Bearer\ $1"; }
api() { tok=$1; shift; curl -s -H "apikey: $A" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' "$@"; }
PID=$(cat /proc/sys/kernel/random/uuid)
echo "1 Ana cria paciente:"; api $TA -X POST $G/rest/v1/pacientes -H 'Prefer: return=minimal' -w '%{http_code}\n' -d "{\"id\":\"$PID\",\"dono_id\":\"$UA\",\"nome\":\"Helena\",\"dados\":{\"name\":\"Helena\",\"checks\":{}},\"versao\":1}"
echo "2 Pedro ainda nao ve:"; api $TB "$G/rest/v1/pacientes?select=nome"; echo
C=$(api $TA -X POST $G/rest/v1/rpc/criar_convite -d "{\"pid\":\"$PID\",\"p_papel\":\"cuidador\"}" | tr -d '"'); echo "3 convite: $C"
echo "4 ver convite (sem login):"; curl -s -X POST $G/rest/v1/rpc/ver_convite -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"p_codigo\":\"$C\"}"; echo
echo "5 Pedro aceita:"; api $TB -X POST $G/rest/v1/rpc/aceitar_convite -d "{\"p_codigo\":\"$C\"}"; echo
echo "6 convite de novo (deve recusar outra pessoa):"; api $TC -X POST $G/rest/v1/rpc/aceitar_convite -d "{\"p_codigo\":\"$C\"}" | jq -r .message; 
echo "7 Pedro ve:"; api $TB "$G/rest/v1/pacientes?select=nome,versao"; echo
echo "8 Pedro registra (versao 1->2):"; api $TB -X PATCH "$G/rest/v1/pacientes?id=eq.$PID&versao=eq.1" -H 'Prefer: return=representation' -d '{"dados":{"name":"Helena","checks":{"hoje":{"m:1:08:00":{"by":"Pedro"}}}},"versao":2}' | jq -c '[.[]|.versao]'
echo "9 Ana com versao antiga (deve voltar vazio = conflito):"; api $TA -X PATCH "$G/rest/v1/pacientes?id=eq.$PID&versao=eq.1" -H 'Prefer: return=representation' -d '{"versao":2}' | jq -c '[.[]|.versao]'
echo "10 Ana le o registro do Pedro:"; api $TA "$G/rest/v1/pacientes?select=dados->checks"; echo
C2=$(api $TA -X POST $G/rest/v1/rpc/criar_convite -d "{\"pid\":\"$PID\",\"p_papel\":\"leitura\"}" | tr -d '"')
echo "10b convite leitura: $C2"; api $TC -X POST $G/rest/v1/rpc/aceitar_convite -d "{\"p_codigo\":\"$C2\"}"; echo
echo "11 Lu (so acompanha) tenta editar (deve voltar vazio):"; api $TC -X PATCH "$G/rest/v1/pacientes?id=eq.$PID" -H 'Prefer: return=representation' -d '{"versao":9}' | jq -c '[.[]|.versao]'
echo "12 membros (Ana):"; api $TA -X POST $G/rest/v1/rpc/membros_de -d "{\"pid\":\"$PID\"}" | jq -c '[.[]|[.nome,.papel]]'
echo "13 situacao Lu:"; api $TC -X POST $G/rest/v1/rpc/minha_situacao -d '{}' | jq -c .
echo "14 Pedro tenta criar convite (deve recusar):"; api $TB -X POST $G/rest/v1/rpc/criar_convite -d "{\"pid\":\"$PID\",\"p_papel\":\"cuidador\"}" | jq -r .message
echo "15 Ana remove Pedro:"; api $TA -X DELETE "$G/rest/v1/membros_paciente?paciente_id=eq.$PID&usuario_id=eq.$(echo "$R2" | jq -r .user.id)" -w '%{http_code}\n'
echo "16 Pedro nao ve mais:"; api $TB "$G/rest/v1/pacientes?select=nome"; echo
echo "17 limite: Ana cria mais 3 pacientes (o 4o deve falhar):"
for i in 2 3 4; do api $TA -X POST $G/rest/v1/pacientes -H 'Prefer: return=minimal' -o /dev/null -w "%{http_code} " -d "{\"id\":\"$(cat /proc/sys/kernel/random/uuid)\",\"dono_id\":\"$UA\",\"nome\":\"P$i\",\"dados\":{}}"; done; echo
echo "18 realtime publica:"; docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"select string_agg(tablename,',') from pg_publication_tables where pubname='supabase_realtime'\""
echo "19 limpeza:"; docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"delete from public.pacientes where dono_id in (select id from auth.users where email like 'teste-fam-%'); delete from auth.users where email like 'teste-fam-%'; select 'limpo';\""
echo FIM-FAMILIA
