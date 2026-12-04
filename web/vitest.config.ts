import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Pruebas unitarias y de componentes (Vitest + Testing Library).
// Las pruebas E2E viven en e2e/ y se ejecutan con Playwright.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // Valores ficticios: las pruebas nunca llaman a Supabase real.
    env: {
      VITE_SUPABASE_URL: 'https://unit-test.supabase.test',
      VITE_SUPABASE_ANON_KEY: 'unit-test-anon-key',
    },
    restoreMocks: true,
    coverage: {
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
    },
  },
});
