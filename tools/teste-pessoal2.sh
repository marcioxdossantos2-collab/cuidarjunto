#!/bin/sh
# Meus Remédios v2: acompanhar por link, receitas e e-mail (roda na VPS; cria e apaga contas de teste).
apk add --no-cache curl jq >/dev/null 2>&1
cd /opt/supabase/repo/docker
G=http://supabase-envoy:8000; A=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
api() { tok=$1; shift; curl -s -m 60 -H "apikey: $A" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' "$@"; }
rpc() { tok=$1; f=$2; d=$3; [ -z "$d" ] && d='{}'; api $tok -X POST $G/rest/v1/rpc/$f -d "$d"; }
ok() { [ "$2" = "$3" ] && echo "OK   $1" || echo "FALHA $1 (esperado: $3, veio: $(echo "$2" | cut -c1-160))"; }
tem() { echo "$2" | grep -q "$3" && echo "OK   $1" || echo "FALHA $1 (esperado conter: $3, veio: $(echo "$2" | cut -c1-160))"; }
T0=$(date +%s)
cad() { curl -s -X POST $G/auth/v1/signup -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"email\":\"teste-mr2-$1-$T0@exemplo.com\",\"password\":\"SenhaTeste123\",\"data\":{\"nome\":\"$2\"}}"; }
R=$(cad a "Ana Teste"); TA=$(echo "$R" | jq -r .access_token); UA=$(echo "$R" | jq -r .user.id)
R=$(cad b "Bia Teste"); TB=$(echo "$R" | jq -r .access_token); UB=$(echo "$R" | jq -r .user.id)
R=$(cad c "Caio Teste"); TC=$(echo "$R" | jq -r .access_token); UC=$(echo "$R" | jq -r .user.id)
Q "insert into public.acesso_pessoal (email, nome, liberado_por) select e, 'teste', (select id from public.perfis where is_admin limit 1) from (values ('teste-mr2-a-$T0@exemplo.com'),('teste-mr2-c-$T0@exemplo.com')) v(e)" >/dev/null
HOJE=$(date +%Y-%m-%d); TS=$(($(date +%s)*1000))
DADOS="{\"nome\":\"Ana\",\"meds\":[{\"id\":\"m1\",\"nome\":\"Losartana 50 mg\",\"dose\":\"1\",\"un\":\"comprimido\",\"horarios\":[\"08:00\"],\"obs\":\"segredo\",\"compras\":[{\"ts\":1,\"qtd\":30}],\"estoque\":{\"on\":true,\"qtd\":4}}],\"doses\":{\"$HOJE|m1|08:00\":{\"st\":\"tomado\",\"t\":$TS},\"2020-01-01|m1|08:00\":{\"st\":\"tomado\"}},\"sos\":[],\"eventos\":[{\"id\":\"e1\",\"tipo\":\"cabeca\",\"ts\":$TS,\"int\":6,\"obs\":\"anotacao privada\"}],\"medicoes\":[{\"id\":\"x\",\"tipo\":\"pa\",\"ts\":$TS,\"v1\":\"120\",\"v2\":\"80\"}]}"
ok "Ana salva os dados" "$(api $TA -X POST $G/rest/v1/dados_pessoais -o /dev/null -w '%{http_code}' -d "{\"usuario_id\":\"$UA\",\"dados\":$DADOS,\"versao\":1}")" 201
echo "== acompanhar"
C1=$(rpc $TA acomp_criar_convite '{"p_tipo":"convidar","p_ver_crises":false}' | tr -d '"')
ok "Ana cria link (20 caracteres)" "${#C1}" 20
tem "quem não é liberado não cria convite para ser acompanhado" "$(rpc $TB acomp_criar_convite '{"p_tipo":"convidar"}')" sem_acesso
tem "tipo inválido é recusado" "$(rpc $TA acomp_criar_convite '{"p_tipo":"outro"}')" tipo_invalido
V=$(curl -s -X POST $G/rest/v1/rpc/acomp_ver_convite -H "apikey: $A" -H 'Content-Type: application/json' -d "{\"p_codigo\":\"$C1\"}")
ok "link mostra só o primeiro nome e o tipo (sem login)" "$(echo "$V" | jq -c '.[0]|[.tipo,.nome,.valido]')" '["convidar","Ana",true]'
ok "código errado não mostra nada" "$(rpc $TB acomp_ver_convite '{"p_codigo":"00000000000000000000"}' | jq -c length)" 0
tem "Ana não aceita o próprio link" "$(rpc $TA acomp_aceitar "{\"p_codigo\":\"$C1\"}")" convite_proprio
ok "Bia (sem uso pessoal) aceita" "$(rpc $TB acomp_aceitar "{\"p_codigo\":\"$C1\"}")" '"ok"'
tem "link usado não serve para outra pessoa" "$(rpc $TC acomp_aceitar "{\"p_codigo\":\"$C1\"}")" convite_ja_usado
ok "Bia passa a ser reconhecida como quem acompanha" "$(rpc $TB acomp_sou_seguidor)" true
L=$(rpc $TB acomp_lista)
ok "Bia vê os remédios e a dose de hoje da Ana" "$(echo "$L" | jq -c '.eu_sigo[0]|[.nome,(.dados.meds|length),(.dados.doses|length)]')" '["Ana",1,1]'
ok "Bia não vê crises (não liberadas), observações, compras nem medições" "$(echo "$L" | jq -c '.eu_sigo[0].dados|[.eventos,(.meds[0]|has("obs")),(.meds[0]|has("compras")),has("medicoes")]')" '[null,false,false,false]'
ok "Bia não lê os dados da Ana direto na tabela" "$(api $TB "$G/rest/v1/dados_pessoais?select=usuario_id" | jq -c length)" 0
ok "Ana vê que Bia a acompanha" "$(rpc $TA acomp_lista | jq -c '.me_seguem|map(.nome)')" '["Bia Teste"]'
rpc $TA acomp_crises "{\"p_seguidor\":\"$UB\",\"p_ver\":true}" >/dev/null
ok "Ana libera as crises: Bia vê tipo e hora, sem as anotações" "$(rpc $TB acomp_lista | jq -c '.eu_sigo[0].dados.eventos[0]|[.tipo,has("obs")]')" '["cabeca",false]'
rpc $TB acomp_crises "{\"p_seguidor\":\"$UB\",\"p_ver\":false}" >/dev/null
ok "só a dona muda o que mostra" "$(rpc $TA acomp_lista | jq -c '.me_seguem[0].ver_crises')" true
C2=$(rpc $TB acomp_criar_convite '{"p_tipo":"pedir"}' | tr -d '"')
CP=$(rpc $TC acomp_criar_convite '{"p_tipo":"pedir"}' | tr -d '"')
tem "conta sem uso pessoal não pode ser acompanhada" "$(rpc $TB acomp_aceitar "{\"p_codigo\":\"$CP\"}")" sem_acesso
ok "Caio permite o pedido da Bia, com crises" "$(rpc $TC acomp_aceitar "{\"p_codigo\":\"$C2\",\"p_ver_crises\":true}")" '"ok"'
ok "Bia acompanha Ana e Caio" "$(rpc $TB acomp_lista | jq -c '.eu_sigo|map(.nome)|sort')" '["Ana","Caio Teste"]'
ok "Caio (sem dados ainda) aparece sem registros" "$(rpc $TB acomp_lista | jq -c '.eu_sigo|map(select(.nome=="Caio Teste"))[0].dados')" null
ok "Caio não vê nada da Ana" "$(rpc $TC acomp_lista | jq -c '.eu_sigo|length')" 0
ok "tabela de acompanhamentos fechada para leitura direta" "$(api $TB "$G/rest/v1/acompanhamentos?select=dono_id" -o /dev/null -w '%{http_code}')" 403
ok "tabela de convites fechada para leitura direta" "$(api $TA "$G/rest/v1/acomp_convites?select=codigo" -o /dev/null -w '%{http_code}')" 403
ok "ninguém grava acompanhamento direto" "$(api $TC -X POST $G/rest/v1/acompanhamentos -o /dev/null -w '%{http_code}' -d "{\"dono_id\":\"$UA\",\"seguidor_id\":\"$UC\"}")" 403
ok "função interna de resumo não é chamável" "$(rpc $TC acomp_resumo "{\"p_dados\":{},\"p_crises\":true}" | jq -r '.code // "aberta"')" 42501
ok "função interna de nome não é chamável" "$(rpc $TC acomp_nome "{\"u\":\"$UA\"}" | jq -r '.code // "aberta"')" 42501
ok "lista sem login não devolve nada" "$(curl -s -X POST $G/rest/v1/rpc/acomp_lista -H "apikey: $A" -H 'Content-Type: application/json' -d '{}' | jq -r 'if type=="object" and has("code") then "negado" else . end')" negado
rpc $TA acomp_remover "{\"p_outro\":\"$UB\"}" >/dev/null
ok "Ana remove Bia: Bia não vê mais a Ana" "$(rpc $TB acomp_lista | jq -c '.eu_sigo|map(.nome)')" '["Caio Teste"]'
C3=$(rpc $TA acomp_criar_convite '{"p_tipo":"convidar"}' | tr -d '"'); rpc $TB acomp_cancelar_convite "{\"p_codigo\":\"$C3\"}" >/dev/null
ok "só quem criou cancela o link" "$(rpc $TA acomp_lista | jq -c '.convites|length')" 1
rpc $TA acomp_cancelar_convite "{\"p_codigo\":\"$C3\"}" >/dev/null
tem "link cancelado deixa de valer" "$(rpc $TC acomp_aceitar "{\"p_codigo\":\"$C3\"}")" convite_nao_existe
Q "update public.acomp_convites set expira_em = now() - interval '1 hour' where codigo = '$(rpc $TA acomp_criar_convite '{"p_tipo":"convidar"}' | tr -d '"')' returning codigo" > /tmp/venc.txt; CV=$(head -1 /tmp/venc.txt)
tem "link vencido é recusado" "$(rpc $TC acomp_aceitar "{\"p_codigo\":\"$CV\"}")" convite_vencido
echo "== receitas"
IMG="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
RID=$(api $TA -X POST "$G/rest/v1/receitas_pessoais?select=id" -H 'Prefer: return=representation' -d "{\"imagem\":\"$IMG\",\"mini\":\"$IMG\",\"texto\":\"Losartana 50 mg\",\"itens\":[{\"nome\":\"Losartana 50 mg\",\"pos\":\"1 comprimido\"}]}" | jq -r '.[0].id')
ok "Ana guarda a receita" "${#RID}" 36
ok "conta sem uso pessoal não guarda receita" "$(api $TB -X POST $G/rest/v1/receitas_pessoais -o /dev/null -w '%{http_code}' -d "{\"imagem\":\"$IMG\"}")" 403
ok "ninguém guarda receita em nome de outra pessoa" "$(api $TC -X POST $G/rest/v1/receitas_pessoais -o /dev/null -w '%{http_code}' -d "{\"usuario_id\":\"$UA\",\"imagem\":\"$IMG\"}")" 403
ok "arquivo que não é foto é recusado" "$(api $TA -X POST $G/rest/v1/receitas_pessoais -o /dev/null -w '%{http_code}' -d '{"imagem":"data:text/html;base64,PGI+"}')" 400
ok "outra pessoa não lê a receita" "$(api $TC "$G/rest/v1/receitas_pessoais?select=id" | jq -c length)" 0
ok "outra pessoa não altera a receita" "$(api $TC -X PATCH "$G/rest/v1/receitas_pessoais?id=eq.$RID" -H 'Prefer: return=representation' -d '{"itens":[]}' | jq -c length)" 0
ok "outra pessoa não apaga a receita" "$(api $TC -X DELETE "$G/rest/v1/receitas_pessoais?id=eq.$RID" -H 'Prefer: return=representation' | jq -c length)" 0
ok "dona corrige a lista" "$(api $TA -X PATCH "$G/rest/v1/receitas_pessoais?id=eq.$RID" -H 'Prefer: return=representation' -d '{"itens":[{"nome":"A"},{"nome":"B"}]}' | jq -c '.[0].itens|length')" 2
i=1; while [ $i -le 29 ]; do api $TA -X POST $G/rest/v1/receitas_pessoais -o /dev/null -d "{\"imagem\":\"$IMG\"}"; i=$((i+1)); done
tem "limite de 30 receitas por conta" "$(api $TA -X POST $G/rest/v1/receitas_pessoais -d "{\"imagem\":\"$IMG\"}")" limite_receitas
echo "== e-mail"
F=$G/functions/v1/pessoal
ok "sem login não envia" "$(curl -s -m 60 -o /dev/null -w '%{http_code}' -X POST $F -H "apikey: $A" -H "Authorization: Bearer $A" -H 'Content-Type: application/json' -d '{"acao":"relatorio","para":"x@exemplo.com","texto":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')" 401
ok "conta sem uso pessoal não envia" "$(api $TB -o /dev/null -w '%{http_code}' -X POST $F -d '{"acao":"relatorio","para":"x@exemplo.com","texto":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')" 403
ok "e-mail inválido é recusado" "$(api $TA -o /dev/null -w '%{http_code}' -X POST $F -d '{"acao":"relatorio","para":"a@b.com, c@d.com","texto":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')" 400
ok "relatório vazio é recusado" "$(api $TA -o /dev/null -w '%{http_code}' -X POST $F -d '{"acao":"relatorio","para":"x@exemplo.com","texto":"oi"}')" 400
ok "receita de outra pessoa não é enviada" "$(api $TC -o /dev/null -w '%{http_code}' -X POST $F -d "{\"acao\":\"receita\",\"para\":\"x@exemplo.com\",\"receita_id\":\"$RID\"}")" 404
ok "receita: mensagem montada com anexo e caixa de e-mail conectando (simulado)" "$(api $TA -X POST $F -d "{\"acao\":\"receita\",\"para\":\"medico@exemplo.com\",\"receita_id\":\"$RID\"}" | jq -c '[.ok,.simulado]')" '[true,true]'
ok "relatório: mensagem montada e caixa de e-mail conectando (simulado)" "$(api $TA -X POST $F -d '{"acao":"relatorio","para":"medico@exemplo.com","texto":"Relatorio de teste <b>com html</b> que deve sair como texto."}' | jq -c '[.ok,.simulado]')" '[true,true]'
i=1; while [ $i -le 8 ]; do api $TA -o /dev/null -X POST $F -d '{"acao":"relatorio","para":"medico@exemplo.com","texto":"Relatorio de teste repetido para o limite."}'; i=$((i+1)); done
ok "limite de 10 envios por dia" "$(api $TA -o /dev/null -w '%{http_code}' -X POST $F -d '{"acao":"relatorio","para":"medico@exemplo.com","texto":"Relatorio de teste repetido para o limite."}')" 429
ok "envios ficam registrados para o painel" "$(Q "select count(*)||' '||string_agg(distinct status, ',') from public.emails_enviados where enviado_por = '$UA'")" "10 simulado"
echo "== limpeza"
Q "delete from public.emails_enviados where para like '%@exemplo.com' and tipo like 'pessoal_%'; delete from public.acesso_pessoal where email like 'teste-mr2-%'; delete from auth.users where email like 'teste-mr2-%'; select 'sobras: '||(select count(*) from public.acompanhamentos where dono_id in ('$UA','$UB','$UC') or seguidor_id in ('$UA','$UB','$UC'))||' '||(select count(*) from public.receitas_pessoais where usuario_id='$UA')||' '||(select count(*) from public.acomp_convites where criador_id in ('$UA','$UB','$UC'))"
echo FIM-PESSOAL2
