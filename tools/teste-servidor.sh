# Teste automático do servidor (roda na VPS, sem segredos neste arquivo).
apk add --no-cache curl jq >/dev/null
G=http://supabase-envoy:8000
A=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
EM="teste-auto-$(date +%s)@exemplo.com"
echo "1 cadastro:"; R=$(curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"$EM\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"Teste Auto\"}}")
T=$(echo "$R" | jq -r '.access_token // empty'); U=$(echo "$R" | jq -r '.user.id // .id // empty')
[ -n "$T" ] && echo "  ok, sessao criada" || echo "  falhou: $(echo $R | head -c 200)"
echo "2 assinatura criada pelo gatilho:"; curl -s "$G/rest/v1/assinaturas?select=plano,status,vence_em" -H "apikey: $A" -H "Authorization: Bearer $T"; echo
echo "3 consentimentos:"; curl -s -o /dev/null -w '%{http_code}\n' -X POST $G/rest/v1/consentimentos -H "apikey: $A" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d "[{\"usuario_id\":\"$U\",\"tipo\":\"termos\",\"versao\":\"2026-12\"}]"
echo "4 lista de espera (anonimo):"; curl -s -o /dev/null -w '%{http_code}\n' -X POST $G/rest/v1/lista_espera -H "apikey: $A" -H 'Content-Type: application/json' -d '{"nome":"Teste","email":"t@exemplo.com","perfil":"teste"}'
echo "5 anonimo nao le lista:"; curl -s "$G/rest/v1/lista_espera?select=email" -H "apikey: $A"; echo
echo "6 assinar com CPF invalido (deve recusar antes do Asaas):"; curl -s -X POST $G/functions/v1/assinar -H "apikey: $A" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{"plano":"familia","ciclo":"mensal","forma":"pix","cpfCnpj":"123"}'; echo
echo "7 CORS:"; curl -s -o /dev/null -D - -X OPTIONS $G/auth/v1/signup -H 'Origin: https://cuidarjuntoapp.com.br' -H 'Access-Control-Request-Method: POST' | grep -i 'access-control-allow-origin'
echo "8 limpeza:"; docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"delete from auth.users where email like 'teste-auto-%'; delete from public.lista_espera where email='t@exemplo.com'; select 'limpo';\""
echo FIM
