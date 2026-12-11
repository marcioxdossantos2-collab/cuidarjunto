begin;
alter table public.membros_paciente drop constraint if exists membros_paciente_papel_check;
commit;
select 'FAMILIA2 OK';
