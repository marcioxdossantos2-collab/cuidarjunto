#!/bin/sh
echo "######## SAUDE"; sh /srv/repo/tools/saude.sh 2>&1 | grep -vE '^(TYPE|Images|Containers|Local|Build)'
echo "######## SERVIDOR"; (cd /opt/supabase/repo/docker && sh /srv/repo/tools/teste-servidor.sh) 2>&1
echo "######## FAMILIA"; sh /srv/repo/tools/teste-familia.sh 2>&1
echo "######## ADMIN"; sh /srv/repo/tools/teste-admin.sh 2>&1
echo "######## ROTINA E BACKUP"; docker logs --tail 3 cuidarjunto-rotina-rotina-1 2>&1; docker logs --tail 2 cuidarjunto-backup-backup-1 2>&1
echo "######## FIM-TUDO"
