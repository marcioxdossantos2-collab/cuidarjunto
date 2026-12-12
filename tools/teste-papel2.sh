#!/bin/sh
# Cuidar Junto: troca de papel e exclusão de paciente (roda na VPS; cria e apaga contas de teste).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker
G=http://supabase-envoy:8000; A=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
api() { tok=$1; shift; curl -s -m 60 -H "apikey: $A" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' "$@"; }
rpc() { tok=$1; f=$2; d=$3; [ -z "$d" ] && d='{}'; api $tok -X POST $G/rest/v1/rpc/$f -d "$d"; }
ok() { [ "$2" = "$3" ] && echo "OK   $1" || echo "FALHA $1 (esperado: $3, veio: $(echo "$2" | cut -c1-160))"; }
tem() { echo "$2" | grep -q "$3" && echo "OK   $1" || echo "FALHA $1 (esperado conter: $3, veio: $(echo "$2" | cut -c1-160))"; }
T0=$(date +%s)
cad() { curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"teste-pp2-$1-$T0@exemplo.com\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"$2\"}}"; }
R=$(cad a "Dono Teste"); TA=$(echo "$R" | jq -r .access_token); UA=$(echo "$R" | jq -r .user.id)
R=$(cad b "Pedro Teste"); TB=$(echo "$R" | jq -r .access_token); UB=$(echo "$R" | jq -r .user.id)
R=$(cad c "Lu Teste"); TC=$(echo "$R" | jq -r .access_token); UC=$(echo "$R" | jq -r .user.id)
PID=$(cat /proc/sys/kernel/random/uuid)
api $TA -X POST $G/rest/v1/pacientes -o /dev/null -d "{\"id\":\"$PID\",\"dono_id\":\"$UA\",\"nome\":\"Maria\",\"dados\":{\"name\":\"Maria\",\"checks\":{}},\"versao\":1}"
C1=$(rpc $TA criar_convite "{\"pid\":\"$PID\",\"p_papel\":\"leitura\"}" | tr -d '"'); rpc $TB aceitar_convite "{\"p_codigo\":\"$C1\"}" >/dev/null
C2=$(rpc $TA criar_convite "{\"pid\":\"$PID\",\"p_papel\":\"cuidador\"}" | tr -d '"'); rpc $TC aceitar_convite "{\"p_codigo\":\"$C2\"}" >/dev/null
ok "familiar não grava" "$(api $TB -X PATCH "$G/rest/v1/pacientes?id=eq.$PID" -H 'Prefer: return=representation' -d '{"versao":2}' | jq -c length)" 0
rpc $TA mudar_papel "{\"pid\":\"$PID\",\"p_usuario\":\"$UB\",\"p_papel\":\"cuidador\"}" >/dev/null
ok "responsável muda o papel: familiar vira cuidador" "$(api $TA "$G/rest/v1/membros_paciente?select=papel&usuario_id=eq.$UB" | jq -c '[.[]|.papel]')" '["cuidador"]'
ok "com o papel novo, passa a gravar" "$(api $TB -X PATCH "$G/rest/v1/pacientes?id=eq.$PID" -H 'Prefer: return=representation' -d '{"versao":2}' | jq -c '[.[]|.versao]')" '[2]'
tem "cuidador não muda o papel de ninguém" "$(rpc $TC mudar_papel "{\"pid\":\"$PID\",\"p_usuario\":\"$UB\",\"p_papel\":\"leitura\"}")" so_o_dono_muda
tem "papel desconhecido é recusado" "$(rpc $TA mudar_papel "{\"pid\":\"$PID\",\"p_usuario\":\"$UB\",\"p_papel\":\"dono\"}")" papel_invalido
tem "sem login não muda papel" "$(curl -s -X POST $G/rest/v1/rpc/mudar_papel -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"pid\":\"$PID\",\"p_usuario\":\"$UB\",\"p_papel\":\"leitura\"}")" code
tem "cuidador não exclui o paciente" "$(rpc $TC excluir_paciente "{\"pid\":\"$PID\"}")" so_o_dono_exclui
ok "paciente continua lá" "$(Q "select count(*) from public.pacientes where id='$PID'")" 1
rpc $TA excluir_paciente "{\"pid\":\"$PID\"}" >/dev/null
ok "responsável exclui: paciente, pessoas e convites somem" "$(Q "select (select count(*) from public.pacientes where id='$PID')||' '||(select count(*) from public.membros_paciente where paciente_id='$PID')||' '||(select count(*) from public.convites where paciente_id='$PID')")" "0 0 0"
ok "ex-participante não vê mais nada" "$(api $TB "$G/rest/v1/pacientes?select=id" | jq -c length)" 0
Q "delete from public.pacientes where dono_id in (select id from auth.users where email like 'teste-pp2-%'); delete from auth.users where email like 'teste-pp2-%'; select 'sobras: '||(select count(*) from auth.users where email like 'teste-pp2-%')"
echo FIM-PAPEL2
