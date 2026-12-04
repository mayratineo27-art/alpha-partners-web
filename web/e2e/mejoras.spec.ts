import { expect, test, type Page } from '@playwright/test';
import { readSheet } from 'read-excel-file/node';
import writeXlsxFile from 'write-excel-file/node';
import { IDS } from './support/fixtures';
import { field, goTo, login, setup } from './support/helpers';

/**
 * Brechas cerradas tras la auditoría (04/12/2026):
 * importar .xlsx, exportar a Excel, editar proyectos, filtros del tablero y validación por Gerencia.
 */

let calls: Awaited<ReturnType<typeof setup>>['calls'];
const writes = (path: string) => calls.filter((c) => c.path === path);

/** Descarga un archivo con el botón indicado y devuelve su nombre y la primera hoja. */
async function downloadSheet(page: Page, buttonName: string) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: buttonName }).click(),
  ]);
  const path = await download.path();
  return { name: download.suggestedFilename(), rows: await readSheet(path) };
}

test.describe('Finanzas', () => {
  test.beforeEach(async ({ page }) => {
    ({ calls } = await setup(page));
    await login(page, 'finanzas');
    await expect(page.getByRole('heading', { name: 'Resumen Operativo' })).toBeVisible();
  });

  test('importa un presupuesto desde un archivo .xlsx', async ({ page }) => {
    const buffer = await writeXlsxFile([
      ['Código', 'Descripción', 'Unidad', 'Metrado', 'Precio unitario'],
      ['09', 'Pintura látex en muros', 'm2', 1200, 18.75],
      ['10', 'Limpieza final de obra', 'glb', 1, 3500],
    ]).toBuffer();

    await goTo(page, 'Proyectos y Partidas');
    await page.getByRole('button', { name: 'Importar presupuesto (Excel/CSV)' }).click();
    await field(page, 'Proyecto destino').selectOption(IDS.P1);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'presupuesto_san_borja.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    });

    await expect(page.getByText('Vista previa (2 filas)')).toBeVisible();
    await expect(page.getByText('2 válidas')).toBeVisible();
    await page.getByRole('button', { name: 'Importar 2 partidas' }).click();
    await expect(page.getByText(/Importación registrada en AP-2026-014: 2 partidas/)).toBeVisible();

    expect(writes('rpc/import_budget')[0].body).toEqual({
      p_project: IDS.P1,
      p_file_name: 'presupuesto_san_borja.xlsx',
      p_items: [
        { code: '09', description: 'Pintura látex en muros', unit: 'm2', quantity: 1200, unit_cost: 18.75 },
        { code: '10', description: 'Limpieza final de obra', unit: 'glb', quantity: 1, unit_cost: 3500 },
      ],
    });
  });

  test('un adicional de metrado recalcula el avance con lo ya ejecutado', async ({ page }) => {
    await goTo(page, 'Proyectos y Partidas');
    await page.getByRole('button', { name: /AP-2026-014/ }).click();
    const row = page.getByRole('row', { name: /Estructuras de concreto armado/ });
    await expect(row).toContainText('70%');
    await expect(row).toContainText('427.00 / 610.00 m3');

    // Adicional: la partida pasa de 610 a 700 m3 (se reimporta con el mismo código)
    await page.getByRole('button', { name: 'Importar presupuesto (Excel/CSV)' }).click();
    await field(page, 'Proyecto destino').selectOption(IDS.P1);
    await page.locator('textarea').fill(
      ['codigo\tdescripcion\tunidad\tmetrado\tprecio_unitario', '02\tEstructuras de concreto armado\tm3\t700\t1000'].join('\n'),
    );
    await page.getByRole('button', { name: 'Importar 1 partidas' }).click();
    await expect(page.getByText(/Importación registrada en AP-2026-014: 1 partidas/)).toBeVisible();

    // 427 m3 ejecutados de 700 m3 = 61 % (antes 70 %): no se queda el % viejo
    await expect(row).toContainText('61%');
    await expect(row).toContainText('427.00 / 700.00 m3');
  });

  test('rechaza un .xls antiguo con un mensaje claro', async ({ page }) => {
    await goTo(page, 'Proyectos y Partidas');
    await page.getByRole('button', { name: 'Importar presupuesto (Excel/CSV)' }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'viejo.xls',
      mimeType: 'application/vnd.ms-excel',
      buffer: Buffer.from('no-es-xlsx'),
    });
    await expect(page.getByText('El formato .xls (Excel 97-2003) no es compatible: guárdalo como .xlsx o CSV.')).toBeVisible();
  });

  test('exporta los gastos a Excel con montos numéricos', async ({ page }) => {
    await goTo(page, 'Gastos y Aprobaciones');
    await page.getByRole('button', { name: 'Todos', exact: true }).click();
    const { name, rows } = await downloadSheet(page, 'Exportar a Excel');

    expect(name).toMatch(/^gastos_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(rows[0]).toEqual([
      'Fecha', 'Proyecto', 'Partida', 'Categoría', 'Proveedor', 'RUC', 'Comprobante', 'N° comprobante',
      'Monto S/ (sin IGV)', 'Estado', 'Registrado por', 'Revisado por', 'Motivo',
    ]);
    expect(rows.length).toBeGreaterThan(1);
    const unicon = rows.find((r) => r[4] === 'Unicon S.A.');
    expect(unicon).toBeDefined();
    expect(typeof unicon?.[8]).toBe('number'); // Excel puede sumarlo
    expect(unicon?.[1]).toBe('AP-2026-014');
  });

  test('exporta las partidas del proyecto a Excel', async ({ page }) => {
    await goTo(page, 'Proyectos y Partidas');
    await page.getByRole('button', { name: /AP-2026-014/ }).click();
    const { name, rows } = await downloadSheet(page, 'Exportar a Excel');

    expect(name).toMatch(/^partidas_AP-2026-014_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(rows[0]?.slice(0, 6)).toEqual(['Código', 'Partida', 'Unidad', 'Metrado', 'Precio unitario S/', 'Presupuesto S/']);
    const concreto = rows.find((r) => r[1] === 'Estructuras de concreto armado');
    expect(typeof concreto?.[5]).toBe('number');
  });

  test('edita un proyecto: estado, umbral y fechas (el código no cambia)', async ({ page }) => {
    await goTo(page, 'Proyectos y Partidas');
    await page.getByRole('button', { name: /AP-2026-014/ }).click();
    await page.getByRole('button', { name: 'Editar proyecto' }).click();
    await expect(page.getByRole('heading', { name: 'Editar proyecto AP-2026-014' })).toBeVisible();

    await expect(field(page, 'Código *')).toBeDisabled();
    await expect(field(page, 'Nombre del proyecto *')).toHaveValue('Edificio Multifamiliar San Borja');
    await expect(field(page, 'Tipología de obra *')).toHaveValue('edificio_multifamiliar');
    await field(page, 'Tipología de obra *').selectOption('edificio_mixto');

    await field(page, 'Estado').selectOption('paralizado');
    await field(page, 'Umbral de alerta (%)').fill('7');
    await field(page, 'Fin planificado').fill('2027-05-31');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(page.getByText('Proyecto AP-2026-014 actualizado (queda en auditoría).')).toBeVisible();
    const patch = calls.find((c) => c.method === 'PATCH' && c.path === 'projects');
    expect(patch?.body).toMatchObject({
      status: 'paralizado', alert_threshold_pct: 7, end_date_planned: '2027-05-31',
      service_line: 'Construcción de viviendas y edificios', typology: 'edificio_mixto',
    });
    expect(patch?.body).not.toHaveProperty('code');
    await expect(page.getByRole('button', { name: /AP-2026-014/ })).toContainText('Paralizado');
  });

  test('el nombre es obligatorio al editar', async ({ page }) => {
    await goTo(page, 'Proyectos y Partidas');
    await page.getByRole('button', { name: 'Editar proyecto' }).click();
    await field(page, 'Nombre del proyecto *').fill('');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Completa código, nombre, cliente, línea de servicio y tipología.')).toBeVisible();
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  test('filtra la cartera por línea de servicio y tipología de obra', async ({ page }) => {
    await goTo(page, 'Proyectos y Partidas');
    const card = (code: string) => page.getByRole('button', { name: new RegExp(code) });
    await expect(card('AP-2026-014')).toContainText('Construcción de viviendas y edificios · Edificio multifamiliar');
    await expect(card('AP-2026-021')).toContainText('Renovación y remodelación · Local comercial (retail)');

    await page.getByLabel('Filtrar por tipología').selectOption('comercial_retail');
    await expect(page.getByText('1 de 2 proyectos')).toBeVisible();
    await expect(card('AP-2026-014')).toHaveCount(0);
    await expect(card('AP-2026-021')).toBeVisible();

    await page.getByLabel('Filtrar por tipología').selectOption('all');
    await page.getByLabel('Filtrar por línea de servicio').selectOption('Servicios postventa');
    await expect(page.getByText('Ningún proyecto de esa línea de servicio o tipología.')).toBeVisible();
  });
});

test.describe('Gerencia', () => {
  test.beforeEach(async ({ page }) => {
    ({ calls } = await setup(page));
    await login(page, 'gerencia');
    await expect(page.getByRole('heading', { name: 'Resumen Ejecutivo' })).toBeVisible();
  });

  test('filtra el tablero por estado de salud y por proyecto', async ({ page }) => {
    const table = (code: string) => page.getByRole('row', { name: new RegExp(code) });
    await expect(table('AP-2026-014').first()).toBeVisible();
    await expect(table('AP-2026-021').first()).toBeVisible();

    await page.getByLabel('Filtrar por estado de salud').selectOption('alerta');
    await expect(table('AP-2026-021').first()).toBeVisible();
    await expect(table('AP-2026-014')).toHaveCount(0);

    await page.getByLabel('Filtrar por proyecto').selectOption(IDS.P1);
    await expect(page.getByText('Ningún proyecto coincide con los filtros.')).toBeVisible();

    await page.getByRole('button', { name: 'Quitar filtros' }).click();
    await expect(table('AP-2026-014').first()).toBeVisible();
    await expect(table('AP-2026-021').first()).toBeVisible();

    // Por línea de servicio y tipología de obra (catálogo del brochure)
    await page.getByLabel('Filtrar por línea de servicio').selectOption('Construcción de viviendas y edificios');
    await expect(table('AP-2026-014').first()).toBeVisible();
    await expect(table('AP-2026-021')).toHaveCount(0);
    await page.getByLabel('Filtrar por tipología').selectOption('comercial_retail');
    await expect(page.getByText('Ningún proyecto coincide con los filtros.')).toBeVisible();
  });

  test('valida un reporte de campo', async ({ page }) => {
    await goTo(page, 'Avance de Campo');
    const row = page.getByRole('row', { name: /Tabiques del segundo nivel/ });
    await row.getByRole('button', { name: 'Revisar' }).click();
    await row.getByPlaceholder('Comentario (obligatorio si observas)').fill('Verificado en visita de Gerencia.');
    await row.getByRole('button', { name: 'Validar' }).click();

    expect(writes('rpc/validate_field_update')[0]?.body).toEqual({
      p_id: 'fu-pendiente-1',
      p_status: 'validado',
      p_comment: 'Verificado en visita de Gerencia.',
    });
    await expect(page.getByText('Revisión (Christian Céspedes): Verificado en visita de Gerencia.')).toBeVisible();
  });
});
