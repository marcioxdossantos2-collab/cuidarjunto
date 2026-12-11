#!/bin/sh
echo "== DNS do www"
for s in 1.1.1.1 8.8.8.8; do echo "$s: $(nslookup www.cuidarjuntoapp.com.br $s 2>&1 | grep -iE 'Address|NXDOMAIN|canonical|find' | grep -v "$s" | tr '\n' ' ')"; done
echo "== resposta"
apk add --no-cache curl >/dev/null 2>&1
for u in http://www.cuidarjuntoapp.com.br/ https://www.cuidarjuntoapp.com.br/ https://www.cuidarjuntoapp.com.br/termos.html "https://www.cuidarjuntoapp.com.br/?a=1#planos"; do echo "$u -> $(curl -s -o /dev/null -m 15 -w '%{http_code} %{redirect_url} cert=%{ssl_verify_result}' "$u" 2>&1)"; done
echo "seguindo: $(curl -sL -o /dev/null -m 20 -w '%{http_code} %{url_effective}' https://www.cuidarjuntoapp.com.br/)"
echo "sem www continua: $(curl -s -o /dev/null -m 15 -w '%{http_code}' https://cuidarjuntoapp.com.br/) app: $(curl -s -o /dev/null -m 15 -w '%{http_code}' https://app.cuidarjuntoapp.com.br/)"
if [ "$1" = "config" ]; then echo "== traefik"; grep -vE 'email|acme\.email' /docker/traefik/docker-compose.yml; echo "== web"; grep -nE 'traefik|networks|server_name|image' /docker/cuidarjunto-web/docker-compose.yml | cut -c1-200; fi
echo FIM-WWW
