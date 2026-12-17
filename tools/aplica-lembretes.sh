#!/bin/sh
# Lembretes no celular com o app fechado (Web Push), no servidor:
#  1. copia o banco inteiro e confere a cópia;
#  2. aplica tools/lembretes.sql (tabelas push_*, funções e o usuário cj_lembretes);
#  3. gera no servidor, uma vez só, as chaves VAPID e a senha do cj_lembretes em /opt/cuidarjunto/push.env (só root lê);
#     a chave privada nunca sai do servidor nem vai para o repositório;
#  4. instala o serviço cuidarjunto-lembretes (node:22-alpine, pg e web-push com versão fixa) e liga;
#  5. confere que pacientes, membros, perfis, assinaturas e planos continuam iguais.
# Uso: sh tools/aplica-lembretes.sh   (com /var/run/docker.sock e /opt/supabase montados)
set -u
R=$(cd "$(dirname "$0")/.." && pwd)
B=/opt/supabase/backups
O=/opt/cuidarjunto
IMG=node:22-alpine
SVC=cuidarjunto-lembretes
q(){ docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -X -At -v ON_ERROR_STOP=1 -h 127.0.0.1 -U supabase_admin -d postgres'; }
conta(){ printf "%s\n" "select 'pacientes '||count(*) from public.pacientes;" "select 'membros '||count(*) from public.membros_paciente;" \
  "select 'perfis '||count(*) from public.perfis;" "select 'assinaturas '||count(*) from public.assinaturas;" \
  "select 'planos '||string_agg(codigo||':'||coalesce(max_pacientes::text,'-')||'/'||coalesce(max_cuidadores::text,'-'),' ' order by codigo) from public.planos;" | q; }
echo "######## ANTES"; conta > /tmp/antes.txt; cat /tmp/antes.txt
mkdir -p $B
F=$B/antes-lembretes-$(date +%Y%m%d%H%M).sql.gz
if docker exec supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dumpall -h 127.0.0.1 -U supabase_admin' | gzip > "$F.tmp" && zcat "$F.tmp" | tail -5 | grep -q "dump complete"; then
  mv "$F.tmp" "$F"; echo "copia ok $F $(wc -c < "$F") bytes"
else
  rm -f "$F.tmp"; echo "COPIA FALHOU: nada foi aplicado"; exit 1
fi

echo "######## SQL"; sh "$R/tools/sql.sh" "$R/tools/lembretes.sql" | tail -8

echo "######## CHAVES (geradas no servidor, uma vez)"
docker run --rm -v $O:/o $IMG node -e '
const fs=require("fs"),c=require("crypto"),f="/o/push.env";
if(fs.existsSync(f)){console.log("push.env ja existe, mantido");process.exit(0)}
const e=c.createECDH("prime256v1");e.generateKeys();
const pub=e.getPublicKey().toString("base64url"),k=e.getPrivateKey(),pri=Buffer.concat([Buffer.alloc(32-k.length),k]).toString("base64url"),pw=c.randomBytes(24).toString("hex");
fs.writeFileSync(f,"VAPID_PUBLICA="+pub+"\nVAPID_PRIVADA="+pri+"\nPGPASSWORD="+pw+"\n",{mode:0o600});console.log("push.env criado")' || { echo "FALHOU AO GERAR AS CHAVES"; exit 1; }
PUB=$(docker run --rm -v $O:/o:ro $IMG sh -c 'sed -n "s/^VAPID_PUBLICA=//p" /o/push.env')
case "$PUB" in B*) echo "chave publica ok (${#PUB} caracteres)";; *) echo "CHAVE PUBLICA INVALIDA"; exit 1;; esac
# senha do cj_lembretes: vai do arquivo direto para o banco, sem aparecer no log
# so o resumo SCRAM da senha vai ao banco (nem a senha aparece em log do Postgres)
docker run --rm -v $O:/o:ro $IMG node -e '
const fs=require("fs"),c=require("crypto"),pw=/^PGPASSWORD=(.*)$/m.exec(fs.readFileSync("/o/push.env","utf8"))[1];
const salt=c.randomBytes(16),it=4096,sp=c.pbkdf2Sync(pw,salt,it,32,"sha256"),h=(k,m)=>c.createHmac("sha256",k).update(m).digest();
const sk=c.createHash("sha256").update(h(sp,"Client Key")).digest(),sv=h(sp,"Server Key");
console.log("alter role cj_lembretes password \x27SCRAM-SHA-256$"+it+":"+salt.toString("base64")+"$"+sk.toString("base64")+":"+sv.toString("base64")+"\x27;")' | q > /dev/null && echo "senha do cj_lembretes posta"
printf "insert into public.push_config (k, v) values ('vapid_publica', '%s') on conflict (k) do update set v = excluded.v;\n" "$PUB" | q > /dev/null && echo "chave publica no banco"

echo "######## SERVICO"
tar -C "$R/tools/lembretes" -cf - envia.mjs package.json package-lock.json | docker run --rm -i -v $O/lembretes:/app $IMG sh -c 'tar -C /app -xf - && cd /app && npm ci --omit=dev --ignore-scripts --no-audit --no-fund 2>&1 | tail -2' || { echo "FALHOU AO INSTALAR"; exit 1; }
NET=$(docker inspect supabase-db -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' | awk '{print $1}')
echo "rede $NET"
docker rm -f $SVC > /dev/null 2>&1
docker run -d --name $SVC --restart unless-stopped --network "$NET" --memory 128m \
  -v $O/lembretes:/app:ro -w /app --env-file $O/push.env \
  -e PGHOST=supabase-db -e PGPORT=5432 -e PGUSER=cj_lembretes -e PGDATABASE=postgres -e TZ=America/Sao_Paulo \
  $IMG node envia.mjs > /dev/null && echo "servico ligado"
sleep 15
docker ps --filter name=$SVC --format '{{.Names}} {{.Status}}'
docker logs --tail 8 $SVC 2>&1

echo "######## DEPOIS"; conta > /tmp/depois.txt; cat /tmp/depois.txt
if cmp -s /tmp/antes.txt /tmp/depois.txt; then echo "CONTAGENS IGUAIS"; else echo "CONTAGENS MUDARAM"; fi
printf "%s\n" "select 'funcoes '||count(*) from pg_proc where pronamespace='public'::regnamespace and proname like 'push\_%';" \
  "select 'tabelas '||count(*) from pg_tables where schemaname='public' and tablename like 'push\_%';" \
  "select 'inscricoes '||count(*) from public.push_inscricoes;" | q
echo FIM-APLICA-LEMBRETES
