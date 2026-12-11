#!/bin/sh
# Depois do teste com navegador: limpa as contas de teste, confere o DNS e roda a bateria do servidor.
sh /srv/repo/tools/limpa-fotos-teste.sh
sh /srv/repo/tools/sql.sh /srv/repo/tools/limpa-e2e.sql | grep -E 'DELETE|restam|pacientes'
echo "== DNS"
for t in ns a; do nslookup -type=$t cuidarjuntoapp.com.br 1.1.1.1 2>&1 | grep -iE 'nameserver|Address|name =' | grep -v '1\.1\.1\.1'; done
for h in www app api; do echo "$h: $(nslookup $h.cuidarjuntoapp.com.br 1.1.1.1 2>&1 | grep -iE 'Address|NXDOMAIN|canonical|find' | grep -v '1\.1\.1\.1' | tr '\n' ' ')"; done
echo "== BATERIA DO SERVIDOR"
sh /srv/repo/tools/teste-tudo.sh > /tmp/tudo.txt 2>&1
sh /srv/repo/tools/teste-gratis.sh >> /tmp/tudo.txt 2>&1
echo "linhas OK: $(grep -c '^OK ' /tmp/tudo.txt)"
grep -iE 'FALHA|falhou|linhas com erro|reinicios|sem RLS|backup ok|pulou|^[0-9]+ |^\[|^"|^access|convite_|so_o_dono|limpo|http=|^[0-9]{3}  ' /tmp/tudo.txt
sh /srv/repo/tools/sql.sh /srv/repo/tools/limpa-e2e.sql | grep -E 'restam|pacientes'
echo FIM-POS
