-- =============================================================================
-- 07_recalculo_avance_metrado.sql  (04/12/2026)
-- La partida guarda su último metrado ejecutado VALIDADO y el % se recalcula contra el metrado vigente.
-- Ejemplo: 60 m3 validados de 120 m3 = 50 %. Si un adicional lleva la partida a 150 m3 → 40 % automáticamente.
-- Requiere 05_avance_por_metrado.sql. Solo hace falta en una base montada antes de esta fecha.
-- Ejecutar en Supabase → SQL Editor. No borra datos.
-- =============================================================================

alter table public.budget_items
  add column if not exists executed_qty numeric(14,3) check (executed_qty >= 0);

-- Si la partida tiene metrado ejecutado validado, su % siempre es ejecutado / metrado actual.
-- Así, al cambiar el metrado (adicional o deductivo, reimportando el presupuesto) el avance se recalcula solo.
create or replace function public.fn_budget_item_progress() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.executed_qty is not null then
    new.progress_pct := least(100, round(100 * new.executed_qty / new.quantity, 2));
  end if;
  return new;
end $$;
drop trigger if exists trg_budget_item_progress on public.budget_items;
create trigger trg_budget_item_progress before insert or update of quantity, executed_qty on public.budget_items
  for each row execute function public.fn_budget_item_progress();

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
    -- El último reporte validado fija el avance de la partida (en metrado si lo trae; si no, en %)
    update public.budget_items bi
       set executed_qty = last.executed_qty,
           progress_pct = case when last.executed_qty is null then last.progress_pct_reported else bi.progress_pct end
      from (select f.executed_qty, f.progress_pct_reported from public.field_updates f
             where f.budget_item_id = r.budget_item_id and f.status = 'validado'
             order by f.report_date desc, f.validated_at desc limit 1) last
     where bi.id = r.budget_item_id;
  end if;
  return r;
end $$;

-- Carga el metrado validado en las partidas cuyo último reporte validado fue por metrado
-- (el trigger recalcula su % contra el metrado vigente)
update public.budget_items bi
   set executed_qty = last.executed_qty
  from (select distinct on (f.budget_item_id) f.budget_item_id, f.executed_qty
          from public.field_updates f
         where f.status = 'validado'
         order by f.budget_item_id, f.report_date desc, f.validated_at desc) last
 where last.budget_item_id = bi.id and last.executed_qty is not null;

revoke execute on function public.fn_budget_item_progress() from public, anon, authenticated;
