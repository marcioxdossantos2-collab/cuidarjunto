#!/bin/sh
sh /srv/repo/tools/pos-teste.sh
sh /srv/repo/tools/teste-pessoal.sh | grep -vE '^OK '
sh /srv/repo/tools/pos-pessoal.sh
