import { PHOTO_BUCKET, supabase } from '../lib/supabase';
import type {
  AuditLog,
  BudgetImportRow,
  BudgetItem,
  CampoItem,
  CampoProject,
  CostExpense,
  Delegation,
  ExpenseStatus,
  FieldStatus,
  FieldUpdate,
  ItemFinance,
  NewExpenseInput,
  NewFieldUpdateInput,
  NewProjectInput,
  Profile,
  Project,
  ProjectFinance,
  ProjectMargins,
} from '../types/database';

/**
 * Capa única de acceso a datos. Contrato con el backend (supabase/01_schema.sql):
 *  - Lecturas: tablas con RLS y vistas v_* (los indicadores se calculan en la base, nunca aquí).
 *  - Cambios de estado (validar, aprobar, rechazar, anular, decidir alertas, importar): SIEMPRE por RPC.
 *  - Inserciones directas permitidas: projects (staff), field_updates (campo), cost_expenses.
 */

// ---------- Errores ----------
interface PgError {
  message: string;
  code?: string;
}

/** La petición llegó sin sesión válida (token vencido o borrado): hay que volver a iniciar sesión. */
export class SessionExpiredError extends Error {
  constructor() {
    super('Tu sesión expiró. Vuelve a iniciar sesión.');
    this.name = 'SessionExpiredError';
  }
}

/** Traduce errores de Postgres/PostgREST a mensajes para el usuario. */
function fail(error: PgError | null, fallback = 'No se pudo completar la operación.'): never {
  if (!error) throw new Error(fallback);
  const msg = error.message ?? fallback;
  if (error.code === '42501' && /row-level security/i.test(msg)) {
    throw new Error('No tienes permiso para esta acción con tu rol.');
  }
  // "permission denied for table …": la petición se hizo como anon (sin sesión). Los usuarios
  // autenticados sí tienen permiso sobre las tablas; RLS decide qué filas ven.
  if (error.code === '42501' && /permission denied for (table|view)/i.test(msg)) throw new SessionExpiredError();
  if (error.code === '23505') throw new Error('Ya existe un registro con ese código o comprobante.');
  if (error.code === '23503') throw new Error('La partida o el proyecto seleccionado no es válido.');
  if (error.code === '23514') throw new Error('Datos inválidos: revisa montos, porcentajes y motivos.');
  if (/JWT|session/i.test(msg)) throw new SessionExpiredError();
  // Las RPC ya devuelven mensajes en español (p. ej. "SOBREGIRO: ...")
  throw new Error(msg);
}

/** Error de sobregiro devuelto por check_item_budget */
export function isOverBudgetError(err: unknown): boolean {
  return err instanceof Error && err.message.startsWith('SOBREGIRO');
}

// ---------- Autenticación ----------
export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    throw new Error(
      /invalid/i.test(error.message) ? 'Correo o contraseña incorrectos.' : error.message,
    );
  }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

/**
 * Perfil (rol) del usuario. Con `userId` (el de la sesión) no hace otra llamada a Auth.
 * Devuelve null solo si la consulta funcionó y no hay fila; cualquier otro problema se lanza como error.
 */
export async function getMyProfile(userId?: string): Promise<Profile | null> {
  let id = userId;
  if (!id) {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError) throw new Error(`No se pudo verificar la sesión: ${authError.message}`);
    if (!auth.user) return null;
    id = auth.user.id;
  }
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) fail(error);
  return (data as Profile | null) ?? null;
}

/** Staff ve todos los perfiles; campo solo el suyo (RLS). */
export async function listProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase.from('profiles').select('*').order('full_name');
  if (error) fail(error);
  return (data ?? []) as Profile[];
}

// ---------- Tablero (gerencia y finanzas) ----------
export async function getProjectFinance(): Promise<ProjectFinance[]> {
  const { data, error } = await supabase.from('v_project_finance').select('*').order('code');
  if (error) fail(error);
  return (data ?? []) as ProjectFinance[];
}

export async function getItemFinance(projectId?: string): Promise<ItemFinance[]> {
  let q = supabase.from('v_item_finance').select('*').order('project_code').order('code');
  if (projectId) q = q.eq('project_id', projectId);
  const { data, error } = await q;
  if (error) fail(error);
  return (data ?? []) as ItemFinance[];
}

/** Solo gerencia: la vista devuelve 0 filas para otros roles. */
export async function getProjectMargins(): Promise<ProjectMargins[]> {
  const { data, error } = await supabase.from('v_project_margins').select('*').order('code');
  if (error) fail(error);
  return (data ?? []) as ProjectMargins[];
}

export async function getDelegation(): Promise<Delegation | null> {
  const { data, error } = await supabase.from('v_delegation').select('*').maybeSingle();
  if (error) fail(error);
  return (data as Delegation | null) ?? null;
}

// ---------- Proyectos y partidas ----------
export async function getProjects(): Promise<Project[]> {
  const { data, error } = await supabase.from('projects').select('*').order('code');
  if (error) fail(error);
  return (data ?? []) as Project[];
}

export async function createProject(input: NewProjectInput): Promise<Project> {
  const { data, error } = await supabase.from('projects').insert(input).select().single();
  if (error) fail(error);
  return data as Project;
}

/** Staff edita datos y estado del proyecto. El código no cambia. Queda en auditoría (trigger). */
export async function updateProject(id: string, input: Omit<NewProjectInput, 'code'>): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .update({
      ...input,
      location: input.location ?? null,
      start_date: input.start_date ?? null,
      end_date_planned: input.end_date_planned ?? null,
    })
    .eq('id', id)
    .select()
    .single();
  if (error) fail(error);
  return data as Project;
}

export async function getBudgetItems(projectId: string): Promise<BudgetItem[]> {
  const { data, error } = await supabase
    .from('budget_items')
    .select('*')
    .eq('project_id', projectId)
    .order('code');
  if (error) fail(error);
  return (data ?? []) as BudgetItem[];
}

/** RPC import_budget: el frontend lee el CSV/Excel y envía las filas ya validadas. */
export async function importBudget(
  projectId: string,
  fileName: string,
  items: BudgetImportRow[],
): Promise<number> {
  const { data, error } = await supabase.rpc('import_budget', {
    p_project: projectId,
    p_file_name: fileName,
    p_items: items,
  });
  if (error) fail(error);
  return Number(data ?? 0);
}

// ---------- Vistas de campo (sin montos) ----------
export async function getCampoProjects(): Promise<CampoProject[]> {
  const { data, error } = await supabase.from('v_campo_projects').select('*').order('code');
  if (error) fail(error);
  return (data ?? []) as CampoProject[];
}

export async function getCampoItems(projectId?: string): Promise<CampoItem[]> {
  let q = supabase.from('v_campo_items').select('*').order('project_code').order('code');
  if (projectId) q = q.eq('project_id', projectId);
  const { data, error } = await q;
  if (error) fail(error);
  return (data ?? []) as CampoItem[];
}

// ---------- Reportes de campo ----------
export async function getFieldUpdates(): Promise<FieldUpdate[]> {
  const { data, error } = await supabase
    .from('field_updates')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []) as FieldUpdate[];
}

/** Campo reporta. La base fuerza status='pendiente' y reported_by=auth.uid(). */
export async function createFieldUpdate(input: NewFieldUpdateInput): Promise<void> {
  const { error } = await supabase.from('field_updates').insert({
    ...input,
    photo_urls: input.photo_urls ?? [],
  });
  if (error) fail(error);
}

/** Finanzas o Gerencia. 'observado' exige comentario. */
export async function validateFieldUpdate(
  id: string,
  status: Extract<FieldStatus, 'validado' | 'observado'>,
  comment?: string,
): Promise<void> {
  const { error } = await supabase.rpc('validate_field_update', {
    p_id: id,
    p_status: status,
    p_comment: comment?.trim() || null,
  });
  if (error) fail(error);
}

/** Campo (autor) corrige un reporte observado (en % o, si la partida tiene metrado, en metrado ejecutado). */
export async function resubmitFieldUpdate(
  id: string,
  progress: number,
  notes: string,
  photoUrls: string[] = [],
  executedQty?: number | null,
): Promise<void> {
  const { error } = await supabase.rpc('resubmit_field_update', {
    p_id: id,
    p_progress: progress,
    p_notes: notes,
    p_photo_urls: photoUrls,
    // Partidas con metrado: la base calcula el % a partir del metrado ejecutado
    ...(executedQty != null ? { p_executed_qty: executedQty } : {}),
  });
  if (error) fail(error);
}

/** Sube una foto de obra al bucket privado: <uid>/<timestamp>-<nombre>. Devuelve la ruta. */
export async function uploadFieldPhoto(file: File): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Sesión no válida.');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${auth.user.id}/${Date.now()}-${safeName}`;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) {
    throw new Error(
      /bucket/i.test(error.message)
        ? 'No existe el bucket de fotos en Supabase (pídele a Piero crear "fotos-obra").'
        : `No se pudo subir la foto: ${error.message}`,
    );
  }
  return path;
}

export async function getPhotoUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
}

// ---------- Gastos ----------
export async function getExpenses(): Promise<CostExpense[]> {
  const { data, error } = await supabase
    .from('cost_expenses')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []) as CostExpense[];
}

/** Campo siempre entra como 'pendiente' (lo fuerza la base). Staff puede registrar 'aprobado'. */
export async function createExpense(input: NewExpenseInput): Promise<void> {
  const { error } = await supabase.from('cost_expenses').insert({
    ...input,
    supplier: input.supplier.trim(),
    doc_number: input.doc_number.trim().toUpperCase(),
    supplier_ruc: input.supplier_ruc?.trim() || null,
  });
  if (error) fail(error);
}

export async function reviewExpense(
  id: string,
  status: Extract<ExpenseStatus, 'aprobado' | 'rechazado'>,
  reason?: string,
): Promise<void> {
  const { error } = await supabase.rpc('review_expense', {
    p_id: id,
    p_status: status,
    p_reason: reason?.trim() || null,
  });
  if (error) fail(error);
}

export async function annulExpense(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('annul_expense', { p_id: id, p_reason: reason });
  if (error) fail(error);
}

// ---------- Alertas y auditoría (gerencia) ----------
export async function acknowledgeAlert(projectId: string, decision: string): Promise<void> {
  const { error } = await supabase.rpc('acknowledge_alert', {
    p_project: projectId,
    p_decision: decision,
  });
  if (error) fail(error);
}

export async function getAuditLogs(limit = 500): Promise<AuditLog[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) fail(error);
  return (data ?? []) as AuditLog[];
}
