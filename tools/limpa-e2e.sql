delete from public.pacientes where dono_id in (select id from auth.users where email like 'teste-e2e-%');
delete from auth.users where email like 'teste-e2e-%';
delete from public.acesso_pessoal where email like 'teste-e2e-%';
delete from public.emails_enviados where para like '%@exemplo.com' and tipo like 'pessoal_%';
select 'restam contas de teste: '||count(*) from auth.users where email like 'teste-%';
select 'pacientes: '||count(*)||' | usuarios: '||(select count(*) from auth.users) from public.pacientes;
