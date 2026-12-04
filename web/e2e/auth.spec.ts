import { expect, test } from '@playwright/test';
import { USERS } from './support/fixtures';
import { expectLoggedIn, login, setup } from './support/helpers';

test.beforeEach(async ({ page }) => {
  await setup(page);
});

test('muestra la pantalla de inicio de sesión', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Gerencia General/ })).toBeVisible();
});

test('pide correo y contraseña', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /ingresar/i }).click();
  await expect(page.getByText('Ingresa tu correo y contraseña.')).toBeVisible();
});

test('rechaza una contraseña incorrecta', async ({ page }) => {
  await login(page, 'finanzas', 'contraseña-equivocada');
  await expect(page.getByText('Correo o contraseña incorrectos.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

test('la tarjeta de cuenta rellena el correo', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /^Finanzas/ }).click();
  await expect(page.getByLabel('Correo')).toHaveValue(USERS.finanzas.email);
  await expect(page.getByLabel('Contraseña')).toBeFocused();
});

test('inicia sesión, mantiene la sesión al recargar y la cierra', async ({ page }) => {
  await login(page, 'finanzas');
  await expectLoggedIn(page, 'finanzas');
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.reload();
  await expectLoggedIn(page, 'finanzas');

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
