#!/bin/sh
Q() { docker exec supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc \"$1\"" 2>&1; }
Q "select tablename||' | '||policyname||' | '||cmd||' | '||coalesce(qual,'')||' | '||coalesce(with_check,'') from pg_policies where schemaname='public' and tablename in ('pacientes','membros_paciente','perfis','assinaturas')"
Q "select proname||': '||pg_get_functiondef(oid) from pg_proc where proname in ('acesso_ativo','is_admin','tem_acesso_pessoal')"
Q "select string_agg(tablename,',') from pg_publication_tables where pubname='supabase_realtime'"
Q "select tgname||' on '||tgrelid::regclass from pg_trigger where not tgisinternal and tgrelid::regclass::text like 'public.%'"
Q "select count(*) from public.pacientes"
Q "select typname||': '||string_agg(enumlabel,',') from pg_enum e join pg_type t on t.oid=e.enumtypid group by typname"
echo FIM-COL
