#!/bin/sh
# Só lê: quantas assinaturas, quantas ligadas ao Asaas e uma impressão digital de todas (para conferir que nada mudou).
echo "== assinaturas (total | ligadas ao Asaas | impressao):"
echo "select count(*), count(asaas_subscription_id), md5(string_agg(id::text||plano||status||coalesce(vence_em::text,'')||coalesce(asaas_subscription_id,''),',' order by id)) from assinaturas" \
 | docker exec -i supabase-db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -At -h 127.0.0.1 -U supabase_admin -d postgres'
