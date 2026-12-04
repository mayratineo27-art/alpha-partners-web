-- =============================================================================
-- Alpha Partners Perú S.A.C. — Control financiero y de avance (GP-TI-501)
-- 01_schema.sql  ·  Supabase (PostgreSQL 15+)
-- Entidades: profiles, projects, budget_items, field_updates, cost_expenses, audit_logs
-- Roles: gerencia · finanzas · campo   |   Montos en PEN, SIN IGV
-- Ejecutar en el SQL Editor (como postgres) ANTES de 02_seed.sql
-- =============================================================================

-- 1. TIPOS ---------------------------------------------------------------------
create type public.app_role         as enum ('gerencia', 'finanzas', 'campo');
create type public.project_status   as enum ('planificado', 'en_ejecucion', 'paralizado', 'cerrado');
create type public.expense_category as enum ('material', 'mano_obra', 'subcontrato', 'equipo', 'servicios', 'gastos_generales');
create type public.expense_status   as enum ('pendiente', 'aprobado', 'rechazado', 'anulado');
create type public.field_status     as enum ('pendiente', 'validado', 'observado');
create type public.incident_type    as enum ('material', 'clima', 'seguridad', 'diseno', 'otro');

-- 2. TABLAS --------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null,
  role        public.app_role not null,
  email       text not null unique,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.projects (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,                       -- AP-2026-014
  name                text not null,
  service_line        text not null,                              -- línea de servicio del brochure (8)
  typology            text not null default 'otra',               -- tipo de obra (portafolio del brochure)
  client              text not null,
  location            text,
  status              public.project_status not null default 'planificado',
  start_date          date,
  end_date_planned    date,
  contract_amount     numeric(14,2) not null check (contract_amount >= 0),  -- confidencial
  alert_threshold_pct numeric(5,2)  not null default 5 check (alert_threshold_pct > 0),
  resident_id         uuid references public.profiles (id),
  created_by          uuid references public.profiles (id) default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint projects_service_line_check check (service_line in (
    'Diseño arquitectónico',
    'Construcción de viviendas y edificios',
    'Desarrollo de proyectos emblemáticos',
    'Renovación y remodelación',
    'Consultoría y gestión de proyectos',
    'Construcción de espacios comerciales',
    'Soluciones sostenibles',
    'Servicios postventa')),
  constraint projects_typology_check check (typology in (
    'vivienda_unifamiliar', 'edificio_multifamiliar', 'edificio_mixto', 'casa_campo',
    'comercial_retail', 'oficinas', 'educacion', 'salud',
    'hotel', 'remodelacion_interiores', 'infraestructura_saneamiento', 'urbanizacion',
    'otra'))
);

-- Partida = ACTIVIDAD de obra (se le mide % de avance). El tipo de costo va en cost_expenses.category
create table public.budget_items (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete restrict,
  code           text not null,
  description    text not null,
  unit           text not null,
  quantity       numeric(14,3) not null check (quantity > 0),
  unit_cost      numeric(14,2) not null check (unit_cost >= 0),
  budget_amount  numeric(14,2) generated always as (round(quantity * unit_cost, 2)) stored,
  progress_pct   numeric(5,2) not null default 0 check (progress_pct between 0 and 100), -- solo avance VALIDADO
  executed_qty   numeric(14,3) check (executed_qty >= 0),  -- último metrado ejecutado VALIDADO (null si se reportó en %)
  assigned_to    uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  unique (project_id, code),
  unique (id, project_id)                       -- para FKs compuestas (partida ∈ proyecto)
);

create table public.field_updates (
  id                     uuid primary key default gen_random_uuid(),
  project_id             uuid not null,
  budget_item_id         uuid not null,
  reported_by            uuid not null references public.profiles (id) default auth.uid(),
  report_date            date not null default current_date,
  progress_pct_reported  numeric(5,2) not null check (progress_pct_reported between 0 and 100), -- acumulado
  executed_qty           numeric(14,3) check (executed_qty >= 0), -- metrado ejecutado acumulado (null en partidas globales)
  crew                   text,                  -- cuadrilla (los obreros no tienen usuario)
  incident_type          public.incident_type,
  notes                  text,
  photo_urls             text[] not null default '{}',
  status                 public.field_status not null default 'pendiente',
  validated_by           uuid references public.profiles (id),
  validated_at           timestamptz,
  validation_comment     text,
  created_at             timestamptz not null default now(),
  foreign key (budget_item_id, project_id) references public.budget_items (id, project_id),
  check (status <> 'observado' or validation_comment is not null)
);

create table public.cost_expenses (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null,
  budget_item_id   uuid not null,
  expense_date     date not null,
  category         public.expense_category not null,
  supplier         text not null,
  supplier_ruc     text check (supplier_ruc ~ '^[0-9]{11}$'),
  doc_type         text not null check (doc_type in ('factura', 'boleta', 'recibo_honorarios', 'planilla_semanal', 'otro')),
  doc_number       text not null,
  amount           numeric(14,2) not null check (amount > 0),   -- sin IGV
  status           public.expense_status not null default 'pendiente',
  registered_by    uuid not null references public.profiles (id) default auth.uid(),
  approved_by      uuid references public.profiles (id),
  approved_at      timestamptz,
  rejection_reason text,
  created_at       timestamptz not null default now(),
  foreign key (budget_item_id, project_id) references public.budget_items (id, project_id),
  check (status not in ('rechazado', 'anulado') or rejection_reason is not null)
);
create unique index ux_expense_doc on public.cost_expenses (supplier, doc_number) where status <> 'anulado';

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id),
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

create index ix_items_project    on public.budget_items (project_id);
create index ix_fu_project       on public.field_updates (project_id, status);
create index ix_fu_item          on public.field_updates (budget_item_id, report_date desc);
create index ix_exp_project      on public.cost_expenses (project_id, status);
create index ix_exp_item         on public.cost_expenses (budget_item_id, status);
create index ix_audit_entity     on public.audit_logs (entity, entity_id);

-- 3. HELPERS DE ROL (security definer: leen profiles sin pasar por RLS) ----------
create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() in ('gerencia', 'finanzas'), false)
$$;

create or replace function public.is_assigned_project(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects where id = p_project and resident_id = auth.uid())
      or exists (select 1 from public.budget_items where project_id = p_project and assigned_to = auth.uid())
$$;

create or replace function public.is_assigned_item(p_item uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.budget_items bi join public.projects p on p.id = bi.project_id
    where bi.id = p_item and (bi.assigned_to = auth.uid() or p.resident_id = auth.uid()))
$$;

-- 4. TRIGGERS ------------------------------------------------------------------
-- 4.1 Auditoría genérica (se apaga en el seed con: set local app.seeding = 'on')
create or replace function public.fn_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.seeding', true) = 'on' then return null; end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, old_data, new_data)
  values (auth.uid(), lower(tg_op), tg_table_name,
          case when tg_op = 'DELETE' then old.id else new.id end,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;

create trigger trg_audit_projects     after insert or update or delete on public.projects      for each row execute function public.fn_audit();
create trigger trg_audit_budget_items after insert or update or delete on public.budget_items  for each row execute function public.fn_audit();
create trigger trg_audit_field_upd    after insert or update or delete on public.field_updates for each row execute function public.fn_audit();
create trigger trg_audit_expenses     after insert or update or delete on public.cost_expenses for each row execute function public.fn_audit();
create trigger trg_audit_profiles     after update on public.profiles                         for each row execute function public.fn_audit();

-- 4.2 updated_at
create or replace function public.fn_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger trg_touch_projects before update on public.projects for each row execute function public.fn_touch();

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
create trigger trg_budget_item_progress before insert or update of quantity, executed_qty on public.budget_items
  for each row execute function public.fn_budget_item_progress();

-- 4.3 Regla de sobregiro: Finanzas no puede aprobar un gasto que deje la partida por encima de su presupuesto
create or replace function public.check_item_budget(p_item uuid, p_amount numeric, p_exclude uuid default null)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_budget numeric; v_spent numeric;
begin
  if public.current_app_role() = 'gerencia' then return; end if;
  select budget_amount into v_budget from public.budget_items where id = p_item;
  select coalesce(sum(amount), 0) into v_spent from public.cost_expenses
   where budget_item_id = p_item and status = 'aprobado' and id is distinct from p_exclude;
  if v_spent + p_amount > v_budget then
    raise exception 'SOBREGIRO: la partida quedaría en S/ % de S/ %. Requiere aprobación de Gerencia.',
      v_spent + p_amount, v_budget using errcode = 'P0001';
  end if;
end $$;

-- 4.4 Normaliza inserciones hechas por usuarios (no aplica al seed: auth.uid() es null en el SQL Editor)
create or replace function public.fn_expense_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role public.app_role := public.current_app_role();
begin
  if auth.uid() is null then return new; end if;
  new.registered_by := auth.uid();
  if v_role = 'campo' then                         -- campo solo registra requerimientos pendientes
    new.status := 'pendiente'; new.approved_by := null; new.approved_at := null;
  elsif new.status = 'aprobado' then               -- finanzas/gerencia con comprobante en mano
    perform public.check_item_budget(new.budget_item_id, new.amount);
    new.approved_by := auth.uid(); new.approved_at := now();
  elsif new.status <> 'pendiente' then
    raise exception 'Estado inicial inválido: %', new.status;
  end if;
  return new;
end $$;
create trigger trg_expense_before_insert before insert on public.cost_expenses
  for each row execute function public.fn_expense_before_insert();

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
create trigger trg_field_update_before_insert before insert on public.field_updates
  for each row execute function public.fn_field_update_before_insert();

-- 5. RLS -----------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.projects      enable row level security;
alter table public.budget_items  enable row level security;
alter table public.field_updates enable row level security;
alter table public.cost_expenses enable row level security;
alter table public.audit_logs    enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_update on public.profiles for update to authenticated
  using (public.current_app_role() = 'gerencia') with check (public.current_app_role() = 'gerencia');

-- Campo NO lee projects ni budget_items directo (tienen montos): usa v_campo_projects / v_campo_items
create policy projects_staff_select on public.projects for select to authenticated using (public.is_staff());
create policy projects_staff_insert on public.projects for insert to authenticated with check (public.is_staff());
create policy projects_staff_update on public.projects for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy items_staff_select on public.budget_items for select to authenticated using (public.is_staff());
create policy items_staff_insert on public.budget_items for insert to authenticated with check (public.is_staff());
create policy items_staff_update on public.budget_items for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy fu_select on public.field_updates for select to authenticated
  using (public.is_staff() or reported_by = auth.uid() or public.is_assigned_project(project_id));
create policy fu_insert_campo on public.field_updates for insert to authenticated
  with check (public.current_app_role() = 'campo' and public.is_assigned_item(budget_item_id) and status = 'pendiente');
-- Sin UPDATE/DELETE: los cambios de estado van por RPC (validate_field_update / resubmit_field_update)

create policy exp_select on public.cost_expenses for select to authenticated
  using (public.is_staff() or registered_by = auth.uid());
create policy exp_insert on public.cost_expenses for insert to authenticated
  with check (public.is_staff()
           or (public.current_app_role() = 'campo' and public.is_assigned_project(project_id) and status = 'pendiente'));
-- Sin UPDATE/DELETE: aprobar, rechazar o anular va por RPC (nunca se borra un gasto)

create policy audit_select on public.audit_logs for select to authenticated
  using (public.current_app_role() = 'gerencia');
-- Sin INSERT: solo escriben los triggers y las RPC

-- 6. RPC (llamar con supabase.rpc('nombre', {...})) ------------------------------
-- 6.1 Finanzas importa el presupuesto desde Excel (el frontend lee el .xlsx con SheetJS y envía JSON)
--     p_items = [{"code":"01","description":"...","unit":"m3","quantity":610,"unit_cost":1000}, ...]
create or replace function public.import_budget(p_project uuid, p_file_name text, p_items jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer; v_resident uuid;
begin
  if not public.is_staff() then raise exception 'Solo Finanzas o Gerencia importan presupuestos' using errcode = '42501'; end if;
  select resident_id into v_resident from public.projects where id = p_project;
  if not found then raise exception 'Proyecto no existe'; end if;
  insert into public.budget_items (project_id, code, description, unit, quantity, unit_cost, assigned_to)
  select p_project, x.code, x.description, x.unit, x.quantity, x.unit_cost, v_resident
    from jsonb_to_recordset(p_items) as x(code text, description text, unit text, quantity numeric, unit_cost numeric)
  on conflict (project_id, code) do update
    set description = excluded.description, unit = excluded.unit,
        quantity = excluded.quantity, unit_cost = excluded.unit_cost;
  get diagnostics v_n = row_count;
  insert into public.audit_logs (actor_id, action, entity, entity_id, new_data)
  values (auth.uid(), 'import_excel', 'budget_items', p_project,
          jsonb_build_object('archivo', p_file_name, 'partidas', v_n));
  return v_n;
end $$;

-- 6.2 Finanzas valida u observa un reporte de campo; el avance validado actualiza la partida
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

-- 6.3 Campo corrige un reporte observado y lo reenvía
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

-- 6.4 Aprobar / rechazar un gasto pendiente (quien lo registró no puede aprobarlo)
create or replace function public.review_expense(p_id uuid, p_status public.expense_status, p_reason text default null)
returns public.cost_expenses language plpgsql security definer set search_path = public as $$
declare e public.cost_expenses;
begin
  if not public.is_staff() then raise exception 'Solo Finanzas o Gerencia aprueban gastos' using errcode = '42501'; end if;
  if p_status not in ('aprobado', 'rechazado') then raise exception 'Estado no permitido: %', p_status; end if;
  if p_status = 'rechazado' and coalesce(trim(p_reason), '') = '' then raise exception 'Indica el motivo del rechazo'; end if;
  select * into e from public.cost_expenses where id = p_id and status = 'pendiente' for update;
  if not found then raise exception 'El gasto no existe o no está pendiente'; end if;
  if e.registered_by = auth.uid() then raise exception 'No puedes aprobar un gasto que registraste tú'; end if;
  if p_status = 'aprobado' then perform public.check_item_budget(e.budget_item_id, e.amount, e.id); end if;
  update public.cost_expenses
     set status = p_status, approved_by = auth.uid(), approved_at = now(), rejection_reason = p_reason
   where id = p_id returning * into e;
  return e;
end $$;

-- 6.5 Anular un gasto aprobado (en vez de borrarlo)
create or replace function public.annul_expense(p_id uuid, p_reason text)
returns public.cost_expenses language plpgsql security definer set search_path = public as $$
declare e public.cost_expenses;
begin
  if not public.is_staff() then raise exception 'Solo Finanzas o Gerencia anulan gastos' using errcode = '42501'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Indica el motivo de la anulación'; end if;
  update public.cost_expenses set status = 'anulado', rejection_reason = p_reason
   where id = p_id and status = 'aprobado' returning * into e;
  if not found then raise exception 'Solo se anulan gastos aprobados'; end if;
  return e;
end $$;

-- 6.6 Gerencia registra su decisión ante una alerta (queda en auditoría con la foto de los KPI)
create or replace function public.acknowledge_alert(p_project uuid, p_decision text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_kpi jsonb;
begin
  if public.current_app_role() is distinct from 'gerencia' then
    raise exception 'Solo Gerencia registra decisiones sobre alertas' using errcode = '42501'; end if;
  select to_jsonb(k) into v_kpi from public.v_project_finance k where k.id = p_project;
  insert into public.audit_logs (actor_id, action, entity, entity_id, new_data)
  values (auth.uid(), 'acknowledge_alert', 'projects', p_project,
          jsonb_build_object('decision', p_decision, 'kpi', v_kpi))
  returning id into v_id;
  return v_id;
end $$;

-- 7. VISTAS (corren con permisos del dueño y filtran por rol en el WHERE) ---------
-- 7.1 Campo: sus proyectos y partidas, SIN montos
create view public.v_campo_projects as
select p.id, p.code, p.name, p.location, p.status, p.start_date, p.end_date_planned
  from public.projects p
 where p.status <> 'cerrado' and (public.is_staff() or public.is_assigned_project(p.id));

create view public.v_campo_items as
select bi.id, bi.project_id, p.code as project_code, p.name as project_name,
       bi.code, bi.description, bi.unit, bi.quantity, bi.progress_pct,
       (select count(*) from public.field_updates f where f.budget_item_id = bi.id and f.status = 'pendiente') as pending_reports,
       (select f.status from public.field_updates f where f.budget_item_id = bi.id order by f.created_at desc limit 1) as last_report_status
  from public.budget_items bi join public.projects p on p.id = bi.project_id
 where p.status <> 'cerrado'
   and (public.is_staff() or bi.assigned_to = auth.uid() or p.resident_id = auth.uid());

-- 7.2 Finanzas y Gerencia: valor ganado, desviación y salud por partida
create view public.v_item_finance as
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

-- 7.3 Finanzas y Gerencia: tablero por proyecto (los 5 indicadores del informe, sin márgenes)
create view public.v_project_finance as
with items as (
  select project_id, sum(budget_amount) as bac, sum(budget_amount * progress_pct / 100) as ev
    from public.budget_items group by project_id),
exp as (
  select project_id,
         sum(amount) filter (where status = 'aprobado')  as ac,
         sum(amount) filter (where status = 'pendiente') as committed,
         count(*)    filter (where status = 'pendiente') as pending_expenses
    from public.cost_expenses group by project_id),
fu as (
  select project_id,
         count(*) filter (where status = 'pendiente') as pending_updates,
         count(*) filter (where status = 'pendiente' and created_at < now() - interval '48 hours') as stale_updates,
         count(*) filter (where incident_type is not null and status <> 'validado'
                            and created_at < now() - interval '48 hours') as overdue_incidents,
         max(report_date) as last_report_date,
         round(avg(extract(epoch from validated_at - created_at) / 3600)
               filter (where status = 'validado')::numeric, 1) as avg_validation_hours
    from public.field_updates group by project_id)
select p.id, p.code, p.name, p.service_line, p.status, p.alert_threshold_pct,
       coalesce(i.bac, 0) as bac, round(coalesce(i.ev, 0), 2) as ev,
       coalesce(e.ac, 0) as ac, coalesce(e.committed, 0) as committed,
       round(100 * coalesce(i.ev, 0) / nullif(i.bac, 0), 1) as physical_pct,
       round(100 * coalesce(e.ac, 0) / nullif(i.bac, 0), 1) as financial_pct,
       round(100 * (coalesce(e.ac, 0) - i.ev) / nullif(i.ev, 0), 1) as deviation_pct,
       coalesce(f.pending_updates, 0) as pending_updates,
       coalesce(f.overdue_incidents, 0) as overdue_incidents,
       coalesce(e.pending_expenses, 0) as pending_expenses,
       f.last_report_date, f.avg_validation_hours,
       case
         when coalesce(f.stale_updates, 0) > 0 then 'pendiente_validacion'   -- no alertar con datos atrasados
         when 100 * (coalesce(e.ac, 0) - i.ev) / nullif(i.ev, 0) >= p.alert_threshold_pct then 'alerta'
         else 'ok' end as health
  from public.projects p
  left join items i on i.project_id = p.id
  left join exp   e on e.project_id = p.id
  left join fu    f on f.project_id = p.id
 where public.is_staff();

-- 7.4 Solo Gerencia: márgenes
create view public.v_project_margins as
select k.id, k.code, k.name, p.contract_amount, k.bac, k.ev, k.ac,
       round(100 * (p.contract_amount - k.bac) / nullif(p.contract_amount, 0), 1) as planned_margin_pct,
       round(case when k.ev > 0 then k.bac * k.ac / k.ev else k.bac end, 0) as eac,
       round(100 * (p.contract_amount - case when k.ev > 0 then k.bac * k.ac / k.ev else k.bac end)
                 / nullif(p.contract_amount, 0), 1) as projected_margin_pct
  from public.v_project_finance k join public.projects p on p.id = k.id
 where public.current_app_role() = 'gerencia';

-- 7.5 Solo Gerencia: indicador "actividades delegadas"
create view public.v_delegation as
with acts as (
  select reported_by as actor from public.field_updates
  union all select validated_by  from public.field_updates where validated_by is not null
  union all select registered_by from public.cost_expenses
  union all select approved_by   from public.cost_expenses where approved_by is not null and approved_by <> registered_by
  union all select actor_id      from public.audit_logs where action in ('import_excel', 'acknowledge_alert'))
select count(*) as total_actions,
       count(*) filter (where pr.role <> 'gerencia') as delegated_actions,
       round(100.0 * count(*) filter (where pr.role <> 'gerencia') / nullif(count(*), 0), 1) as delegated_pct
  from acts a join public.profiles pr on pr.id = a.actor
 where public.current_app_role() = 'gerencia';

-- 8. PERMISOS ------------------------------------------------------------------
revoke all on all tables in schema public from anon;
grant select on public.v_campo_projects, public.v_campo_items, public.v_item_finance,
                public.v_project_finance, public.v_project_margins, public.v_delegation to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- progress_from_qty solo la usan el trigger y la RPC (security definer): no se expone como API
revoke execute on function public.progress_from_qty(uuid, numeric) from authenticated;
