#!/bin/sh
# Cuidar Junto: papel "paciente", nome no convite e convites em aberto (roda na VPS; cria e apaga contas de teste).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker
G=http://supabase-envoy:8000; A=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
api() { tok=$1; shift; curl -s -m 60 -H "apikey: $A" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' "$@"; }
rpc() { tok=$1; f=$2; d=$3; [ -z "$d" ] && d='{}'; api $tok -X POST $G/rest/v1/rpc/$f -d "$d"; }
ok() { [ "$2" = "$3" ] && echo "OK   $1" || echo "FALHA $1 (esperado: $3, veio: $(echo "$2" | cut -c1-160))"; }
tem() { echo "$2" | grep -q "$3" && echo "OK   $1" || echo "FALHA $1 (esperado conter: $3, veio: $(echo "$2" | cut -c1-160))"; }
T0=$(date +%s)
cad() { curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"teste-pap-$1-$T0@exemplo.com\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"$2\"}}"; }
R=$(cad a "Marcio Teste"); TA=$(echo "$R" | jq -r .access_token); UA=$(echo "$R" | jq -r .user.id)
R=$(cad b "Maria Teste"); TB=$(echo "$R" | jq -r .access_token); UB=$(echo "$R" | jq -r .user.id)
R=$(cad c "Pedro Teste"); TC=$(echo "$R" | jq -r .access_token); UC=$(echo "$R" | jq -r .user.id)
PID=$(cat /proc/sys/kernel/random/uuid)
ok "responsável cadastra o paciente" "$(api $TA -X POST $G/rest/v1/pacientes -o /dev/null -w '%{http_code}' -d "{\"id\":\"$PID\",\"dono_id\":\"$UA\",\"nome\":\"Maria\",\"dados\":{\"name\":\"Maria\",\"checks\":{}},\"versao\":1}")" 201
CP=$(rpc $TA criar_convite "{\"pid\":\"$PID\",\"p_papel\":\"paciente\",\"p_nome\":\"Dona Maria\"}" | tr -d '"')
ok "cria link com o papel paciente" "${#CP}" 14
CL=$(rpc $TA criar_convite "{\"pid\":\"$PID\",\"p_papel\":\"leitura\",\"p_nome\":\"Pedro (filho)\"}" | tr -d '"')
CV=$(rpc $TA criar_convite "{\"pid\":\"$PID\",\"p_papel\":\"cuidador\"}" | tr -d '"')
ok "chamada antiga, sem nome, continua funcionando" "${#CV}" 14
tem "papel desconhecido é recusado" "$(rpc $TA criar_convite "{\"pid\":\"$PID\",\"p_papel\":\"dono\"}")" papel_invalido
ok "responsável vê os links em aberto, com nome e papel" "$(rpc $TA convites_pendentes "{\"pid\":\"$PID\"}" | jq -c '[.[]|[.papel,.nome]]|sort')" '[["cuidador",null],["leitura","Pedro (filho)"],["paciente","Dona Maria"]]'
ok "quem não é responsável não vê os links" "$(rpc $TC convites_pendentes "{\"pid\":\"$PID\"}" | jq -c length)" 0
ok "link mostra o papel para quem vai entrar" "$(curl -s -X POST $G/rest/v1/rpc/ver_convite -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"p_codigo\":\"$CP\"}" | jq -c '.[0]|[.papel,.valido]')" '["paciente",true]'
ok "paciente aceita o link" "$(rpc $TB aceitar_convite "{\"p_codigo\":\"$CP\"}" | tr -d '"')" "$PID"
ok "paciente entra com o papel paciente" "$(api $TB "$G/rest/v1/membros_paciente?select=papel&usuario_id=eq.$UB" | jq -c '[.[]|.papel]')" '["paciente"]'
ok "paciente consegue marcar (gravar no registro)" "$(api $TB -X PATCH "$G/rest/v1/pacientes?id=eq.$PID&versao=eq.1" -H 'Prefer: return=representation' -d '{"dados":{"name":"Maria","checks":{"hoje":{"m:1:08:00":{"by":"Maria","status":"feito"}}}},"versao":2}' | jq -c '[.[]|.versao]')" '[2]'
ok "paciente está na lista de quem pode registrar" "$(rpc $TB meus_pacientes_editaveis | jq -c length)" 1
rpc $TC aceitar_convite "{\"p_codigo\":\"$CL\"}" >/dev/null
ok "familiar (só acompanha) lê" "$(api $TC "$G/rest/v1/pacientes?select=versao" | jq -c '[.[]|.versao]')" '[2]'
ok "familiar não grava" "$(api $TC -X PATCH "$G/rest/v1/pacientes?id=eq.$PID" -H 'Prefer: return=representation' -d '{"versao":9}' | jq -c length)" 0
tem "paciente não cria convite" "$(rpc $TB criar_convite "{\"pid\":\"$PID\",\"p_papel\":\"cuidador\"}")" so_o_dono_convida
ok "paciente não remove outras pessoas" "$(api $TB -X DELETE "$G/rest/v1/membros_paciente?paciente_id=eq.$PID&usuario_id=eq.$UC" -H 'Prefer: return=representation' | jq -c 'if type=="array" then length else 0 end')" 0
ok "paciente não apaga o cadastro" "$(api $TB -X DELETE "$G/rest/v1/pacientes?id=eq.$PID" -H 'Prefer: return=representation' | jq -c 'if type=="array" then length else 0 end')" 0
ok "responsável vê as três pessoas e os papéis" "$(rpc $TA membros_de "{\"pid\":\"$PID\"}" | jq -c '[.[]|.papel]|sort')" '["dono","leitura","paciente"]'
ok "link usado sai da lista de abertos" "$(rpc $TA convites_pendentes "{\"pid\":\"$PID\"}" | jq -c '[.[]|.papel]')" '["cuidador"]'
rpc $TB cancelar_convite "{\"p_codigo\":\"$CV\"}" >/dev/null
ok "só o responsável cancela um link" "$(rpc $TA convites_pendentes "{\"pid\":\"$PID\"}" | jq -c length)" 1
rpc $TA cancelar_convite "{\"p_codigo\":\"$CV\"}" >/dev/null
R=$(cad d "Lu Teste"); TD=$(echo "$R" | jq -r .access_token)
tem "link cancelado não deixa entrar gente nova" "$(rpc $TD aceitar_convite "{\"p_codigo\":\"$CV\"}")" convite_nao_existe
ok "convites sem login continuam fechados" "$(curl -s -X POST $G/rest/v1/rpc/convites_pendentes -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"pid\":\"$PID\"}" | jq -r 'if type=="object" and has("code") then "negado" else . end')" negado
Q "update public.assinaturas set status = 'teste', vence_em = now() - interval '1 day' where usuario_id = '$UA'" >/dev/null
ok "plano Grátis (2 pessoas): o primeiro convidado continua registrando" "$(rpc $TB pode_editar_paciente "{\"pid\":\"$PID\"}")" true
Q "delete from public.pacientes where dono_id in (select id from auth.users where email like 'teste-pap-%'); delete from auth.users where email like 'teste-pap-%'; select 'sobras: '||(select count(*) from public.pacientes where id='$PID')||' '||(select count(*) from public.convites where paciente_id='$PID')"
echo FIM-PAPEL
