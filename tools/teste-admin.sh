#!/bin/sh
# Testes de segurança do painel e da função admin (cria e apaga um usuário de teste).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker
G=http://supabase-envoy:8000; A=$(grep '^ANON_KEY=' .env | cut -d= -f2-); TK=$(grep '^ROTINA_TOKEN=' .env | cut -d= -f2-)
R=$(curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"teste-adm-$(date +%s)@exemplo.com\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"Intruso\"}}"); T=$(echo "$R" | jq -r .access_token)
api() { tok=$1; shift; curl -s -H "apikey: $A" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' "$@"; }
ok() { [ "$2" = "$3" ] && echo "OK   $1" || echo "FALHA $1 (esperado: $3, veio: $2)"; }
F=$G/functions/v1/admin
ok "funcao sem login recusa" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $F -H "apikey: $A" -H 'Content-Type: application/json' -d '{"acao":"caixa"}')" 401
ok "funcao com cliente comum recusa" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $F -H "apikey: $A" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{"acao":"caixa"}')" 403
ok "funcao enviar com cliente comum recusa" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $F -H "apikey: $A" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{"acao":"enviar","para":"x@y.com","assunto":"a","html":"b"}')" 403
ok "token de rotina errado recusa" "$(curl -s -o /dev/null -w '%{http_code}' -X POST $F -H "apikey: $A" -H "x-rotina-token: errado" -H 'Content-Type: application/json' -d '{"acao":"rotina"}')" 401
D=$(curl -s -m 60 -X POST $F -H "apikey: $A" -H "Authorization: Bearer $A" -H "x-rotina-token: $TK" -H 'Content-Type: application/json' -d '{"acao":"diagnostico"}')
ok "e-mail recebe (IMAP)" "$(echo "$D" | jq -r .imap.ok)" true
ok "e-mail envia (SMTP)" "$(echo "$D" | jq -r .smtp.ok)" true
S=$(curl -s -m 60 -X POST $F -H "apikey: $A" -H "Authorization: Bearer $A" -H "x-rotina-token: $TK" -H 'Content-Type: application/json' -d '{"acao":"rotina","simular":true}')
echo "     rotina simulada: $(echo "$S" | jq -c '[.itens[]?|[.para,.tipo]]')"
echo "$S" | jq -e '.itens|map(select(.para|test("exemplo.com")))|length==0' >/dev/null && echo "OK   rotina ignora contas de teste" || echo "FALHA rotina incluiu conta de teste"
ok "site le planos (anonimo)" "$(curl -s "$G/rest/v1/planos?select=codigo&codigo=eq.familia" -H "apikey: $A" | jq -r '.[0].codigo')" familia
ok "cliente nao altera preco" "$(api $T -X PATCH "$G/rest/v1/planos?codigo=eq.familia" -H 'Prefer: return=representation' -d '{"preco_mensal":1}' | jq -c 'length')" 0
ok "anonimo nao altera preco" "$(curl -s -X PATCH "$G/rest/v1/planos?codigo=eq.familia" -H "apikey: $A" -H 'Content-Type: application/json' -H 'Prefer: return=representation' -d '{"preco_mensal":1}' | jq -c 'if type=="array" then length else 0 end')" 0
ok "preco continua 19.90" "$(curl -s "$G/rest/v1/planos?select=preco_mensal&codigo=eq.familia" -H "apikey: $A" | jq -r '.[0].preco_mensal')" 19.90
ok "cliente nao le e-mails enviados" "$(api $T "$G/rest/v1/emails_enviados?select=id" | jq -c 'length')" 0
ok "cliente nao le config" "$(api $T "$G/rest/v1/config_admin?select=chave" | jq -c 'length')" 0
ok "cliente nao muda config" "$(api $T -X POST "$G/rest/v1/config_admin" -o /dev/null -w '%{http_code}' -d '{"chave":"automacoes","valor":{}}')" 403
ok "cliente nao le eventos" "$(api $T "$G/rest/v1/eventos_sistema?select=id" | jq -c 'length')" 0
ok "cliente nao ve outros clientes" "$(api $T -X POST "$G/rest/v1/rpc/admin_clientes" -d '{}' | jq -c 'if type=="array" then length else 0 end')" 0
ok "cliente nao ve uso" "$(api $T -X POST "$G/rest/v1/rpc/admin_uso" -d '{}' | jq -c 'if type=="array" then length else 0 end')" 0
ok "cliente nao chama funcao de servico" "$(api $T -X POST "$G/rest/v1/rpc/admin_clientes_servico" -o /dev/null -w '%{http_code}' -d '{}')" 403
ok "cliente nao ve pagamentos de outros" "$(api $T "$G/rest/v1/pagamentos?select=id" | jq -c 'length')" 0
ok "cliente nao ve lista de espera" "$(api $T "$G/rest/v1/lista_espera?select=email" | jq -c 'length')" 0
ok "cliente nao se torna admin" "$(api $T -X PATCH "$G/rest/v1/perfis?is_admin=eq.false" -o /dev/null -w '%{http_code}' -d '{"is_admin":true}'; api $T "$G/rest/v1/perfis?select=is_admin" | jq -r '.[0].is_admin')" "204false"
ok "cliente nao altera a propria assinatura" "$(api $T -X PATCH "$G/rest/v1/assinaturas" -H 'Prefer: return=representation' -d '{"status":"ativa"}' | jq -c 'if type=="array" then length else 0 end')" 0
ok "cliente nao usa admin_alterar_assinatura" "$(api $T -X POST "$G/rest/v1/rpc/admin_alterar_assinatura" -d '{"alvo":"00000000-0000-0000-0000-000000000000","novo_status":"ativa"}' | jq -r '.message // "aceitou"' | grep -qi aceitou && echo aceitou || echo recusou)" recusou
ok "cliente nao libera Meus Remedios" "$(api $T -X POST "$G/rest/v1/acesso_pessoal" -o /dev/null -w '%{http_code}' -d '{"email":"x@exemplo.com"}')" 403
W=$(curl -s -o /dev/null -w '%{http_code}' -X POST $G/functions/v1/asaas-webhook -H "apikey: $A" -H 'Content-Type: application/json' -d '{"event":"PAYMENT_RECEIVED"}'); case $W in 401|403) echo "OK   webhook Asaas sem token recusa ($W)";; *) echo "FALHA webhook Asaas sem token aceitou ($W)";; esac
docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"delete from auth.users where email like 'teste-adm-%'; select 'limpo';\""
echo FIM-ADMIN
