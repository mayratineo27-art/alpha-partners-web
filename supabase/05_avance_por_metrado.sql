-- =============================================================================
-- 05_avance_por_metrado.sql  (04/12/2026)
-- El residente reporta el METRADO EJECUTADO acumulado (p. ej., 45 de 120 m3) y la base
-- calcula el % de avance. Las partidas globales (glb) siguen reportándose en %.
-- Solo hace falta en una base montada antes de esta fecha: 01_schema.sql ya lo incluye.
-- Ejecutar en Supabase → SQL Editor. No borra datos: los reportes anteriores quedan con executed_qty = null.
-- =============================================================================

alter table public.field_updates
  add column if not exists executed_qty numeric(14,3) check (executed_qty >= 0);

-- % de avance = metrado ejecutado / metrado de la partida (no puede superar el metrado total)
create or replace function public.progress_from_qty(p_item uuid, p_qty numeric) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare v_qty numeric; v_unit text;
begin
  select quantity, unit into v_qty, v_unit from public.budget_items where id = p_item;
  if v_qty is null then raise exception 'La partida no existe'; end if;
  if p_qty < 0 or p_qty > v_qty then
    raise exception 'El metrado ejecutado (%) debe estar entre 0 y el metrado de la partida (% %)', p_qty, v_qty, v_unit
      using errcode = '23514';
  end if;
  return round(100 * p_qty / v_qty, 2);
end $$;

create or replace function public.fn_field_update_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  new.reported_by := auth.uid();
  new.status := 'pendiente'; new.validated_by := null; new.validated_at := null; new.validation_comment := null;
  select project_id into new.project_id from public.budget_items where id = new.budget_item_id;
  -- Avance por metrado: el % lo calcula la base a partir del metrado ejecutado
  if new.executed_qty is not null then
    new.progress_pct_reported := public.progress_from_qty(new.budget_item_id, new.executed_qty);
  end if;
  return new;
end $$;

-- La firma de la RPC cambia (nuevo parámetro opcional p_executed_qty): se reemplaza la anterior
drop function if exists public.resubmit_field_update(uuid, numeric, text, text[]);
create or replace function public.resubmit_field_update(p_id uuid, p_progress numeric, p_notes text, p_photo_urls text[],
                                                        p_executed_qty numeric default null)
returns public.field_updates language plpgsql security definer set search_path = public as $$
declare r public.field_updates; v_pct numeric := p_progress;
begin
  if p_executed_qty is not null then
    select public.progress_from_qty(f.budget_item_id, p_executed_qty) into v_pct from public.field_updates f where f.id = p_id;
  end if;
  update public.field_updates
     set status = 'pendiente', progress_pct_reported = coalesce(v_pct, p_progress), executed_qty = p_executed_qty, notes = p_notes,
         photo_urls = photo_urls || coalesce(p_photo_urls, '{}'), validated_by = null, validated_at = null
   where id = p_id and reported_by = auth.uid() and status = 'observado'
  returning * into r;
  if not found then raise exception 'Solo puedes reenviar tus reportes observados'; end if;
  return r;
end $$;

-- Finanzas y Gerencia necesitan la unidad y el metrado para revisar el reporte (columnas nuevas al final)
create or replace view public.v_item_finance as
with exp as (
  select budget_item_id,
         sum(amount) filter (where status = 'aprobado')  as ac,
         sum(amount) filter (where status = 'pendiente') as committed
    from public.cost_expenses group by budget_item_id)
select bi.id, bi.project_id, p.code as project_code, bi.code, bi.description,
       bi.budget_amount, bi.progress_pct,
       round(bi.budget_amount * bi.progress_pct / 100, 2) as ev,
       coalesce(e.ac, 0) as ac, coalesce(e.committed, 0) as committed,
       round(100 * coalesce(e.ac, 0) / nullif(bi.budget_amount, 0), 1) as consumption_pct,
       round(100 * (coalesce(e.ac, 0) - bi.budget_amount * bi.progress_pct / 100)
                 / nullif(bi.budget_amount * bi.progress_pct / 100, 0), 1) as deviation_pct,
       case
         when coalesce(e.ac, 0) > bi.budget_amount then 'sobregiro'
         when (coalesce(e.ac, 0) - bi.budget_amount * bi.progress_pct / 100)
              / nullif(bi.budget_amount * bi.progress_pct / 100, 0) * 100 >= p.alert_threshold_pct then 'desviacion'
         when coalesce(e.ac, 0) >= 0.85 * bi.budget_amount and bi.progress_pct < 100 then 'preventiva'
         else 'ok' end as alert,
       bi.unit, bi.quantity
  from public.budget_items bi
  join public.projects p on p.id = bi.project_id
  left join exp e on e.budget_item_id = bi.id
 where public.is_staff();

-- progress_from_qty solo la usan el trigger y la RPC (security definer): no se expone como API
revoke execute on function public.progress_from_qty(uuid, numeric) from public, anon, authenticated;
revoke execute on function public.resubmit_field_update(uuid, numeric, text, text[], numeric) from public, anon;
grant execute on function public.resubmit_field_update(uuid, numeric, text, text[], numeric) to authenticated;
grant select on public.v_item_finance to authenticated;
