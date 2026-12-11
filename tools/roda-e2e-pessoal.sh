#!/bin/sh
mkdir -p /tmp/e && cp /srv/repo/tools/e2e-pessoal.mjs /tmp/e/ && cd /tmp/e && npm i playwright@1.49.1 >/dev/null 2>&1 && node e2e-pessoal.mjs
