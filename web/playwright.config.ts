import { defineConfig, devices } from '@playwright/test';

// E2E: la app real en el navegador, con Supabase simulado (e2e/support/mockSupabase.ts).
// Usa el puerto 3100 para no chocar con `npm run dev` (3000).
const PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // El servidor de Vite compila al vuelo: con pocos procesos y más tiempo las pruebas son estables.
  workers: process.env.CI ? 2 : 3,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'es-PE',
    timezoneId: 'America/Lima',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    // Las variables del entorno tienen prioridad sobre .env.local: la app nunca apunta a la base real.
    env: {
      VITE_SUPABASE_URL: 'https://e2e.supabase.test',
      VITE_SUPABASE_ANON_KEY: 'e2e-anon-key',
    },
  },
});
