import { expect, test } from '@playwright/test';
import { IDS, USERS } from './support/fixtures';
import { makePng } from './support/images';
import { field, goTo, login, setup } from './support/helpers';

/**
 * Campo (residente): reporta avance con incidencia y foto, corrige reportes observados
 * y envía requerimientos de compra. No ve montos ni puede aprobar.
 */

let calls: Awaited<ReturnType<typeof setup>>['calls'];

test.beforeEach(async ({ page }) => {
  ({ calls } = await setup(page));
  await login(page, 'residente1');
  await expect(page.getByRole('heading', { name: 'Reportar Avance', level: 2 })).toBeVisible();
});

const writes = (path: string) => calls.filter((c) => c.path === path);

test('reporta avance por metrado con cuadrilla, incidencia, notas y foto', async ({ page }) => {
  await field(page, '1. Obra').selectOption(IDS.P1);
  await field(page, '2. Partida').selectOption(IDS.I1);
  // Precarga el último avance validado (70 % de 610 m3 = 427 m3)
  const qty = page.getByLabel('3. Metrado ejecutado acumulado (m3)');
  await expect(qty).toHaveValue('427');
  await expect(page.getByText('de 610.00 m3')).toBeVisible();
  await qty.fill('457.5');
  await expect(page.getByText('75.0%', { exact: true })).toBeVisible(); // lo calcula el sistema
  await field(page, '4. Cuadrilla (los obreros no tienen usuario)').fill('Cuadrilla A – 6 operarios');
  await field(page, '5. Incidencia').selectOption('clima');
  await field(page, '6. Notas del trabajo ejecutado').fill('Vaciado de columnas del 5.º piso; lluvia retrasó 2 horas.');
  // Foto grande de celular (3000 × 2000 px): se ve la miniatura y se comprime antes de subir
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
    name: 'columnas piso 5.png',
    mimeType: 'image/png',
    buffer: makePng(3000, 2000),
  });
  const thumb = page.getByRole('img', { name: 'Vista previa de la foto' });
  await expect(thumb).toBeVisible();
  expect(await thumb.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1280, 853]);
  await expect(page.getByText('columnas piso 5.jpg')).toBeVisible();
  await page.getByRole('button', { name: 'Enviar reporte' }).click();

  await expect(page.getByText('Reporte enviado. Queda pendiente hasta que Finanzas o Gerencia lo validen.')).toBeVisible();

  const upload = calls.find((c) => c.path.startsWith('storage/fotos-obra/'));
  expect(upload?.path).toMatch(new RegExp(`^storage/fotos-obra/${USERS.residente1.id}/\\d+-columnas_piso_5\\.jpg$`));
  expect(upload?.body?.size).toBeLessThan(450 * 1024); // comprimida en el navegador

  const body = writes('field_updates')[0].body;
  expect(body).toMatchObject({
    project_id: IDS.P1,
    budget_item_id: IDS.I1,
    progress_pct_reported: 75,
    executed_qty: 457.5,
    crew: 'Cuadrilla A – 6 operarios',
    incident_type: 'clima',
    notes: 'Vaciado de columnas del 5.º piso; lluvia retrasó 2 horas.',
  });
  expect(body?.photo_urls).toEqual([upload?.path.replace('storage/fotos-obra/', '')]);

  // Aparece en "Mis reportes" como pendiente
  const row = page.getByRole('row', { name: /Vaciado de columnas del 5\.º piso/ });
  await expect(row).toContainText('Pendiente');
  await expect(row).toContainText('Incidencia: Clima');
  await expect(row).toContainText('457.50 / 610.00 m3');
});

test('la foto se puede quitar y no acepta archivos que no son imagen', async ({ page }) => {
  const input = page.locator('input[type="file"][accept="image/*"]');
  await input.setInputFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no-es-una-imagen') });
  await expect(page.getByText('El archivo no es una imagen válida (usa JPG o PNG).')).toBeVisible();

  await input.setInputFiles({ name: 'avance.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  await expect(page.getByRole('img', { name: 'Vista previa de la foto' })).toBeVisible();
  await page.getByRole('button', { name: 'Quitar foto' }).click();
  await expect(page.getByRole('img', { name: 'Vista previa de la foto' })).toHaveCount(0);
  await expect(page.getByText('Tomar o elegir foto')).toBeVisible();
});

test('no acepta un metrado mayor al de la partida', async ({ page }) => {
  await field(page, '2. Partida').selectOption(IDS.I1);
  await page.getByLabel('3. Metrado ejecutado acumulado (m3)').fill('700');
  await expect(page.getByText('El metrado ejecutado (700) no puede superar el metrado de la partida (610 m3).')).toBeVisible();
  await field(page, '6. Notas del trabajo ejecutado').fill('Prueba');
  await page.getByRole('button', { name: 'Enviar reporte' }).click();
  expect(writes('field_updates')).toHaveLength(0);
});

test('una partida global se reporta por hitos en %', async ({ page }) => {
  await field(page, '2. Partida').selectOption(IDS.I3);
  await expect(page.getByLabel('3. Metrado ejecutado acumulado', { exact: false })).toHaveCount(0);
  const pct = page.getByLabel('3. Avance acumulado de la partida (%)');
  await expect(pct).toHaveValue('100');
  await page.getByRole('button', { name: '75 %' }).click();
  await expect(pct).toHaveValue('75');
  await field(page, '6. Notas del trabajo ejecutado').fill('Desmontaje parcial de casetas.');
  await page.getByRole('button', { name: 'Enviar reporte' }).click();
  await expect(page.getByText('Reporte enviado. Queda pendiente hasta que Finanzas o Gerencia lo validen.')).toBeVisible();
  const body = writes('field_updates')[0].body;
  expect(body).toMatchObject({ budget_item_id: IDS.I3, progress_pct_reported: 75 });
  expect(body).not.toHaveProperty('executed_qty');
});

test('no envía un reporte sin notas', async ({ page }) => {
  await page.getByLabel('3. Metrado ejecutado acumulado (m3)').fill('440');
  await page.getByRole('button', { name: 'Enviar reporte' }).click();
  await expect(page.getByText('Describe brevemente el trabajo ejecutado.')).toBeVisible();
  expect(writes('field_updates')).toHaveLength(0);
});

test('el avance de una partida global se limita entre 0 y 100 %', async ({ page }) => {
  await field(page, '2. Partida').selectOption(IDS.I3);
  const pct = page.getByLabel('3. Avance acumulado de la partida (%)');
  await pct.fill('150');
  await expect(pct).toHaveValue('100');
  await pct.fill('-5');
  await expect(pct).toHaveValue('0');
});

test('corrige y reenvía un reporte observado por Finanzas', async ({ page }) => {
  const row = page.getByRole('row', { name: /Talud inestable/ });
  // Campo no puede leer el nombre de Finanzas (RLS de profiles): la app muestra "Usuario"
  await expect(row).toContainText('Revisión (Usuario): Adjuntar acta de seguridad.');
  await row.getByRole('button', { name: 'Corregir' }).click();

  await row.getByPlaceholder('Qué corregiste').fill('');
  await row.getByRole('button', { name: 'Reenviar' }).click();
  await expect(page.getByText('Explica la corrección en las notas.')).toBeVisible();

  const qty = row.getByLabel('Metrado ejecutado (m3)');
  await expect(qty).toHaveValue('475.8'); // lo que había reportado
  await qty.fill('700');
  await row.getByPlaceholder('Qué corregiste').fill('Corrección');
  await row.getByRole('button', { name: 'Reenviar' }).click();
  await expect(page.getByText(/no puede superar el metrado de la partida \(610 m3\)/)).toBeVisible();

  await qty.fill('488');
  await row.getByPlaceholder('Qué corregiste').fill('Se adjunta acta de seguridad firmada y foto del entibado.');
  await row.getByRole('button', { name: 'Reenviar' }).click();

  expect(writes('rpc/resubmit_field_update')[0]?.body).toEqual({
    p_id: 'fu-observado-1',
    p_progress: 80,
    p_notes: 'Se adjunta acta de seguridad firmada y foto del entibado.',
    p_photo_urls: [],
    p_executed_qty: 488,
  });
  await expect(page.getByRole('row', { name: /Se adjunta acta de seguridad/ })).toContainText('Pendiente');
});

test('envía un requerimiento de compra, que siempre queda pendiente', async ({ page }) => {
  await goTo(page, 'Mis Requerimientos');
  await expect(page.getByRole('heading', { name: 'Nuevo requerimiento' })).toBeVisible();
  // Campo no puede aprobar al registrar
  await expect(page.getByRole('checkbox', { name: /Aprobar al registrar/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Enviar requerimiento' }).click();
  await expect(page.getByText('Completa partida, proveedor, comprobante y un monto mayor a S/ 0 (sin IGV).')).toBeVisible();

  await field(page, 'Proyecto').selectOption(IDS.P1);
  await field(page, 'Partida').selectOption(IDS.I1);
  await field(page, 'Categoría').selectOption('material');
  await field(page, 'Proveedor / cuadrilla').fill('Ferretería San Martín');
  await field(page, 'RUC (opcional)').fill('10456789012');
  await field(page, 'Tipo de comprobante').selectOption('boleta');
  await field(page, 'N° de comprobante').fill('b002-7781');
  await field(page, 'Monto S/ (sin IGV)').fill('640.5');
  await field(page, 'Fecha de emisión').fill('2026-12-02');
  await page.getByRole('button', { name: 'Enviar requerimiento' }).click();

  await expect(page.getByText('Requerimiento enviado. Finanzas lo revisará.')).toBeVisible();
  expect(writes('cost_expenses')[0].body).toEqual({
    project_id: IDS.P1,
    budget_item_id: IDS.I1,
    expense_date: '2026-12-02',
    category: 'material',
    supplier: 'Ferretería San Martín',
    supplier_ruc: '10456789012',
    doc_type: 'boleta',
    doc_number: 'B002-7781',
    amount: 640.5,
    status: 'pendiente',
  });

  const row = page.getByRole('row', { name: /Ferretería San Martín/ });
  await expect(row).toContainText('Pendiente');
  // Campo no tiene botones para aprobar, rechazar ni anular
  await expect(page.getByRole('button', { name: /Revisar|Aprobar|Rechazar|Anular/ })).toHaveCount(0);
});
