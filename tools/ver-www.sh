#!/bin/sh
echo "== DNS do www"
for s in 1.1.1.1 8.8.8.8; do echo "$s: $(nslookup www.cuidarjuntoapp.com.br $s 2>&1 | grep -iE 'Address|NXDOMAIN|canonical|find' | grep -v "$s" | tr '\n' ' ')"; done
echo "== resposta"
for u in http://www.cuidarjuntoapp.com.br/ https://www.cuidarjuntoapp.com.br/ https://www.cuidarjuntoapp.com.br/termos.html; do echo "$u -> $(wget -S --spider --max-redirect=0 -T 10 "$u" 2>&1 | grep -iE 'HTTP/|Location|certificate|unable|bad address' | tr '\n' ' ' | cut -c1-200)"; done
if [ "$1" = "config" ]; then echo "== traefik"; grep -vE 'email|acme\.email' /docker/traefik/docker-compose.yml; echo "== web"; grep -nE 'traefik|networks|server_name|image' /docker/cuidarjunto-web/docker-compose.yml | cut -c1-200; fi
echo FIM-WWW
