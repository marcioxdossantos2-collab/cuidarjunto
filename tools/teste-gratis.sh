#!/bin/sh
# Teste do plano Grátis e das fotos (roda na VPS; cria e apaga contas de teste).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker
G=http://supabase-envoy:8000; A=$(grep '^ANON_KEY=' .env | cut -d= -f2-); SK=$(grep '^SERVICE_ROLE_KEY=' .env | cut -d= -f2-)
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
cad() { curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"$2\"}}"; }
api() { tok=$1; shift; curl -s -H "apikey: $A" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' "$@"; }
ok() { [ "$2" = "$3" ] && echo "OK   $1" || echo "FALHA $1 (esperado: $3, veio: $2)"; }
T0=$(date +%s)
R=$(cad "teste-gr-a-$T0@exemplo.com" Ana); TA=$(echo "$R" | jq -r .access_token); UA=$(echo "$R" | jq -r .user.id)
TB=$(cad "teste-gr-b-$T0@exemplo.com" Pedro | jq -r .access_token); TC=$(cad "teste-gr-c-$T0@exemplo.com" Lu | jq -r .access_token); TD=$(cad "teste-gr-d-$T0@exemplo.com" Zeca | jq -r .access_token)
P1=$(cat /proc/sys/kernel/random/uuid); P2=$(cat /proc/sys/kernel/random/uuid); F1=$(cat /proc/sys/kernel/random/uuid)
novo() { api $TA -X POST $G/rest/v1/pacientes -H 'Prefer: return=minimal' -o /dev/null -w '%{http_code}' -d "{\"id\":\"$1\",\"dono_id\":\"$UA\",\"nome\":\"$2\",\"dados\":{},\"versao\":1}"; }
edita() { api $1 -X PATCH "$G/rest/v1/pacientes?id=eq.$2" -H 'Prefer: return=representation' -d "{\"atualizado_em\":\"$(date -u +%FT%TZ)\"}" | jq -c 'if type=="array" then length else . end'; }
conv() { api $TA -X POST $G/rest/v1/rpc/criar_convite -d "{\"pid\":\"$1\",\"p_papel\":\"cuidador\"}" | tr -d '"'; }
aceita() { api $1 -X POST $G/rest/v1/rpc/aceitar_convite -d "{\"p_codigo\":\"$2\"}" | jq -r 'if type=="string" then "ok" else .message end'; }
printf '\377\330\377\340\000\020JFIF\000\001\001\000\000\001\000\001\000\000\377\331' > /tmp/f.jpg
sobe() { curl -s -o /dev/null -w '%{http_code}' -X POST "$G/storage/v1/object/fotos/$2/$3.jpg" -H "apikey: $A" -H "Authorization: Bearer $1" -H 'Content-Type: image/jpeg' -H 'x-upsert: true' --data-binary @/tmp/f.jpg; }
baixa() { curl -s -o /dev/null -w '%{http_code}' "$G/storage/v1/object/authenticated/fotos/$2/$3.jpg" -H "apikey: $A" -H "Authorization: Bearer $1"; }
echo "== durante o teste (plano Família)"
ok "situacao: familia em teste" "$(api $TA -X POST $G/rest/v1/rpc/minha_situacao -d '{}' | jq -r '.[0]|.efetivo+" "+(.max_pacientes|tostring)')" "familia 3"
ok "cria paciente 1" "$(novo $P1 Um)" 201; sleep 1; ok "cria paciente 2" "$(novo $P2 Dois)" 201
ok "Pedro entra no paciente 1" "$(aceita $TB $(conv $P1))" ok; sleep 1; ok "Lu entra no paciente 1" "$(aceita $TC $(conv $P1))" ok
ok "dona envia foto" "$(sobe $TA $P1 $F1)" 200
ok "cuidador envia foto" "$(sobe $TB $P1 $(cat /proc/sys/kernel/random/uuid))" 200
ok "membro baixa a foto" "$(baixa $TC $P1 $F1)" 200
case $(baixa $TD $P1 $F1) in 200) echo "FALHA quem nao e da familia baixou a foto";; *) echo "OK   quem nao e da familia nao baixa a foto";; esac
case $(curl -s -o /dev/null -w '%{http_code}' "$G/storage/v1/object/public/fotos/$P1/$F1.jpg" -H "apikey: $A") in 200) echo "FALHA foto acessivel sem login";; *) echo "OK   foto nao abre sem login";; esac
case $(sobe $TD $P1 $(cat /proc/sys/kernel/random/uuid)) in 200) echo "FALHA estranho enviou foto";; *) echo "OK   estranho nao envia foto";; esac
ok "estranho nao lista fotos" "$(api $TD -X POST $G/storage/v1/object/list/fotos -d "{\"prefix\":\"$P1\"}" | jq -c 'if type=="array" then length else 0 end')" 0
echo "== teste terminou: conta cai para o Grátis"
Q "update public.assinaturas set vence_em = now() - interval '1 day' where usuario_id = '$UA'" >/dev/null
ok "situacao: gratis, 1 paciente, 2 pessoas" "$(api $TA -X POST $G/rest/v1/rpc/minha_situacao -d '{}' | jq -r '.[0]|.efetivo+" "+(.max_pacientes|tostring)+" "+(.max_pessoas|tostring)')" "gratis 1 2"
ok "dona le os dois pacientes" "$(api $TA "$G/rest/v1/pacientes?select=id" | jq -c length)" 2
ok "dona edita o 1o paciente" "$(edita $TA $P1)" 1
ok "2o paciente fica so leitura" "$(edita $TA $P2)" 0
ok "1a pessoa convidada continua registrando" "$(edita $TB $P1)" 1
ok "2a pessoa convidada fica so leitura" "$(edita $TC $P1)" 0
ok "2a pessoa ainda le o paciente" "$(api $TC "$G/rest/v1/pacientes?select=id" | jq -c length)" 1
ok "nao cria 3o paciente" "$(novo $(cat /proc/sys/kernel/random/uuid) Tres)" 400
ok "novo convite esbarra no limite de pessoas" "$(aceita $TD $(conv $P1))" limite_pessoas
ok "editaveis da dona" "$(api $TA -X POST $G/rest/v1/rpc/meus_pacientes_editaveis -d '{}' | jq -c length)" 1
case $(sobe $TA $P2 $(cat /proc/sys/kernel/random/uuid)) in 200) echo "FALHA enviou foto em paciente so leitura";; *) echo "OK   nao envia foto em paciente so leitura";; esac
ok "foto antiga continua abrindo" "$(baixa $TA $P1 $F1)" 200
echo "== assinou: volta tudo"
Q "update public.assinaturas set status='ativa', vence_em = now() + interval '30 days' where usuario_id = '$UA'" >/dev/null
ok "2o paciente volta a aceitar registro" "$(edita $TA $P2)" 1; ok "2a pessoa volta a registrar" "$(edita $TC $P1)" 1
echo "== bloqueada pelo administrador"
Q "update public.assinaturas set status='bloqueada' where usuario_id = '$UA'" >/dev/null
ok "bloqueada nao registra" "$(edita $TA $P1)" 0; ok "bloqueada ainda le" "$(api $TA "$G/rest/v1/pacientes?select=id" | jq -c length)" 2
echo "== limpeza"
for p in $P1 $P2; do N=$(curl -s -X POST $G/storage/v1/object/list/fotos -H "apikey: $SK" -H "Authorization: Bearer $SK" -H 'Content-Type: application/json' -d "{\"prefix\":\"$p\"}" | jq -c "[.[]?|\"$p/\"+.name]")
  [ "$N" != "[]" ] && curl -s -o /dev/null -X DELETE $G/storage/v1/object/fotos -H "apikey: $SK" -H "Authorization: Bearer $SK" -H 'Content-Type: application/json' -d "{\"prefixes\":$N}"; done
Q "delete from public.pacientes where dono_id in (select id from auth.users where email like 'teste-gr-%'); delete from auth.users where email like 'teste-gr-%'; select 'limpo, fotos de teste restantes: '||(select count(*) from storage.objects where bucket_id='fotos' and name like '$P1%')"
echo FIM-GRATIS
