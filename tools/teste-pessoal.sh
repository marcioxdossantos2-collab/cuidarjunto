#!/bin/sh
# Teste do Meus Remédios na nuvem (roda na VPS; cria e apaga contas de teste).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker
G=http://supabase-envoy:8000; A=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
api() { tok=$1; shift; curl -s -H "apikey: $A" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' "$@"; }
ok() { [ "$2" = "$3" ] && echo "OK   $1" || echo "FALHA $1 (esperado: $3, veio: $2)"; }
T0=$(date +%s); EA="teste-mr-a-$T0@exemplo.com"; EB="teste-mr-b-$T0@exemplo.com"
cad() { curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"$2\"}}"; }
R=$(cad $EA Ana); TA=$(echo "$R" | jq -r .access_token); UA=$(echo "$R" | jq -r .user.id)
R=$(cad $EB Bia); TB=$(echo "$R" | jq -r .access_token); UB=$(echo "$R" | jq -r .user.id)
Q "insert into public.acesso_pessoal (email, nome, liberado_por) select '$EA', 'Ana teste', id from public.perfis where is_admin limit 1" >/dev/null
ok "liberada tem acesso" "$(api $TA -X POST $G/rest/v1/rpc/tem_acesso_pessoal -d '{}')" true
ok "nao liberada nao tem acesso" "$(api $TB -X POST $G/rest/v1/rpc/tem_acesso_pessoal -d '{}')" false
ok "liberada salva na conta" "$(api $TA -X POST $G/rest/v1/dados_pessoais -o /dev/null -w '%{http_code}' -d "{\"usuario_id\":\"$UA\",\"dados\":{\"nome\":\"Ana\",\"meds\":[{\"id\":\"m1\",\"nome\":\"Losartana\"}]},\"versao\":1}")" 201
ok "nao liberada nao salva" "$(api $TB -X POST $G/rest/v1/dados_pessoais -o /dev/null -w '%{http_code}' -d "{\"usuario_id\":\"$UB\",\"dados\":{},\"versao\":1}")" 403
ok "ninguem salva na conta de outra pessoa" "$(api $TA -X POST $G/rest/v1/dados_pessoais -o /dev/null -w '%{http_code}' -d "{\"usuario_id\":\"$UB\",\"dados\":{},\"versao\":1}")" 403
ok "dona le os proprios dados" "$(api $TA "$G/rest/v1/dados_pessoais?select=dados" | jq -r '.[0].dados.meds[0].nome')" Losartana
ok "outra pessoa nao le" "$(api $TB "$G/rest/v1/dados_pessoais?select=usuario_id" | jq -c length)" 0
ok "sem login nao le" "$(curl -s "$G/rest/v1/dados_pessoais?select=usuario_id" -H "apikey: $A" | jq -c 'if type=="array" then length else 0 end')" 0
ok "atualiza com a versao certa" "$(api $TA -X PATCH "$G/rest/v1/dados_pessoais?usuario_id=eq.$UA&versao=eq.1" -H 'Prefer: return=representation' -d '{"dados":{"nome":"Ana","meds":[]},"versao":2}' | jq -c 'length')" 1
ok "versao antiga e recusada (conflito)" "$(api $TA -X PATCH "$G/rest/v1/dados_pessoais?usuario_id=eq.$UA&versao=eq.1" -H 'Prefer: return=representation' -d '{"versao":2}' | jq -c 'length')" 0
ok "outra pessoa nao altera" "$(api $TB -X PATCH "$G/rest/v1/dados_pessoais?usuario_id=eq.$UA" -H 'Prefer: return=representation' -d '{"versao":9}' | jq -c 'length')" 0
Q "delete from public.acesso_pessoal where email = '$EA'" >/dev/null
ok "acesso retirado: nao grava mais" "$(api $TA -X PATCH "$G/rest/v1/dados_pessoais?usuario_id=eq.$UA" -H 'Prefer: return=representation' -d '{"versao":5}' | jq -c 'length')" 0
ok "acesso retirado: dados continuam guardados" "$(Q "select versao from public.dados_pessoais where usuario_id='$UA'")" 2
ok "cliente comum nao ve o uso de todos" "$(api $TB -X POST $G/rest/v1/rpc/admin_uso_pessoal -d '{}' | jq -c 'if type=="array" then length else 0 end')" 0
Q "delete from public.acesso_pessoal where email like 'teste-mr-%'; delete from auth.users where email like 'teste-mr-%'; select 'limpo, sobram dados de teste: '||(select count(*) from public.dados_pessoais where usuario_id in ('$UA','$UB'))"
echo FIM-PESSOAL
