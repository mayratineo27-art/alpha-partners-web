import { describe, expect, it } from 'vitest';
import { defaultRoute, ROUTES_BY_ROLE, VALID_ROUTES } from './routes';

describe('rutas por rol', () => {
  it('solo Gerencia ve Auditoría', () => {
    expect(ROUTES_BY_ROLE.gerencia).toContain('/auditoria');
    expect(ROUTES_BY_ROLE.finanzas).not.toContain('/auditoria');
    expect(ROUTES_BY_ROLE.campo).not.toContain('/auditoria');
  });

  it('Campo no ve el tablero', () => {
    expect(ROUTES_BY_ROLE.campo).not.toContain('/dashboard');
  });

  it('todas las rutas por rol son rutas válidas', () => {
    for (const routes of Object.values(ROUTES_BY_ROLE)) {
      for (const r of routes) expect(VALID_ROUTES).toContain(r);
    }
  });

  it('la ruta inicial depende del rol y siempre está permitida', () => {
    expect(defaultRoute('campo')).toBe('/seguimiento');
    expect(defaultRoute('finanzas')).toBe('/dashboard');
    expect(defaultRoute('gerencia')).toBe('/dashboard');
    for (const role of ['gerencia', 'finanzas', 'campo'] as const) {
      expect(ROUTES_BY_ROLE[role]).toContain(defaultRoute(role));
    }
  });
});
