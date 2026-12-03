import type { AppRoute } from '../types/app';
import type { UserRole } from '../types/database';

export const VALID_ROUTES: AppRoute[] = ['/dashboard', '/proyectos', '/seguimiento', '/gastos', '/auditoria'];

/** Qué rutas ve cada rol. La base de datos igual protege los datos con RLS. */
export const ROUTES_BY_ROLE: Record<UserRole, AppRoute[]> = {
  gerencia: ['/dashboard', '/proyectos', '/seguimiento', '/gastos', '/auditoria'],
  finanzas: ['/dashboard', '/proyectos', '/seguimiento', '/gastos'],
  campo: ['/proyectos', '/seguimiento', '/gastos'],
};

export function defaultRoute(role: UserRole): AppRoute {
  return role === 'campo' ? '/seguimiento' : '/dashboard';
}
