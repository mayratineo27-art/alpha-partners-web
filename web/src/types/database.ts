/**
 * Tipos alineados 1:1 con supabase/01_schema.sql (Alpha Partners · GP-TI-501).
 * Los nombres de columnas se usan tal como están en la base (snake_case, en inglés).
 * Si Piero genera los tipos con `supabase gen types`, pueden reemplazar este archivo
 * siempre que mantengan estos nombres.
 */

// ---------- Enums ----------
export type UserRole = 'gerencia' | 'finanzas' | 'campo';
export type ProjectStatus = 'planificado' | 'en_ejecucion' | 'paralizado' | 'cerrado';
export type ExpenseCategory =
  | 'material'
  | 'mano_obra'
  | 'subcontrato'
  | 'equipo'
  | 'servicios'
  | 'gastos_generales';
export type ExpenseStatus = 'pendiente' | 'aprobado' | 'rechazado' | 'anulado';
export type FieldStatus = 'pendiente' | 'validado' | 'observado';
export type IncidentType = 'material' | 'clima' | 'seguridad' | 'diseno' | 'otro';
export type DocType = 'factura' | 'boleta' | 'recibo_honorarios' | 'planilla_semanal' | 'otro';

/** Salud del proyecto calculada en v_project_finance */
export type ProjectHealth = 'ok' | 'alerta' | 'pendiente_validacion';
/** Alerta por partida calculada en v_item_finance */
export type ItemAlert = 'ok' | 'preventiva' | 'desviacion' | 'sobregiro';

// ---------- Tablas ----------
export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  email: string;
  active: boolean;
  created_at: string;
}

/** Solo gerencia y finanzas leen esta tabla (RLS). */
export interface Project {
  id: string;
  code: string;
  name: string;
  service_line: string;
  typology: string; // ver utils/catalogs.ts
  client: string;
  location: string | null;
  status: ProjectStatus;
  start_date: string | null;
  end_date_planned: string | null;
  contract_amount: number;
  alert_threshold_pct: number;
  resident_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Partida = actividad de obra. Solo gerencia y finanzas leen esta tabla (RLS). */
export interface BudgetItem {
  id: string;
  project_id: string;
  code: string;
  description: string;
  unit: string;
  quantity: number;
  unit_cost: number;
  budget_amount: number; // columna generada: quantity * unit_cost
  progress_pct: number; // solo avance VALIDADO
  executed_qty: number | null; // último metrado ejecutado validado; el % se recalcula si cambia el metrado
  assigned_to: string | null;
  created_at: string;
}

export interface FieldUpdate {
  id: string;
  project_id: string;
  budget_item_id: string;
  reported_by: string;
  report_date: string;
  progress_pct_reported: number; // acumulado (si hay metrado, lo calcula la base)
  executed_qty: number | null; // metrado ejecutado acumulado, en la unidad de la partida
  crew: string | null;
  incident_type: IncidentType | null;
  notes: string | null;
  photo_urls: string[];
  status: FieldStatus;
  validated_by: string | null;
  validated_at: string | null;
  validation_comment: string | null;
  created_at: string;
}

export interface CostExpense {
  id: string;
  project_id: string;
  budget_item_id: string;
  expense_date: string;
  category: ExpenseCategory;
  supplier: string;
  supplier_ruc: string | null;
  doc_type: DocType;
  doc_number: string;
  amount: number; // sin IGV
  status: ExpenseStatus;
  registered_by: string;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_at: string;
}

/** Solo gerencia (RLS). */
export interface AuditLog {
  id: number;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

// ---------- Vistas ----------
/** v_campo_projects: proyectos asignados, sin montos */
export interface CampoProject {
  id: string;
  code: string;
  name: string;
  location: string | null;
  status: ProjectStatus;
  start_date: string | null;
  end_date_planned: string | null;
}

/** v_campo_items: partidas asignadas, sin montos */
export interface CampoItem {
  id: string;
  project_id: string;
  project_code: string;
  project_name: string;
  code: string;
  description: string;
  unit: string;
  quantity: number;
  progress_pct: number;
  pending_reports: number;
  last_report_status: FieldStatus | null;
}

/** v_item_finance: valor ganado y alerta por partida (gerencia y finanzas) */
export interface ItemFinance {
  id: string;
  project_id: string;
  project_code: string;
  code: string;
  description: string;
  budget_amount: number;
  progress_pct: number;
  ev: number;
  ac: number;
  committed: number;
  consumption_pct: number | null;
  deviation_pct: number | null;
  alert: ItemAlert;
  unit: string;
  quantity: number;
}

/** v_project_finance: tablero por proyecto con los 5 indicadores del informe */
export interface ProjectFinance {
  id: string;
  code: string;
  name: string;
  service_line: string;
  status: ProjectStatus;
  alert_threshold_pct: number;
  bac: number;
  ev: number;
  ac: number;
  committed: number;
  physical_pct: number | null;
  financial_pct: number | null;
  deviation_pct: number | null;
  pending_updates: number;
  overdue_incidents: number;
  pending_expenses: number;
  last_report_date: string | null;
  avg_validation_hours: number | null;
  health: ProjectHealth;
}

/** v_project_margins: solo gerencia */
export interface ProjectMargins {
  id: string;
  code: string;
  name: string;
  contract_amount: number;
  bac: number;
  ev: number;
  ac: number;
  planned_margin_pct: number | null;
  eac: number;
  projected_margin_pct: number | null;
}

/** v_delegation: solo gerencia */
export interface Delegation {
  total_actions: number;
  delegated_actions: number;
  delegated_pct: number | null;
}

// ---------- Entradas de formularios ----------
export interface NewProjectInput {
  code: string;
  name: string;
  service_line: string;
  typology: string;
  client: string;
  location?: string;
  status: ProjectStatus;
  start_date?: string;
  end_date_planned?: string;
  contract_amount: number;
  alert_threshold_pct?: number;
  resident_id?: string | null;
}

export interface NewFieldUpdateInput {
  project_id: string;
  budget_item_id: string;
  progress_pct_reported: number;
  /** Metrado ejecutado acumulado: si viene, la base recalcula el % */
  executed_qty?: number | null;
  crew?: string;
  incident_type?: IncidentType | null;
  notes?: string;
  photo_urls?: string[];
}

export interface NewExpenseInput {
  project_id: string;
  budget_item_id: string;
  expense_date: string;
  category: ExpenseCategory;
  supplier: string;
  supplier_ruc?: string;
  doc_type: DocType;
  doc_number: string;
  amount: number;
  /** Finanzas/Gerencia: 'aprobado' (con comprobante en mano) o 'pendiente'. Campo: siempre 'pendiente'. */
  status: 'aprobado' | 'pendiente';
}

/** Fila que espera la RPC import_budget */
export interface BudgetImportRow {
  code: string;
  description: string;
  unit: string;
  quantity: number;
  unit_cost: number;
}

export interface BudgetImportPreviewRow extends BudgetImportRow {
  rowNumber: number;
  isValid: boolean;
  errors: string[];
}
