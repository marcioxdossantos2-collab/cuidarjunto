#!/bin/sh
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
Q "select table_name||'.'||string_agg(column_name,',' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name in ('pagamentos','assinaturas','planos','perfis','pacientes','membros_paciente') group by table_name"
Q "select pg_get_function_result(p.oid) from pg_proc p where proname='admin_clientes'"
Q "select codigo||' '||coalesce(preco_mensal::text,'')||' '||coalesce(preco_anual::text,'') from public.planos" 
Q "select * from public.planos limit 5"
docker logs --since 24h supabase-auth 2>&1 | grep -iE '"level":"error"|\berror\b|panic' | cut -c1-300
echo FIM-COL
