import { expect, type Locator, type Page } from '@playwright/test';
import { E2E_PASSWORD, USERS, type UserKey } from './fixtures';
import { mockSupabase } from './mockSupabase';

/** Prepara Supabase simulado y bloquea cualquier llamada a un Supabase real. */
export async function setup(page: Page) {
  await page.route(/\.supabase\.co\//, (route) => route.abort());
  return mockSupabase(page);
}

export async function login(page: Page, who: UserKey, password = E2E_PASSWORD) {
  await page.goto('/');
  await page.getByLabel('Correo').fill(USERS[who].email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: /ingresar/i }).click();
}

export function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Navegación principal' });
}

/**
 * Campo de formulario por el texto de su etiqueta. Los formularios de la app usan
 * <label> seguido del control (sin htmlFor), así que se busca el control que sigue a la etiqueta.
 */
export function field(scope: Page | Locator, label: string): Locator {
  return scope
    .locator(
      `xpath=//label[normalize-space()=${JSON.stringify(label)}]/following-sibling::*[1]` +
        '/descendant-or-self::*[self::input or self::select or self::textarea][1]',
    )
    .first();
}

export async function goTo(page: Page, navLabel: string) {
  await nav(page).getByRole('button', { name: navLabel }).click();
}

export async function expectLoggedIn(page: Page, who: UserKey) {
  await expect(page.getByText(USERS[who].full_name).first()).toBeVisible();
}
