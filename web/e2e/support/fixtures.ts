/**
 * Datos simulados para las pruebas E2E. Siguen la forma de las tablas y vistas de
 * supabase/01_schema.sql, pero no tocan la base real.
 */

export const E2E_PASSWORD = 'clave-e2e';

export const USERS = {
  gerencia: { id: '00000000-0000-4000-8000-000000000001', email: 'gerencia@alphapartners.test', full_name: 'Christian Céspedes', role: 'gerencia' },
  finanzas: { id: '00000000-0000-4000-8000-000000000002', email: 'finanzas@alphapartners.test', full_name: 'Lucía Ramos', role: 'finanzas' },
  residente1: { id: '00000000-0000-4000-8000-000000000003', email: 'residente1@alphapartners.test', full_name: 'Ing. Jorge Huamán', role: 'campo' },
  residente2: { id: '00000000-0000-4000-8000-000000000004', email: 'residente2@alphapartners.test', full_name: 'Ing. Rosa Quispe', role: 'campo' },
} as const;

export type UserKey = keyof typeof USERS;

const NOW = '2026-11-27T12:00:00-05:00';

export const PROFILES = Object.values(USERS).map((u) => ({ ...u, active: true, created_at: NOW }));

const P1 = 'c3f1349e-99ca-5f74-b36f-8d09fa8cf062';
const P2 = '306024dd-e37d-5d18-9b81-6e1d38780ef4';
const I1 = 'bc3170cc-0b95-5626-969f-819ed7bdcd39';
const I2 = 'd139d1d7-d131-5a43-bd27-66cbf9a4ef9f';
const I3 = 'e2b4f6a8-1c3d-5e7f-9a0b-c1d2e3f4a5b6';

export const PROJECTS = [
  {
    id: P1, code: 'AP-2026-014', name: 'Edificio Multifamiliar San Borja', service_line: 'Construcción de viviendas y edificios', typology: 'edificio_multifamiliar',
    client: 'Inversiones Rímac Norte S.A.C.', location: 'San Borja, Lima', status: 'en_ejecucion',
    start_date: '2026-06-01', end_date_planned: '2027-03-31', contract_amount: 1850000, alert_threshold_pct: 5,
    resident_id: USERS.residente1.id, created_by: USERS.finanzas.id, created_at: NOW, updated_at: NOW,
  },
  {
    id: P2, code: 'AP-2026-021', name: 'Remodelación Local Comercial Miraflores', service_line: 'Renovación y remodelación', typology: 'comercial_retail',
    client: 'Boutique Larco E.I.R.L.', location: 'Miraflores, Lima', status: 'en_ejecucion',
    start_date: '2026-09-15', end_date_planned: '2026-12-20', contract_amount: 420000, alert_threshold_pct: 5,
    resident_id: USERS.residente2.id, created_by: USERS.finanzas.id, created_at: NOW, updated_at: NOW,
  },
];

export const PROJECT_FINANCE = [
  {
    id: P1, code: 'AP-2026-014', name: PROJECTS[0].name, service_line: PROJECTS[0].service_line, status: 'en_ejecucion',
    alert_threshold_pct: 5, bac: 1520000, ev: 659680, ac: 663000, committed: 0, physical_pct: 43.4, financial_pct: 43.6,
    deviation_pct: 0.5, pending_updates: 0, overdue_incidents: 0, pending_expenses: 0, last_report_date: '2026-11-26',
    avg_validation_hours: 14, health: 'ok',
  },
  {
    id: P2, code: 'AP-2026-021', name: PROJECTS[1].name, service_line: PROJECTS[1].service_line, status: 'en_ejecucion',
    alert_threshold_pct: 5, bac: 345000, ev: 154560, ac: 172150, committed: 0, physical_pct: 44.8, financial_pct: 49.9,
    deviation_pct: 11.4, pending_updates: 1, overdue_incidents: 0, pending_expenses: 0, last_report_date: '2026-11-26',
    avg_validation_hours: 20, health: 'alerta',
  },
];

export const ITEM_FINANCE = [
  {
    id: I1, project_id: P1, project_code: 'AP-2026-014', code: '02', description: 'Estructuras de concreto armado',
    budget_amount: 610000, progress_pct: 70, ev: 427000, ac: 430000, committed: 0, consumption_pct: 70.5,
    deviation_pct: 0.7, alert: 'ok', unit: 'm3', quantity: 610,
  },
  {
    id: I2, project_id: P2, project_code: 'AP-2026-021', code: '02', description: 'Redistribución con drywall',
    budget_amount: 96000, progress_pct: 80, ev: 76800, ac: 101000, committed: 0, consumption_pct: 105.2,
    deviation_pct: 31.5, alert: 'sobregiro', unit: 'm2', quantity: 640,
  },
];

export const MARGINS = PROJECT_FINANCE.map((p, i) => ({
  id: p.id, code: p.code, name: p.name, contract_amount: PROJECTS[i].contract_amount, bac: p.bac, ev: p.ev, ac: p.ac,
  planned_margin_pct: i === 0 ? 17.8 : 17.9, eac: p.bac * 1.01, projected_margin_pct: i === 0 ? 17.4 : 8.5,
}));

export const DELEGATION = { total_actions: 20, delegated_actions: 14, delegated_pct: 70 };

export const CAMPO_PROJECTS = [
  { id: P1, code: 'AP-2026-014', name: PROJECTS[0].name, location: 'San Borja, Lima', status: 'en_ejecucion', start_date: '2026-06-01', end_date_planned: '2027-03-31' },
];

export const CAMPO_ITEMS = [
  {
    id: I1, project_id: P1, project_code: 'AP-2026-014', project_name: PROJECTS[0].name, code: '02',
    description: 'Estructuras de concreto armado', unit: 'm3', quantity: 610, progress_pct: 70, pending_reports: 0,
    last_report_status: 'validado',
  },
  // Partida global: se reporta en % por hitos (no tiene metrado que medir)
  {
    id: I3, project_id: P1, project_code: 'AP-2026-014', project_name: PROJECTS[0].name, code: '01',
    description: 'Obras provisionales y trabajos preliminares', unit: 'glb', quantity: 1, progress_pct: 100, pending_reports: 0,
    last_report_status: 'validado',
  },
];

export const IDS = { P1, P2, I1, I2, I3 } as const;

export const BUDGET_ITEMS = [
  {
    id: I1, project_id: P1, code: '02', description: 'Estructuras de concreto armado', unit: 'm3', quantity: 610,
    unit_cost: 1000, budget_amount: 610000, progress_pct: 70, executed_qty: 427, assigned_to: USERS.residente1.id, created_at: NOW,
  },
  {
    id: I2, project_id: P2, code: '02', description: 'Redistribución con drywall', unit: 'm2', quantity: 640,
    unit_cost: 150, budget_amount: 96000, progress_pct: 80, executed_qty: 512, assigned_to: USERS.residente2.id, created_at: NOW,
  },
];

/** Partidas en sobregiro: Finanzas no puede aprobar gastos en ellas, solo Gerencia (regla de check_item_budget). */
export const OVER_BUDGET_ITEMS: string[] = [I2];

export function initialExpenses() {
  const base = {
    expense_date: '2026-11-25', category: 'material', supplier_ruc: null, doc_type: 'factura',
    approved_by: null, approved_at: null, rejection_reason: null,
  };
  return [
    // Requerimiento de Campo pendiente: Finanzas lo revisa
    { ...base, id: 'ex-campo-pend', project_id: P1, budget_item_id: I1, supplier: 'Ferretería El Constructor',
      doc_number: 'B001-000456', amount: 1200, status: 'pendiente', registered_by: USERS.residente1.id,
      created_at: '2026-11-26T09:00:00-05:00' },
    // Registrado por Finanzas: Finanzas no puede aprobar lo suyo
    { ...base, id: 'ex-fin-pend', project_id: P1, budget_item_id: I1, supplier: 'Unicon S.A.',
      doc_number: 'F001-009001', amount: 8500, status: 'pendiente', registered_by: USERS.finanzas.id,
      created_at: '2026-11-26T10:00:00-05:00' },
    // Pendiente en partida con sobregiro: solo Gerencia lo aprueba
    { ...base, id: 'ex-sobregiro', project_id: P2, budget_item_id: I2, supplier: 'Perfiles Metálicos Lima',
      doc_number: 'F002-000777', amount: 5600, status: 'pendiente', registered_by: USERS.residente2.id,
      created_at: '2026-11-26T11:00:00-05:00' },
    // Aprobado: se puede anular con motivo
    { ...base, id: 'ex-aprobado', project_id: P1, budget_item_id: I1, supplier: 'Aceros Arequipa',
      doc_number: 'F003-001234', amount: 15000, status: 'aprobado', registered_by: USERS.finanzas.id,
      approved_by: USERS.gerencia.id, approved_at: '2026-11-20T10:00:00-05:00', created_at: '2026-11-20T09:00:00-05:00' },
  ];
}

export function initialFieldUpdates() {
  return [
    {
      id: 'fu-pendiente-1', project_id: P2, budget_item_id: I2, reported_by: USERS.residente2.id, report_date: '2026-11-26',
      progress_pct_reported: 85, executed_qty: 544, crew: 'Cuadrilla Drywall D (5)', incident_type: null,
      notes: 'Tabiques del segundo nivel terminados.', photo_urls: [], status: 'pendiente', validated_by: null,
      validated_at: null, validation_comment: null, created_at: '2026-11-26T18:00:00-05:00',
    },
    {
      id: 'fu-validado-1', project_id: P1, budget_item_id: I1, reported_by: USERS.residente1.id, report_date: '2026-11-24',
      progress_pct_reported: 70, executed_qty: 427, crew: 'Cuadrilla Estructuras A (8)', incident_type: null,
      notes: 'Vaciado de losa 4.º piso completado.', photo_urls: [], status: 'validado', validated_by: USERS.finanzas.id,
      validated_at: '2026-11-25T10:12:00-05:00', validation_comment: 'Coincide con guía de concreto.',
      created_at: '2026-11-24T18:00:00-05:00',
    },
    {
      id: 'fu-observado-1', project_id: P1, budget_item_id: I1, reported_by: USERS.residente1.id, report_date: '2026-11-25',
      progress_pct_reported: 78, executed_qty: 475.8, crew: 'Cuadrilla Estructuras A (8)', incident_type: 'seguridad',
      notes: 'Talud inestable en excavación; se entibó.', photo_urls: [], status: 'observado', validated_by: USERS.finanzas.id,
      validated_at: '2026-11-26T12:00:00-05:00', validation_comment: 'Adjuntar acta de seguridad.',
      created_at: '2026-11-25T18:00:00-05:00',
    },
  ];
}
