import type { Page, Route } from '@playwright/test';
import { SERVICE_LINES, TYPOLOGIES } from '../../src/utils/catalogs';
import {
  BUDGET_ITEMS,
  CAMPO_ITEMS,
  CAMPO_PROJECTS,
  DELEGATION,
  E2E_PASSWORD,
  initialExpenses,
  initialFieldUpdates,
  ITEM_FINANCE,
  MARGINS,
  OVER_BUDGET_ITEMS,
  PROFILES,
  PROJECT_FINANCE,
  PROJECTS,
} from './fixtures';

/** Dirección ficticia que usa la app durante las E2E (ver playwright.config.ts). */
export const MOCK_SUPABASE_URL = 'https://e2e.supabase.test';

type Profile = (typeof PROFILES)[number];
type Row = Record<string, unknown>;

export interface RecordedCall {
  method: string;
  path: string;
  body: Row | null;
  user: string;
}

class PgError {
  constructor(
    public status: number,
    public code: string,
    public message: string,
  ) {}
}

const RLS = new PgError(403, '42501', 'new row violates row-level security policy');

/**
 * Simula Supabase (Auth + PostgREST + RPC) dentro del navegador de Playwright.
 *
 * Guarda en memoria lo que la app escribe y aplica, de forma simplificada, las reglas de
 * supabase/01_schema.sql: RLS por rol, Campo siempre registra como 'pendiente', nadie aprueba
 * lo que registró, sobregiro solo lo aprueba Gerencia, motivos obligatorios y auditoría.
 * Devuelve `calls` (todas las escrituras) y `db` (estado actual) para comprobarlos en la prueba.
 */
export async function mockSupabase(page: Page) {
  const calls: RecordedCall[] = [];
  let seq = 0;
  const db = {
    projects: PROJECTS.map((p) => ({ ...p })) as Row[],
    budget_items: BUDGET_ITEMS.map((b) => ({ ...b })) as Row[],
    field_updates: initialFieldUpdates() as Row[],
    cost_expenses: initialExpenses() as Row[],
    audit_logs: [] as Row[],
  };

  const audit = (me: Profile, action: string, entity: string, entityId: unknown, oldData: Row | null, newData: Row | null) => {
    db.audit_logs.unshift({
      id: ++seq,
      actor_id: me.id,
      action,
      entity,
      entity_id: entityId == null ? null : String(entityId),
      old_data: oldData,
      new_data: newData,
      created_at: new Date().toISOString(),
    });
  };

  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-expose-headers': 'content-range',
  };
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const userFromAuth = (header: string | undefined): Profile | undefined => {
    const token = header?.replace(/^Bearer\s+/i, '') ?? '';
    return PROFILES.find((p) => token === `token-${p.id}`);
  };

  const authUser = (p: Profile) => ({
    id: p.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: p.email,
    email_confirmed_at: '2026-11-01T00:00:00Z',
    app_metadata: { provider: 'email' },
    user_metadata: {},
    created_at: '2026-11-01T00:00:00Z',
  });

  const isStaff = (me: Profile) => me.role !== 'campo';
  const isResidente1 = (me: Profile) => me.email === 'residente1@alphapartners.test';

  /** Lo que cada rol puede leer de cada tabla/vista (RLS simplificada). */
  const readable = (table: string, me: Profile): Row[] => {
    const staff = isStaff(me);
    switch (table) {
      case 'profiles':
        return staff ? PROFILES : PROFILES.filter((p) => p.id === me.id);
      case 'projects':
        return staff ? db.projects : [];
      case 'budget_items':
        return staff ? db.budget_items : [];
      case 'v_project_finance':
        return staff ? PROJECT_FINANCE : [];
      case 'v_item_finance':
        return staff ? ITEM_FINANCE : [];
      case 'v_project_margins':
        return me.role === 'gerencia' ? MARGINS : [];
      case 'v_delegation':
        return me.role === 'gerencia' ? [DELEGATION] : [];
      case 'audit_logs':
        return me.role === 'gerencia' ? db.audit_logs : [];
      case 'v_campo_projects':
        return isResidente1(me) ? CAMPO_PROJECTS : [];
      case 'v_campo_items':
        return isResidente1(me) ? CAMPO_ITEMS : [];
      case 'field_updates':
        return staff ? db.field_updates : db.field_updates.filter((f) => f.reported_by === me.id);
      case 'cost_expenses':
        return staff ? db.cost_expenses : db.cost_expenses.filter((e) => e.registered_by === me.id);
      default:
        return [];
    }
  };

  /** Igual que public.progress_from_qty: % a partir del metrado ejecutado (no puede superar el metrado). */
  const progressFromQty = (itemId: unknown, qty: number) => {
    const item = [...db.budget_items, ...CAMPO_ITEMS].find((i) => i.id === itemId) as Row | undefined;
    if (!item) throw new PgError(400, 'P0001', 'La partida no existe');
    const total = Number(item.quantity);
    if (qty < 0 || qty > total) {
      throw new PgError(400, '23514', `El metrado ejecutado (${qty}) debe estar entre 0 y el metrado de la partida (${total} ${item.unit})`);
    }
    return Math.round((10000 * qty) / total) / 100;
  };

  /** CHECK projects_service_line_check / projects_typology_check */
  const checkProject = (body: Row) => {
    const lineOk = body.service_line === undefined || (SERVICE_LINES as readonly unknown[]).includes(body.service_line);
    const typeOk = body.typology === undefined || (TYPOLOGIES as unknown[]).includes(body.typology);
    if (!lineOk || !typeOk) throw new PgError(400, '23514', 'new row for relation "projects" violates check constraint');
  };

  // ---------- Inserciones directas ----------
  const insert = (table: string, body: Row, me: Profile): Row => {
    const now = new Date().toISOString();
    if (table === 'projects') {
      if (!isStaff(me)) throw RLS;
      checkProject(body);
      if (db.projects.some((p) => p.code === body.code)) throw new PgError(409, '23505', 'duplicate key value');
      const row = { id: `p-${++seq}`, alert_threshold_pct: 5, created_by: me.id, created_at: now, updated_at: now, ...body };
      db.projects.push(row);
      audit(me, 'insert', 'projects', row.id, null, row);
      return row;
    }
    if (table === 'field_updates') {
      if (me.role !== 'campo') throw RLS;
      // La base fuerza el autor y el estado inicial
      const row = {
        id: `fu-${++seq}`, executed_qty: null, crew: null, incident_type: null, notes: null, photo_urls: [], validated_by: null,
        validated_at: null, validation_comment: null, report_date: now.slice(0, 10), created_at: now, ...body,
        reported_by: me.id, status: 'pendiente',
      } as Row;
      if (row.executed_qty != null) row.progress_pct_reported = progressFromQty(row.budget_item_id, Number(row.executed_qty));
      db.field_updates.unshift(row);
      audit(me, 'insert', 'field_updates', row.id, null, row);
      return row;
    }
    if (table === 'cost_expenses') {
      const status = me.role === 'campo' ? 'pendiente' : body.status;
      if (status === 'aprobado' && me.role !== 'gerencia' && OVER_BUDGET_ITEMS.includes(String(body.budget_item_id))) {
        throw new PgError(400, 'P0001', 'SOBREGIRO: la partida quedaría sobre su presupuesto. Requiere aprobación de Gerencia.');
      }
      if (db.cost_expenses.some((e) => e.doc_number === body.doc_number && e.supplier_ruc === body.supplier_ruc && e.supplier === body.supplier)) {
        throw new PgError(409, '23505', 'duplicate key value');
      }
      const approved = status === 'aprobado';
      const row = {
        id: `ex-${++seq}`, rejection_reason: null, created_at: now, ...body, status, registered_by: me.id,
        approved_by: approved ? me.id : null, approved_at: approved ? now : null,
      };
      db.cost_expenses.unshift(row);
      audit(me, 'insert', 'cost_expenses', row.id, null, row);
      return row;
    }
    throw RLS;
  };

  /** trg_budget_item_progress: con metrado validado, % = ejecutado / metrado vigente (tope 100). */
  const recalcItem = (item: Row) => {
    if (item.executed_qty != null) {
      item.progress_pct = Math.min(100, Math.round((10000 * Number(item.executed_qty)) / Number(item.quantity)) / 100);
    }
  };

  // ---------- RPC ----------
  const rpc = (fn: string, b: Row, me: Profile): unknown => {
    const update = (table: 'field_updates' | 'cost_expenses', row: Row, changes: Row) => {
      const old = { ...row };
      Object.assign(row, changes);
      audit(me, 'update', table, row.id, old, { ...row });
    };

    switch (fn) {
      case 'validate_field_update': {
        if (!isStaff(me)) throw new PgError(403, '42501', 'Solo Finanzas o Gerencia validan reportes de campo');
        if (b.p_status === 'observado' && !String(b.p_comment ?? '').trim()) {
          throw new PgError(400, '23514', 'violates check constraint');
        }
        const fu = db.field_updates.find((f) => f.id === b.p_id && f.status === 'pendiente');
        if (!fu) throw new PgError(400, 'P0001', 'El reporte no existe o no está pendiente');
        update('field_updates', fu, {
          status: b.p_status, validation_comment: b.p_comment, validated_by: me.id, validated_at: new Date().toISOString(),
        });
        if (b.p_status === 'validado') {
          const item = db.budget_items.find((i) => i.id === fu.budget_item_id);
          const last = db.field_updates
            .filter((f) => f.budget_item_id === fu.budget_item_id && f.status === 'validado')
            .sort((x, y) => String(y.report_date).localeCompare(String(x.report_date)) || String(y.validated_at).localeCompare(String(x.validated_at)))[0];
          if (item && last) {
            item.executed_qty = last.executed_qty ?? null;
            if (last.executed_qty == null) item.progress_pct = last.progress_pct_reported;
            recalcItem(item);
          }
        }
        return null;
      }
      case 'resubmit_field_update': {
        const fu = db.field_updates.find((f) => f.id === b.p_id && f.status === 'observado' && f.reported_by === me.id);
        if (!fu) throw new PgError(400, 'P0001', 'Solo puedes reenviar tus reportes observados');
        const qty = b.p_executed_qty == null ? null : Number(b.p_executed_qty);
        update('field_updates', fu, {
          status: 'pendiente', executed_qty: qty,
          progress_pct_reported: qty == null ? b.p_progress : progressFromQty(fu.budget_item_id, qty), notes: b.p_notes, photo_urls: b.p_photo_urls ?? [],
        });
        return null;
      }
      case 'review_expense': {
        if (!isStaff(me)) throw new PgError(403, '42501', 'Solo Finanzas o Gerencia aprueban gastos');
        if (b.p_status === 'rechazado' && !String(b.p_reason ?? '').trim()) throw new PgError(400, 'P0001', 'Indica el motivo del rechazo');
        const e = db.cost_expenses.find((x) => x.id === b.p_id && x.status === 'pendiente');
        if (!e) throw new PgError(400, 'P0001', 'El gasto no existe o no está pendiente');
        if (e.registered_by === me.id) throw new PgError(400, 'P0001', 'No puedes aprobar un gasto que registraste tú');
        if (b.p_status === 'aprobado' && me.role !== 'gerencia' && OVER_BUDGET_ITEMS.includes(String(e.budget_item_id))) {
          throw new PgError(400, 'P0001', 'SOBREGIRO: la partida quedaría sobre su presupuesto. Requiere aprobación de Gerencia.');
        }
        update('cost_expenses', e, {
          status: b.p_status,
          rejection_reason: b.p_status === 'rechazado' ? b.p_reason : null,
          approved_by: me.id,
          approved_at: new Date().toISOString(),
        });
        if (b.p_status === 'aprobado' && OVER_BUDGET_ITEMS.includes(String(e.budget_item_id))) {
          audit(me, 'approve_over_budget', 'cost_expenses', e.id, null, { ...e });
        }
        return null;
      }
      case 'annul_expense': {
        if (!isStaff(me)) throw new PgError(403, '42501', 'Solo Finanzas o Gerencia anulan gastos');
        if (!String(b.p_reason ?? '').trim()) throw new PgError(400, 'P0001', 'Indica el motivo de la anulación');
        const e = db.cost_expenses.find((x) => x.id === b.p_id && x.status === 'aprobado');
        if (!e) throw new PgError(400, 'P0001', 'Solo se anulan gastos aprobados');
        update('cost_expenses', e, { status: 'anulado', rejection_reason: b.p_reason });
        return null;
      }
      case 'import_budget': {
        if (!isStaff(me)) throw new PgError(403, '42501', 'Solo Finanzas o Gerencia importan presupuestos');
        const items = (b.p_items ?? []) as Row[];
        for (const it of items) {
          const existing = db.budget_items.find((x) => x.project_id === b.p_project && x.code === it.code);
          const values = { ...it, budget_amount: Number(it.quantity) * Number(it.unit_cost) };
          if (existing) {
            Object.assign(existing, values);
            recalcItem(existing); // adicional o deductivo: el % se recalcula con el metrado validado
          }
          else db.budget_items.push({ id: `bi-${++seq}`, project_id: b.p_project, progress_pct: 0, executed_qty: null, assigned_to: null, created_at: new Date().toISOString(), ...values });
        }
        audit(me, 'import_excel', 'budget_items', b.p_project, null, { archivo: b.p_file_name, partidas: items.length });
        return items.length;
      }
      case 'acknowledge_alert': {
        if (me.role !== 'gerencia') throw new PgError(403, '42501', 'Solo Gerencia registra decisiones sobre alertas');
        const kpi = PROJECT_FINANCE.find((p) => p.id === b.p_project);
        audit(me, 'acknowledge_alert', 'projects', b.p_project, null, {
          decision: b.p_decision,
          kpi: { code: kpi?.code, deviation_pct: kpi?.deviation_pct },
        });
        return null;
      }
      default:
        throw new PgError(404, 'PGRST202', `Could not find the function ${fn}`);
    }
  };

  await page.route(`${MOCK_SUPABASE_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });

    const headers = await req.allHeaders();
    let body: Row | null = null;
    try {
      body = req.postData() ? (JSON.parse(req.postData() as string) as Row) : null;
    } catch {
      body = null; // archivos (Storage) no son JSON
    }

    // ---------- Auth ----------
    if (url.pathname === '/auth/v1/token') {
      const p = PROFILES.find((x) => x.email === String(body?.email ?? '').toLowerCase());
      if (!p || body?.password !== E2E_PASSWORD) {
        return json(route, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      }
      return json(route, 200, {
        access_token: `token-${p.id}`,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: `refresh-${p.id}`,
        user: authUser(p),
      });
    }
    if (url.pathname === '/auth/v1/user') {
      const me = userFromAuth(headers.authorization);
      return me ? json(route, 200, authUser(me)) : json(route, 401, { msg: 'invalid JWT' });
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });

    const me = userFromAuth(headers.authorization);
    if (!me) return json(route, 401, { code: 'PGRST301', message: 'JWT expired' });

    // ---------- Storage (fotos de obra) ----------
    if (url.pathname.startsWith('/storage/v1/object/')) {
      const path = url.pathname.replace('/storage/v1/object/', '');
      if (method === 'POST' || method === 'PUT') {
        // Se registra el peso y el tipo del archivo para comprobar la compresión en el navegador
        const file = { size: req.postDataBuffer()?.length ?? 0, contentType: headers['content-type'] ?? '' };
        calls.push({ method, path: `storage/${path}`, body: file, user: me.email });
        return json(route, 200, { Key: path, Id: `obj-${++seq}` });
      }
      return json(route, 200, { signedURL: `/${path}?token=e2e` });
    }

    // ---------- PostgREST ----------

    const rest = url.pathname.replace(/^\/rest\/v1\//, '');
    const wantsObject = (headers.accept ?? '').includes('vnd.pgrst.object');

    if (method !== 'GET') {
      calls.push({ method, path: rest, body, user: me.email });
      try {
        if (rest.startsWith('rpc/')) return json(route, 200, rpc(rest.slice(4), body ?? {}, me));
        if (method === 'PATCH') {
          // Solo projects admite update directo (staff); el resto cambia de estado por RPC
          if (rest !== 'projects' || !isStaff(me)) throw RLS;
          const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
          const row = db.projects.find((p) => p.id === id);
          if (!row) throw new PgError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned');
          checkProject(body ?? {});
          const old = { ...row };
          Object.assign(row, body ?? {}, { updated_at: new Date().toISOString() });
          audit(me, 'update', 'projects', row.id, old, row);
          return json(route, 200, wantsObject ? row : [row]);
        }
        const created = insert(rest, body ?? {}, me);
        return json(route, 201, wantsObject ? created : [created]);
      } catch (err) {
        if (err instanceof PgError) return json(route, err.status, { code: err.code, message: err.message, details: null, hint: null });
        throw err;
      }
    }

    let rows = readable(rest, me);
    for (const [key, value] of url.searchParams) {
      if (value.startsWith('eq.')) rows = rows.filter((r) => String(r[key]) === value.slice(3));
    }
    if (wantsObject) {
      return rows.length === 1
        ? json(route, 200, rows[0])
        : json(route, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' });
    }
    return json(route, 200, rows);
  });

  return { calls, db };
}
