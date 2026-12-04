import { expect, test } from '@playwright/test';
import { IDS } from './support/fixtures';
import { field, goTo, login, setup } from './support/helpers';

/**
 * Gerencia: registra decisiones ante alertas, aprueba sobregiros, anula gastos y consulta la auditoría.
 */

let calls: Awaited<ReturnType<typeof setup>>['calls'];

test.beforeEach(async ({ page }) => {
  ({ calls } = await setup(page));
  await login(page, 'gerencia');
  await expect(page.getByRole('heading', { name: 'Resumen Ejecutivo' })).toBeVisible();
});

const writes = (path: string) => calls.filter((c) => c.path === path);

test('registra una decisión ante una alerta de desviación y queda en auditoría', async ({ page }) => {
  await page.getByRole('button', { name: 'Registrar decisión (queda en auditoría)' }).click();

  // Sin texto no se registra
  await page.getByRole('button', { name: 'Registrar decisión', exact: true }).click();
  await expect(page.getByText('Escribe la decisión o plan de acción.')).toBeVisible();
  expect(writes('rpc/acknowledge_alert')).toHaveLength(0);

  await page.getByPlaceholder('Ej.: Congelar adicionales y renegociar fachada').fill('Congelar adicionales y renegociar drywall con el proveedor.');
  await page.getByRole('button', { name: 'Registrar decisión', exact: true }).click();

  await expect(page.getByText(/Última decisión .*Congelar adicionales y renegociar drywall/)).toBeVisible();
  expect(writes('rpc/acknowledge_alert')[0].body).toEqual({
    p_project: IDS.P2,
    p_decision: 'Congelar adicionales y renegociar drywall con el proveedor.',
  });

  await goTo(page, 'Auditoría');
  const row = page.getByRole('row', { name: /Decisión gerencial ante alerta/ });
  await expect(row).toContainText('AP-2026-021');
  await expect(row).toContainText('Christian Céspedes');
});

test('aprueba un gasto en sobregiro (Finanzas no puede)', async ({ page }) => {
  await goTo(page, 'Gastos y Aprobaciones');
  const row = page.getByRole('row', { name: /Perfiles Metálicos Lima/ });
  await row.getByRole('button', { name: 'Revisar' }).click();
  await row.getByRole('button', { name: 'Aprobar' }).click();

  await expect(page.getByRole('row', { name: /Perfiles Metálicos Lima/ })).toHaveCount(0);
  expect(writes('rpc/review_expense')[0].body).toEqual({ p_id: 'ex-sobregiro', p_status: 'aprobado', p_reason: null });

  await goTo(page, 'Auditoría');
  await expect(page.getByRole('row', { name: /Aprobación de sobregiro/ })).toBeVisible();
});

test('registra y aprueba directamente un gasto en una partida con sobregiro', async ({ page }) => {
  await goTo(page, 'Gastos y Aprobaciones');
  await field(page, 'Proyecto').selectOption(IDS.P2);
  await field(page, 'Categoría').selectOption('material');
  await field(page, 'Proveedor / cuadrilla').fill('Drywall Perú');
  await field(page, 'RUC (opcional)').fill('20600011122');
  await field(page, 'Tipo de comprobante').selectOption('factura');
  await field(page, 'N° de comprobante').fill('F010-00045');
  await field(page, 'Monto S/ (sin IGV)').fill('3200');
  await page.getByRole('button', { name: 'Registrar gasto' }).click();

  await expect(page.getByText('Gasto registrado y aprobado. Los indicadores ya lo incluyen.')).toBeVisible();
  expect(writes('cost_expenses')[0].body).toMatchObject({
    project_id: IDS.P2,
    budget_item_id: IDS.I2,
    supplier: 'Drywall Perú',
    doc_number: 'F010-00045',
    amount: 3200,
    status: 'aprobado',
  });
});

test('anula un gasto aprobado: el motivo es obligatorio', async ({ page }) => {
  await goTo(page, 'Gastos y Aprobaciones');
  await page.getByRole('button', { name: 'Aprobado', exact: true }).click();
  const row = page.getByRole('row', { name: /Aceros Arequipa/ });
  await row.getByRole('button', { name: 'Anular' }).click();
  await row.getByRole('button', { name: 'Anular' }).click();
  await expect(page.getByText('Indica el motivo.')).toBeVisible();
  expect(writes('rpc/annul_expense')).toHaveLength(0);

  await row.getByPlaceholder('Motivo (obligatorio para rechazar o anular)').fill('Proveedor emitió nota de crédito.');
  await row.getByRole('button', { name: 'Anular' }).click();
  await page.getByRole('button', { name: 'Anulado', exact: true }).click();
  await expect(page.getByText('Motivo: Proveedor emitió nota de crédito.')).toBeVisible();
});

test('consulta la auditoría con búsqueda', async ({ page }) => {
  // Genera dos movimientos y luego los busca
  await goTo(page, 'Gastos y Aprobaciones');
  const row = page.getByRole('row', { name: /Ferretería El Constructor/ });
  await row.getByRole('button', { name: 'Revisar' }).click();
  await row.getByPlaceholder('Motivo (obligatorio para rechazar o anular)').fill('Sin sustento.');
  await row.getByRole('button', { name: 'Rechazar' }).click();
  await expect(page.getByRole('row', { name: /Ferretería El Constructor/ })).toHaveCount(0);

  await goTo(page, 'Auditoría');
  await expect(page.getByRole('row', { name: /pendiente → rechazado/ })).toBeVisible();
  await page.getByPlaceholder('Buscar por usuario, acción o detalle…').fill('sin sustento');
  await expect(page.getByRole('row', { name: /Sin sustento/ })).toBeVisible();
  await page.getByPlaceholder('Buscar por usuario, acción o detalle…').fill('no-existe-xyz');
  await expect(page.getByRole('row', { name: /Sin sustento/ })).toHaveCount(0);
});
