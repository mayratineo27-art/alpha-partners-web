-- =============================================================================
-- 04_gerencia_valida_avance.sql  (04/12/2026)
-- Gerencia también puede validar u observar reportes de campo (RF-06:
-- "Permitir a Finanzas/Gerencia validar u observar los reportes diarios").
-- Solo hace falta en una base montada antes de esta fecha: 01_schema.sql ya lo incluye.
-- Ejecutar en Supabase → SQL Editor. No borra ni modifica datos.
-- =============================================================================

create or replace function public.validate_field_update(p_id uuid, p_status public.field_status, p_comment text default null)
returns public.field_updates language plpgsql security definer set search_path = public as $$
declare r public.field_updates;
begin
  if public.current_app_role() not in ('finanzas', 'gerencia') then
    raise exception 'Solo Finanzas o Gerencia validan reportes de campo' using errcode = '42501'; end if;
  if p_status not in ('validado', 'observado') then raise exception 'Estado no permitido: %', p_status; end if;
  update public.field_updates
     set status = p_status, validated_by = auth.uid(), validated_at = now(), validation_comment = p_comment
   where id = p_id and status = 'pendiente'
  returning * into r;
  if not found then raise exception 'El reporte no existe o no está pendiente'; end if;
  if p_status = 'validado' then
    update public.budget_items bi set progress_pct = (
      select f.progress_pct_reported from public.field_updates f
       where f.budget_item_id = r.budget_item_id and f.status = 'validado'
       order by f.report_date desc, f.validated_at desc limit 1)
    where bi.id = r.budget_item_id;
  end if;
  return r;
end $$;

revoke execute on function public.validate_field_update(uuid, public.field_status, text) from public, anon;
grant execute on function public.validate_field_update(uuid, public.field_status, text) to authenticated;
