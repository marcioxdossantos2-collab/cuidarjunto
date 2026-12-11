select tipo||' | '||coalesce(detalhe,'')||' | '||to_char(criado_em,'DD/MM HH24:MI') from public.eventos_sistema order by id desc limit 5;
select 'auth erros: '||count(*) from auth.audit_log_entries where created_at > now() - interval '1 day';
