import React, { useState } from 'react';
import {
  ClipboardCheck,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ROUTES_BY_ROLE } from '../lib/routes';
import type { AppRoute } from '../types/app';
import type { Profile, UserRole } from '../types/database';
import { getRoleLabel } from '../utils/formatters';
import logoMark from '../assets/logo-mark.png';

interface AppShellProps {
  currentUser: Profile;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

interface NavItem {
  route: AppRoute;
  icon: React.ComponentType<{ className?: string }>;
  label: Record<UserRole, string>;
}

const NAV_ITEMS: NavItem[] = [
  {
    route: '/dashboard',
    icon: LayoutDashboard,
    label: { gerencia: 'Tablero Gerencial', finanzas: 'Tablero Operativo', campo: '' },
  },
  {
    route: '/proyectos',
    icon: FolderKanban,
    label: { gerencia: 'Proyectos y Partidas', finanzas: 'Proyectos y Partidas', campo: 'Mis Obras' },
  },
  {
    route: '/seguimiento',
    icon: ClipboardCheck,
    label: { gerencia: 'Avance de Campo', finanzas: 'Validación de Avance', campo: 'Reportar Avance' },
  },
  {
    route: '/gastos',
    icon: Receipt,
    label: { gerencia: 'Gastos y Aprobaciones', finanzas: 'Gastos y Aprobaciones', campo: 'Mis Requerimientos' },
  },
  {
    route: '/auditoria',
    icon: ShieldAlert,
    label: { gerencia: 'Auditoría', finanzas: '', campo: '' },
  },
];

export const AppShell: React.FC<AppShellProps> = ({ currentUser, activeRoute, onNavigate, onLogout, children }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const allowed = ROUTES_BY_ROLE[currentUser.role];
  const visibleNavItems = NAV_ITEMS.filter((item) => allowed.includes(item.route));
  const currentLabel =
    visibleNavItems.find((i) => i.route === activeRoute)?.label[currentUser.role] ?? 'Alpha Partners';

  const handleNavClick = (route: AppRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-slate-900 text-slate-100 flex flex-col justify-between transition-transform duration-200 ease-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-md bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src={logoMark}
                  alt="Alpha Partners Perú"
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="font-display text-sm font-semibold text-white truncate">Alpha Partners Perú</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
              aria-label="Cerrar menú"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Navegación principal">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleNavClick(item.route)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive ? 'bg-white text-slate-900' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-slate-900' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label[currentUser.role]}</span>
                </button>
              );
            })}
          </nav>

          {currentUser.role === 'campo' && (
            <div className="mx-3 mt-4 p-3.5 rounded-lg bg-slate-800/70 border border-slate-700/80 text-xs text-slate-300 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Vista restringida</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Solo ves tus obras y partidas asignadas. Montos y márgenes están protegidos.
              </p>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{currentUser.full_name}</p>
            <p className="text-xs text-slate-400 truncate">{getRoleLabel(currentUser.role)}</p>
            <p className="text-[11px] text-slate-500 truncate font-mono-num">{currentUser.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">Alpha Partners Perú</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">{currentLabel}</h1>
            </div>
          </div>
          <span className="hidden md:inline text-xs font-medium text-slate-500 whitespace-nowrap">
            {getRoleLabel(currentUser.role)} · Montos en S/ sin IGV
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
