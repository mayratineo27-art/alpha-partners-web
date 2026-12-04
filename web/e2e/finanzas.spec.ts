import { expect, test, type Page } from '@playwright/test';
import { IDS, USERS } from './support/fixtures';
import { field, goTo, login, setup } from './support/helpers';

/**
 * Finanzas: crea proyectos, importa presupuestos, registra y revisa gastos, valida u observa reportes de campo.
 * Cada prueba llena los campos del formulario como lo haría la persona.
 */

let calls: Awaited<ReturnType<typeof setup>>['calls'];

test.beforeEach(async ({ page }) => {
  ({ calls } = await setup(page));
  await login(page, 'finanzas');
  await expect(page.getByRole('heading', { name: 'Resumen Operativo' })).toBeVisible();
});

const writes = (path: string) => calls.filter((c) => c.path === path);

// ---------------- Proyectos ----------------
test.describe('Proyectos y Partidas', () => {
  test.beforeEach(async ({ page }) => {
    await goTo(page, 'Proyectos y Partidas');
    await expect(page.getByRole('heading', { name: 'Proyectos y Partidas', level: 2 })).toBeVisible();
  });

  test('crea un proyecto llenando todos los campos', async ({ page }) => {
    await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
    const modal = page.locator('form', { has: page.getByRole('heading', { name: 'Nuevo proyecto' }) });

    // Sin datos obligatorios no se envía
    await modal.getByRole('button', { name: 'Crear proyecto' }).click();
    await expect(modal.getByText('Completa código, nombre, cliente, línea de servicio y tipología.')).toBeVisible();
    expect(writes('projects')).toHaveLength(0);

    await field(modal, 'Código *').fill('ap-2026-030');
    await field(modal, 'Estado').selectOption('en_ejecucion');
    await field(modal, 'Nombre del proyecto *').fill('Casa de Campo Cieneguilla');
    // Lista cerrada: las 8 líneas del brochure
    await expect(field(modal, 'Línea de servicio *').locator('option')).toHaveCount(8);
    await field(modal, 'Línea de servicio *').selectOption('Construcción de viviendas y edificios');
    await field(modal, 'Tipología de obra *').selectOption('casa_campo');
    await field(modal, 'Cliente *').fill('Familia Torres');
    await field(modal, 'Ubicación').fill('Cieneguilla, Lima');
    await field(modal, 'Inicio').fill('2027-01-15');
    await field(modal, 'Fin planificado').fill('2027-08-30');
    await field(modal, 'Monto del contrato (S/ sin IGV) *').fill('560000');
    await field(modal, 'Umbral de alerta (%)').fill('7.5');
    await field(modal, 'Residente de obra').selectOption(USERS.residente2.id);
    await modal.getByRole('button', { name: 'Crear proyecto' }).click();

    await expect(page.getByText('Proyecto AP-2026-030 creado. Ahora importa su presupuesto.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Casa de Campo Cieneguilla' }).first()).toBeVisible();
    expect(writes('projects')[0].body).toEqual({
      code: 'AP-2026-030',
      name: 'Casa de Campo Cieneguilla',
      service_line: 'Construcción de viviendas y edificios',
      typology: 'casa_campo',
      client: 'Familia Torres',
      location: 'Cieneguilla, Lima',
      status: 'en_ejecucion',
      start_date: '2027-01-15',
      end_date_planned: '2027-08-30',
      contract_amount: 560000,
      alert_threshold_pct: 7.5,
      resident_id: USERS.residente2.id,
    });
  });

  test('no permite un código de proyecto repetido', async ({ page }) => {
    await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
    const modal = page.locator('form', { has: page.getByRole('heading', { name: 'Nuevo proyecto' }) });
    await field(modal, 'Código *').fill('AP-2026-014');
    await field(modal, 'Nombre del proyecto *').fill('Duplicado');
    await field(modal, 'Cliente *').fill('Cliente X');
    await field(modal, 'Monto del contrato (S/ sin IGV) *').fill('1000');
    await field(modal, 'Tipología de obra *').selectOption('otra');
    await modal.getByRole('button', { name: 'Crear proyecto' }).click();
    await expect(modal.getByText('Ya existe un registro con ese código o comprobante.')).toBeVisible();
  });

  test('importa un presupuesto pegado desde Excel, ignorando filas con errores', async ({ page }) => {
    await page.getByRole('button', { name: 'Importar presupuesto (Excel/CSV)' }).click();
    await expect(page.getByRole('heading', { name: 'Importar presupuesto desde Excel' })).toBeVisible();

    await field(page, 'Proyecto destino').selectOption(IDS.P1);
    await page.locator('textarea').fill(
      [
        'codigo\tdescripcion\tunidad\tmetrado\tprecio_unitario',
        '06\tCarpintería de madera\tglb\t1\t48000',
        '07\tVidrios y aluminio\tm2\t180\t210,50',
        '08\tPartida sin unidad\t\t10\t100',
      ].join('\n'),
    );
    await expect(page.getByText('Vista previa (3 filas)')).toBeVisible();
    await expect(page.getByText('2 válidas')).toBeVisible();
    await expect(page.getByText('Falta unidad')).toBeVisible();

    await page.getByRole('button', { name: 'Importar 2 partidas' }).click();
    await expect(page.getByText('Importación registrada en AP-2026-014: 2 partidas creadas o actualizadas')).toBeVisible();
    await expect(page.getByText('Vidrios y aluminio')).toBeVisible();
    expect(writes('rpc/import_budget')[0].body).toEqual({
      p_project: IDS.P1,
      p_file_name: 'pegado-desde-excel.csv',
      p_items: [
        { code: '06', description: 'Carpintería de madera', unit: 'glb', quantity: 1, unit_cost: 48000 },
        { code: '07', description: 'Vidrios y aluminio', unit: 'm2', quantity: 180, unit_cost: 210.5 },
      ],
    });
  });
});

// ---------------- Gastos ----------------
async function fillExpense(
  page: Page,
  v: { project?: string; category?: string; supplier: string; ruc?: string; docType?: string; doc: string; amount: string; date?: string },
) {
  if (v.project) await field(page, 'Proyecto').selectOption(v.project);
  if (v.category) await field(page, 'Categoría').selectOption(v.category);
  await field(page, 'Proveedor / cuadrilla').fill(v.supplier);
  if (v.ruc !== undefined) await field(page, 'RUC (opcional)').fill(v.ruc);
  if (v.docType) await field(page, 'Tipo de comprobante').selectOption(v.docType);
  await field(page, 'N° de comprobante').fill(v.doc);
  await field(page, 'Monto S/ (sin IGV)').fill(v.amount);
  if (v.date) await field(page, 'Fecha de emisión').fill(v.date);
}

test.describe('Gastos y Aprobaciones', () => {
  test.beforeEach(async ({ page }) => {
    await goTo(page, 'Gastos y Aprobaciones');
    await expect(page.getByRole('heading', { name: 'Registrar comprobante' })).toBeVisible();
  });

  test('registra un gasto aprobado con todos sus datos', async ({ page }) => {
    await fillExpense(page, {
      category: 'subcontrato',
      supplier: '  Encofrados del Sur SAC ',
      ruc: '20512345678',
      docType: 'factura',
      doc: 'f001-000321',
      amount: '4250.80',
      date: '2026-12-01',
    });
    await expect(page.getByRole('checkbox', { name: /Aprobar al registrar/ })).toBeChecked();
    await page.getByRole('button', { name: 'Registrar gasto' }).click();

    await expect(page.getByText('Gasto registrado y aprobado. Los indicadores ya lo incluyen.')).toBeVisible();
    await expect(field(page, 'Proveedor / cuadrilla')).toHaveValue('');
    expect(writes('cost_expenses')[0].body).toEqual({
      project_id: IDS.P1,
      budget_item_id: IDS.I1,
      expense_date: '2026-12-01',
      category: 'subcontrato',
      supplier: 'Encofrados del Sur SAC',
      supplier_ruc: '20512345678',
      doc_type: 'factura',
      doc_number: 'F001-000321',
      amount: 4250.8,
      status: 'aprobado',
    });
  });

  test('registra un gasto pendiente si se desmarca "Aprobar al registrar"', async ({ page }) => {
    await fillExpense(page, { supplier: 'Grifo Central', docType: 'boleta', doc: 'B010-1', amount: '350' });
    await page.getByRole('checkbox', { name: /Aprobar al registrar/ }).uncheck();
    await page.getByRole('button', { name: 'Registrar gasto' }).click();
    await expect(page.getByText('Gasto registrado como pendiente. Debe aprobarlo otra persona.')).toBeVisible();
    expect(writes('cost_expenses')[0].body).toMatchObject({ status: 'pendiente', doc_type: 'boleta' });
    await expect(page.getByRole('row', { name: /Grifo Central/ })).toContainText('Lo registraste tú');
  });

  test('valida los campos obligatorios y el RUC', async ({ page }) => {
    await page.getByRole('button', { name: 'Registrar gasto' }).click();
    await expect(page.getByText('Completa partida, proveedor, comprobante y un monto mayor a S/ 0 (sin IGV).')).toBeVisible();

    await fillExpense(page, { supplier: 'Proveedor', ruc: '12345', doc: 'F001-1', amount: '100' });
    await page.getByRole('button', { name: 'Registrar gasto' }).click();
    await expect(page.getByText('El RUC debe tener 11 dígitos.')).toBeVisible();

    await fillExpense(page, { supplier: 'Proveedor', ruc: '', doc: 'F001-1', amount: '0' });
    await page.getByRole('button', { name: 'Registrar gasto' }).click();
    await expect(page.getByText(/monto mayor a S\/ 0/)).toBeVisible();

    expect(writes('cost_expenses')).toHaveLength(0);
  });

  test('un gasto que causa sobregiro se envía a Gerencia como pendiente', async ({ page }) => {
    await fillExpense(page, { project: IDS.P2, supplier: 'Perfiles Lima', doc: 'F005-88', amount: '9000' });
    await expect(field(page, 'Partida')).toHaveValue(IDS.I2);
    await expect(page.getByText('Sobregiro', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Registrar gasto' }).click();

    await expect(page.getByText(/^SOBREGIRO:/)).toBeVisible();
    await page.getByRole('button', { name: 'Enviar a Gerencia como pendiente' }).click();
    await expect(page.getByText('Enviado como pendiente: Gerencia debe aprobar el sobregiro.')).toBeVisible();

    const sent = writes('cost_expenses');
    expect(sent.map((c) => c.body?.status)).toEqual(['aprobado', 'pendiente']);
  });

  test('aprueba un requerimiento de Campo', async ({ page }) => {
    const row = page.getByRole('row', { name: /Ferretería El Constructor/ });
    await row.getByRole('button', { name: 'Revisar' }).click();
    await row.getByRole('button', { name: 'Aprobar' }).click();

    await expect(page.getByRole('row', { name: /Ferretería El Constructor/ })).toHaveCount(0);
    expect(writes('rpc/review_expense')[0].body).toEqual({ p_id: 'ex-campo-pend', p_status: 'aprobado', p_reason: null });

    await page.getByRole('button', { name: 'Aprobado', exact: true }).click();
    await expect(page.getByRole('row', { name: /Ferretería El Constructor/ })).toBeVisible();
  });

  test('rechaza un requerimiento solo con motivo', async ({ page }) => {
    const row = page.getByRole('row', { name: /Ferretería El Constructor/ });
    await row.getByRole('button', { name: 'Revisar' }).click();
    await row.getByRole('button', { name: 'Rechazar' }).click();
    await expect(page.getByText('Indica el motivo.')).toBeVisible();
    expect(writes('rpc/review_expense')).toHaveLength(0);

    await row.getByPlaceholder('Motivo (obligatorio para rechazar o anular)').fill('Comprobante ilegible, volver a subir.');
    await row.getByRole('button', { name: 'Rechazar' }).click();
    await expect(page.getByRole('row', { name: /Ferretería El Constructor/ })).toHaveCount(0);
    expect(writes('rpc/review_expense')[0].body).toEqual({
      p_id: 'ex-campo-pend',
      p_status: 'rechazado',
      p_reason: 'Comprobante ilegible, volver a subir.',
    });

    await page.getByRole('button', { name: 'Rechazado', exact: true }).click();
    await expect(page.getByText('Motivo: Comprobante ilegible, volver a subir.')).toBeVisible();
  });

  test('no puede aprobar un gasto que registró ella misma', async ({ page }) => {
    const row = page.getByRole('row', { name: /Unicon S\.A\./ });
    await expect(row).toContainText('Lo registraste tú: debe aprobarlo otra persona');
    await expect(row.getByRole('button', { name: 'Revisar' })).toHaveCount(0);
  });

  test('no puede aprobar un gasto en sobregiro (solo Gerencia)', async ({ page }) => {
    const row = page.getByRole('row', { name: /Perfiles Metálicos Lima/ });
    await row.getByRole('button', { name: 'Revisar' }).click();
    await row.getByRole('button', { name: 'Aprobar' }).click();
    await expect(page.getByText(/SOBREGIRO.*Solo Gerencia puede aprobar este gasto\./)).toBeVisible();
    await expect(page.getByRole('row', { name: /Perfiles Metálicos Lima/ })).toBeVisible();
  });

  test('anula un gasto aprobado indicando el motivo', async ({ page }) => {
    await page.getByRole('button', { name: 'Aprobado', exact: true }).click();
    const row = page.getByRole('row', { name: /Aceros Arequipa/ });
    await row.getByRole('button', { name: 'Anular' }).click();
    await row.getByPlaceholder('Motivo (obligatorio para rechazar o anular)').fill('Factura duplicada.');
    await row.getByRole('button', { name: 'Anular' }).click();

    await expect(page.getByRole('row', { name: /Aceros Arequipa/ })).toHaveCount(0);
    expect(writes('rpc/annul_expense')[0].body).toEqual({ p_id: 'ex-aprobado', p_reason: 'Factura duplicada.' });
  });

  test('busca gastos por proveedor o comprobante', async ({ page }) => {
    await page.getByRole('button', { name: 'Todos', exact: true }).click();
    await page.getByPlaceholder('Proveedor o comprobante…').fill('f003');
    await expect(page.getByRole('row', { name: /Aceros Arequipa/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Unicon/ })).toHaveCount(0);
  });
});

// ---------------- Validación de avance ----------------
test.describe('Validación de Avance', () => {
  test.beforeEach(async ({ page }) => {
    await goTo(page, 'Validación de Avance');
    await expect(page.getByRole('heading', { name: 'Validación de Avance', level: 2 })).toBeVisible();
    await expect(page.getByText('1 pendientes')).toBeVisible();
  });

  test('valida un reporte de campo con comentario', async ({ page }) => {
    const row = page.getByRole('row', { name: /Tabiques del segundo nivel/ });
    await row.getByRole('button', { name: 'Revisar' }).click();
    await row.getByPlaceholder('Comentario (obligatorio si observas)').fill('Conforme con la visita.');
    await row.getByRole('button', { name: 'Validar' }).click();

    await expect(page.getByText('0 pendientes')).toBeVisible();
    expect(writes('rpc/validate_field_update')[0].body).toEqual({
      p_id: 'fu-pendiente-1',
      p_status: 'validado',
      p_comment: 'Conforme con la visita.',
    });
    await page.getByRole('button', { name: 'Validado', exact: true }).click();
    await expect(page.getByText('Revisión (Lucía Ramos): Conforme con la visita.')).toBeVisible();
  });

  test('observa un reporte: exige comentario y lo envía', async ({ page }) => {
    const row = page.getByRole('row', { name: /Tabiques del segundo nivel/ });
    await row.getByRole('button', { name: 'Revisar' }).click();
    await row.getByRole('button', { name: 'Observar' }).click();
    await expect(page.getByText('Para observar un reporte indica qué debe corregir el residente.')).toBeVisible();
    expect(writes('rpc/validate_field_update')).toHaveLength(0);

    await row.getByPlaceholder('Comentario (obligatorio si observas)').fill('Falta foto del tabique terminado.');
    await row.getByRole('button', { name: 'Observar' }).click();
    await expect(page.getByText('0 pendientes')).toBeVisible();
    expect(writes('rpc/validate_field_update')[0].body).toEqual({
      p_id: 'fu-pendiente-1',
      p_status: 'observado',
      p_comment: 'Falta foto del tabique terminado.',
    });
  });
});
