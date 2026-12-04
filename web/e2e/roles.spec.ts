import { expect, test } from '@playwright/test';
import { expectLoggedIn, login, nav, setup } from './support/helpers';

test.beforeEach(async ({ page }) => {
  await setup(page);
});

test('Gerencia ve el resumen ejecutivo y todas las secciones', async ({ page }) => {
  await login(page, 'gerencia');
  await expectLoggedIn(page, 'gerencia');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Resumen Ejecutivo' })).toBeVisible();
  await expect(page.getByRole('row', { name: /AP-2026-021/ }).first()).toBeVisible();

  for (const label of ['Tablero Gerencial', 'Proyectos y Partidas', 'Avance de Campo', 'Gastos y Aprobaciones', 'Auditoría']) {
    await expect(nav(page).getByRole('button', { name: label })).toBeVisible();
  }

  await nav(page).getByRole('button', { name: 'Auditoría' }).click();
  await expect(page).toHaveURL(/\/auditoria$/);
  await expect(page.getByRole('heading', { name: 'Auditoría', level: 2 })).toBeVisible();
});

test('Finanzas ve el tablero operativo pero no Auditoría', async ({ page }) => {
  await login(page, 'finanzas');
  await expect(page.getByRole('heading', { name: 'Resumen Operativo' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: 'Validación de Avance' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: 'Auditoría' })).toHaveCount(0);
});

test('Finanzas que abre /auditoria directamente vuelve al tablero', async ({ page }) => {
  await page.goto('/auditoria');
  await login(page, 'finanzas');
  await expect(page.getByRole('heading', { name: 'Resumen Operativo' })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('Campo entra a Reportar Avance, sin tablero ni montos', async ({ page }) => {
  await login(page, 'residente1');
  await expectLoggedIn(page, 'residente1');
  await expect(page).toHaveURL(/\/seguimiento$/);
  await expect(page.getByRole('heading', { name: 'Reportar Avance', level: 2 })).toBeVisible();

  await expect(nav(page).getByRole('button', { name: 'Mis Obras' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: 'Mis Requerimientos' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: /Tablero/ })).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: 'Auditoría' })).toHaveCount(0);

  // Confidencialidad: ningún monto en soles en la pantalla de campo
  await expect(page.locator('main')).not.toContainText('S/');
});

test('Campo navega a Mis Obras y ve solo su obra', async ({ page }) => {
  await login(page, 'residente1');
  await nav(page).getByRole('button', { name: 'Mis Obras' }).click();
  await expect(page).toHaveURL(/\/proyectos$/);
  await expect(page.getByRole('heading', { name: 'Mis Obras', level: 2 })).toBeVisible();
  await expect(page.getByText('AP-2026-014').first()).toBeVisible();
  await expect(page.getByText('AP-2026-021')).toHaveCount(0);
});

test('los botones atrás/adelante del navegador cambian de pantalla', async ({ page }) => {
  await login(page, 'gerencia');
  await expect(page.getByRole('heading', { name: 'Resumen Ejecutivo' })).toBeVisible();
  await nav(page).getByRole('button', { name: 'Gastos y Aprobaciones' }).click();
  await expect(page).toHaveURL(/\/gastos$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Resumen Ejecutivo' })).toBeVisible();
});
