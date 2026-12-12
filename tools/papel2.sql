-- Cuidar Junto: o responsável troca o papel de quem já participa, sem precisar remover e convidar de novo.
begin;
create or replace function public.mudar_papel(pid uuid, p_usuario uuid, p_papel text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.papel_em(pid) is distinct from 'dono' then raise exception 'so_o_dono_muda'; end if;
  if p_papel not in ('cuidador','leitura','paciente') then raise exception 'papel_invalido'; end if;
  update public.membros_paciente set papel = p_papel where paciente_id = pid and usuario_id = p_usuario and papel <> 'dono';
end $$;
-- O responsável exclui um paciente dele (as pessoas e os convites saem junto, por cascata).
create or replace function public.excluir_paciente(pid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.pacientes where id = pid and dono_id = auth.uid()) then raise exception 'so_o_dono_exclui'; end if;
  delete from public.pacientes where id = pid and dono_id = auth.uid();
end $$;
-- e pode apagar as fotos desse paciente antes de excluir
drop policy if exists fotos_apagar on storage.objects;
create policy fotos_apagar on storage.objects for delete to authenticated using (bucket_id = 'fotos' and exists (select 1 from public.pacientes p where p.id = public.paciente_da_foto(name) and p.dono_id = auth.uid()));
revoke all on function public.excluir_paciente(uuid) from public, anon;
grant execute on function public.excluir_paciente(uuid) to authenticated;
revoke all on function public.mudar_papel(uuid, uuid, text) from public, anon;
grant execute on function public.mudar_papel(uuid, uuid, text) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'PAPEL2 OK';
