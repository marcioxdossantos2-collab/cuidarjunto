-- Antes do teste com navegador do Meus Remédios: libera o acesso da conta de teste.
delete from auth.users where email = 'teste-e2e-mr@exemplo.com';
delete from public.acesso_pessoal where email like 'teste-e2e-%';
insert into public.acesso_pessoal (email, nome, liberado_por) select 'teste-e2e-mr@exemplo.com', 'Teste navegador', id from public.perfis where is_admin limit 1;
select 'PREP OK';
