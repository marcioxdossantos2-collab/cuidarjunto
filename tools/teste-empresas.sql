\set ON_ERROR_STOP 0
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''
\set C '''00000000-0000-0000-0000-00000000000c'''
\set D '''00000000-0000-0000-0000-00000000000d'''
\set E '''00000000-0000-0000-0000-00000000000e'''
\pset footer off
\echo '== 1 gestor (Empresas) salva o nome e cria convites'
reset role; set request.jwt.claim.sub = :A; set role authenticated;
select public.empresa_salvar('Casa Bem Viver');
create temp table if not exists cods (k text, c text); grant all on cods to authenticated, anon;
insert into cods select 'sup', public.equipe_criar_convite('supervisor','Bruno');
insert into cods select 'cui', public.equipe_criar_convite('cuidador','Carla');
insert into cods select 'cui2', public.equipe_criar_convite('cuidador',null);
select count(*) as pendentes_3 from public.equipe_convites_pendentes();
\echo '== 2 família (plano Família) NÃO consegue criar convite de equipe (espera erro so_plano_empresas)'
reset role; set request.jwt.claim.sub = :D; set role authenticated;
select public.equipe_criar_convite('cuidador',null);
\echo '== 3 qualquer um vê o convite (nome da empresa, papel, válido)'
reset role; set role anon;
select empresa, convidou, papel, valido from public.equipe_ver_convite((select c from cods where k='sup'));
\echo '== 4 Bruno e Carla aceitam'
reset role; set request.jwt.claim.sub = :B; set role authenticated;
select public.equipe_aceitar((select c from cods where k='sup')) = :A::uuid as bruno_entrou;
reset role; set request.jwt.claim.sub = :C; set role authenticated;
select public.equipe_aceitar((select c from cods where k='cui')) = :A::uuid as carla_entrou;
select count(*) as carla_ve_2_pacientes from public.pacientes;
select public.pode_editar_paciente('10000000-0000-0000-0000-000000000001') as carla_registra;
\echo '== 5 convite usado não serve de novo (espera erro convite_ja_usado)'
reset role; set request.jwt.claim.sub = :E; set role authenticated;
select public.equipe_aceitar((select c from cods where k='sup'));
select count(*) as estranho_ve_0 from public.pacientes;
select count(*) as estranho_ve_0_equipe from public.equipe;
select count(*) as estranho_lista_0 from public.equipe_lista(:A::uuid);
\echo '== 6 paciente novo da empresa: equipe já participa'
reset role; set request.jwt.claim.sub = :A; set role authenticated;
insert into public.pacientes (id,dono_id,nome) values ('10000000-0000-0000-0000-000000000003',:A,'Paciente Três');
reset role; set request.jwt.claim.sub = :C; set role authenticated;
select count(*) as carla_ve_3 from public.pacientes;
\echo '== 7 escalas: supervisor monta, cuidadora vê só a dela, cuidadora não monta'
reset role; set request.jwt.claim.sub = :B; set role authenticated;
insert into public.escalas (dono_id,usuario_id,paciente_id,inicio,fim,obs) values (:A,:C,null,now()-interval '1 hour',now()+interval '11 hours','Plantão dia');
insert into public.escalas (dono_id,usuario_id,paciente_id,inicio,fim) values (:A,:B,'10000000-0000-0000-0000-000000000002',now()+interval '1 day',now()+interval '1 day 12 hours');
select count(*) as sup_ve_2 from public.escalas;
\echo '-- escala para quem não é da equipe (espera erro de política)'
insert into public.escalas (dono_id,usuario_id,inicio,fim) values (:A,:E,now(),now()+interval '2 hours');
\echo '-- escala com paciente de outra conta (espera erro de política)'
insert into public.escalas (dono_id,usuario_id,paciente_id,inicio,fim) values (:A,:C,'10000000-0000-0000-0000-000000000009',now(),now()+interval '2 hours');
reset role; set request.jwt.claim.sub = :C; set role authenticated;
select count(*) as carla_ve_1 from public.escalas;
\echo '-- cuidadora tenta criar escala (espera erro de política)'
insert into public.escalas (dono_id,usuario_id,inicio,fim) values (:A,:C,now(),now()+interval '2 hours');
with x as (delete from public.escalas returning 1) select count(*) as carla_apaga_0 from x;
\echo '== 8 lista da equipe e minhas empresas'
select nome, papel, email is not null as ve_email from public.equipe_lista(:A::uuid);
select empresa, papel, ativa from public.minhas_empresas();
reset role; set request.jwt.claim.sub = :A; set role authenticated;
select nome, papel from public.equipe_lista();
select empresa, papel, ativa from public.minhas_empresas();
\echo '== 9 família não é afetada: minhas_empresas vazia, lista vazia'
reset role; set request.jwt.claim.sub = :D; set role authenticated;
select count(*) as familia_0 from public.minhas_empresas();
select count(*) as familia_lista_0 from public.equipe_lista();
\echo '== 10 gestor troca papel e remove Carla (sai dos pacientes e das escalas futuras)'
reset role; set request.jwt.claim.sub = :A; set role authenticated;
select public.equipe_mudar_papel(:B::uuid,'cuidador');
select public.equipe_remover(:C::uuid);
reset role; set request.jwt.claim.sub = :C; set role authenticated;
select count(*) as carla_ve_0 from public.pacientes;
select count(*) as carla_escalas_0 from public.escalas;
\echo '== 11 Bruno (agora cuidador) não monta escala; sai sozinho da equipe'
reset role; set request.jwt.claim.sub = :B; set role authenticated;
insert into public.escalas (dono_id,usuario_id,inicio,fim) values (:A,:B,now(),now()+interval '2 hours');
select public.equipe_remover(:B::uuid, :A::uuid);
select count(*) as bruno_ve_0 from public.pacientes;
\echo '== 12 plano Empresas vencido: convite não vale e escala não é criada'
reset role; update public.assinaturas set vence_em = now()-interval '30 days' where usuario_id = :A;
select valido as convite_invalido from public.equipe_ver_convite((select c from cods where k='cui2'));
set request.jwt.claim.sub = :A; set role authenticated;
select public.equipe_criar_convite('cuidador',null);
reset role;
