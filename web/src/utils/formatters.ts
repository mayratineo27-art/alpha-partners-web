import type {
  DocType,
  ExpenseCategory,
  ExpenseStatus,
  FieldStatus,
  IncidentType,
  ItemAlert,
  ProjectHealth,
  ProjectStatus,
  UserRole,
} from '../types/database';

// Solo formato y etiquetas. Ningún indicador (desviación, margen, valor ganado) se calcula aquí:
// vienen calculados desde las vistas v_* de Supabase.

export function formatPEN(amount: number | null | undefined): string {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(Number(amount ?? 0))
    .replace('PEN', 'S/')
    .trim();
}

export function formatNumber(value: number | null | undefined, decimals = 2): string {
  return new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value ?? 0));
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(decimals)}%`;
}

/** Porcentaje con signo (+/−), para desviaciones */
export function formatSignedPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  return `${n > 0 ? '+' : ''}${n.toFixed(decimals)}%`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Fechas tipo DATE ('2026-11-27') sin desfase de zona horaria */
export function formatDateShort(value: string | null | undefined): string {
  if (!value) return '—';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function todayISO(): string {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'gerencia':
      return 'Gerencia General';
    case 'finanzas':
      return 'Finanzas';
    case 'campo':
      return 'Residente de Campo';
  }
}

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  planificado: 'Planificado',
  en_ejecucion: 'En ejecución',
  paralizado: 'Paralizado',
  cerrado: 'Cerrado',
};

export const HEALTH_LABEL: Record<ProjectHealth, string> = {
  ok: 'En control',
  alerta: 'Alerta de desviación',
  pendiente_validacion: 'Pendiente de validación',
};

export const ITEM_ALERT_LABEL: Record<ItemAlert, string> = {
  ok: 'En control',
  preventiva: 'Preventiva (consumo ≥ 85 %)',
  desviacion: 'Desviación ≥ umbral',
  sobregiro: 'Sobregiro',
};

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  material: 'Material',
  mano_obra: 'Mano de obra',
  subcontrato: 'Subcontrato',
  equipo: 'Equipo',
  servicios: 'Servicios',
  gastos_generales: 'Gastos generales',
};

export const EXPENSE_STATUS_LABEL: Record<ExpenseStatus, string> = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
  anulado: 'Anulado',
};

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  factura: 'Factura',
  boleta: 'Boleta',
  recibo_honorarios: 'Recibo por honorarios',
  planilla_semanal: 'Planilla semanal',
  otro: 'Otro',
};

export const FIELD_STATUS_LABEL: Record<FieldStatus, string> = {
  pendiente: 'Pendiente',
  validado: 'Validado',
  observado: 'Observado',
};

export const INCIDENT_LABEL: Record<IncidentType, string> = {
  material: 'Material',
  clima: 'Clima',
  seguridad: 'Seguridad',
  diseno: 'Diseño / planos',
  otro: 'Otro',
};

/** Clases de color por estado (Tailwind) */
export function healthClass(h: ProjectHealth): string {
  return h === 'alerta' ? 'text-red-700' : h === 'pendiente_validacion' ? 'text-amber-700' : 'text-emerald-700';
}

export function itemAlertClass(a: ItemAlert): string {
  return a === 'sobregiro' || a === 'desviacion'
    ? 'text-red-700'
    : a === 'preventiva'
      ? 'text-amber-700'
      : 'text-emerald-700';
}
