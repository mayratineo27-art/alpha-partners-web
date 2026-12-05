import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppShell } from './components/AppShell';
import { AuditLogsView } from './components/AuditLogsView';
import { DashboardView } from './components/DashboardView';
import { ExpensesView } from './components/ExpensesView';
import { FieldTrackingView } from './components/FieldTrackingView';
import { LoginScreen } from './components/LoginScreen';
import { ProjectsView } from './components/ProjectsView';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import * as api from './services/api';
import { EMPTY_DATA, type AppData, type AppRoute } from './types/app';
import type { Profile, UserRole } from './types/database';
import { defaultRoute, ROUTES_BY_ROLE, VALID_ROUTES } from './lib/routes';

function readPath(): AppRoute | null {
  const path = window.location.pathname as AppRoute;
  return VALID_ROUTES.includes(path) ? path : null;
}

async function loadDataForRole(role: UserRole): Promise<AppData> {
  if (role === 'campo') {
    const [profiles, campoProjects, campoItems, fieldUpdates, expenses] = await Promise.all([
      api.listProfiles(),
      api.getCampoProjects(),
      api.getCampoItems(),
      api.getFieldUpdates(),
      api.getExpenses(),
    ]);
    return { ...EMPTY_DATA, profiles, campoProjects, campoItems, fieldUpdates, expenses };
  }

  const isGerencia = role === 'gerencia';
  const [profiles, projects, projectFinance, itemFinance, fieldUpdates, expenses, margins, delegation, auditLogs] =
    await Promise.all([
      api.listProfiles(),
      api.getProjects(),
      api.getProjectFinance(),
      api.getItemFinance(),
      api.getFieldUpdates(),
      api.getExpenses(),
      isGerencia ? api.getProjectMargins() : Promise.resolve([]),
      isGerencia ? api.getDelegation() : Promise.resolve(null),
      isGerencia ? api.getAuditLogs() : Promise.resolve([]),
    ]);
  return {
    ...EMPTY_DATA,
    profiles,
    projects,
    projectFinance,
    itemFinance,
    fieldUpdates,
    expenses,
    margins,
    delegation,
    auditLogs,
  };
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string>('');
  const [activeRoute, setActiveRoute] = useState<AppRoute>(() => readPath() ?? '/dashboard');
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [loadError, setLoadError] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [loginNotice, setLoginNotice] = useState<string>('');

  /** Sesión vencida o perdida: limpia la sesión guardada y vuelve al login con un aviso (no muestra el error técnico). */
  const expireSession = useCallback(async () => {
    setLoginNotice('Tu sesión expiró o se cerró en otra pestaña. Vuelve a iniciar sesión.');
    setProfileError('');
    setCurrentUser(null);
    setData(EMPTY_DATA);
    await api.signOut().catch(() => undefined);
    setSessionUserId(null);
  }, []);

  // ---- Sesión de Supabase Auth ----
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setBooting(false);
      return;
    }
    supabase.auth.getSession().then(({ data: s }) => {
      setSessionUserId(s.session?.user.id ?? null);
      if (!s.session) setBooting(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUserId(session?.user.id ?? null);
      if (session) setLoginNotice('');
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---- Perfil (rol) del usuario autenticado ----
  useEffect(() => {
    if (!sessionUserId) {
      setCurrentUser(null);
      setData(EMPTY_DATA);
      return;
    }
    setProfileError('');
    api
      .getMyProfile(sessionUserId)
      .then((profile) => {
        if (!profile) {
          setProfileError(
            'Tu usuario existe en Authentication pero no tiene perfil en la tabla profiles. Pide que ejecuten 02_seed.sql o que te asignen un rol.',
          );
          return;
        }
        if (!profile.active) {
          setProfileError('Tu usuario está desactivado. Contacta a Gerencia.');
          return;
        }
        setCurrentUser(profile);
        const requested = readPath();
        const route =
          requested && ROUTES_BY_ROLE[profile.role].includes(requested) ? requested : defaultRoute(profile.role);
        setActiveRoute(route);
        if (window.location.pathname !== route) window.history.replaceState({}, '', route);
      })
      .catch((err: unknown) => {
        if (err instanceof api.SessionExpiredError) return expireSession();
        setProfileError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setBooting(false));
  }, [sessionUserId, expireSession]);

  // ---- Datos según rol ----
  const refresh = useCallback(async () => {
    if (!currentUser) return;
    try {
      setLoadError('');
      const next = await loadDataForRole(currentUser.role);
      setData(next);
      const ids =
        currentUser.role === 'campo' ? next.campoProjects.map((p) => p.id) : next.projects.map((p) => p.id);
      setSelectedProjectId((prev) => (ids.includes(prev) ? prev : (ids[0] ?? '')));
    } catch (err) {
      if (err instanceof api.SessionExpiredError) return expireSession();
      setLoadError(err instanceof Error ? err.message : 'No se pudieron cargar los datos.');
    }
  }, [currentUser, expireSession]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // ---- Navegación ----
  useEffect(() => {
    const onPop = () => {
      const path = readPath();
      if (path && currentUser && ROUTES_BY_ROLE[currentUser.role].includes(path)) setActiveRoute(path);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [currentUser]);

  const navigate = useCallback(
    (route: AppRoute) => {
      if (!currentUser) return;
      const target = ROUTES_BY_ROLE[currentUser.role].includes(route) ? route : defaultRoute(currentUser.role);
      setActiveRoute(target);
      if (window.location.pathname !== target) window.history.pushState({}, '', target);
    },
    [currentUser],
  );

  const profileName = useMemo(() => {
    const map = new Map(data.profiles.map((p) => [p.id, p.full_name]));
    return (id: string | null | undefined) => {
      if (!id) return 'Sistema';
      if (currentUser && id === currentUser.id) return currentUser.full_name;
      return map.get(id) ?? 'Usuario';
    };
  }, [data.profiles, currentUser]);

  const handleLogout = async () => {
    await api.signOut();
    setCurrentUser(null);
    setData(EMPTY_DATA);
    window.history.replaceState({}, '', '/');
  };

  // ---- Pantallas ----
  if (!isSupabaseConfigured) {
    return (
      <CenteredMessage title="Falta configurar Supabase">
        Crea un archivo <code className="font-mono-num">.env.local</code> con{' '}
        <code className="font-mono-num">VITE_SUPABASE_URL</code> y{' '}
        <code className="font-mono-num">VITE_SUPABASE_ANON_KEY</code> (Project Settings → API) y reinicia{' '}
        <code className="font-mono-num">npm run dev</code>.
      </CenteredMessage>
    );
  }

  if (booting) {
    return <CenteredMessage title="Cargando plataforma Alpha Partners Perú…" />;
  }

  if (!sessionUserId) {
    return <LoginScreen notice={loginNotice} />;
  }

  if (profileError) {
    return (
      <CenteredMessage title="No se pudo abrir tu sesión">
        {profileError}
        <button
          type="button"
          onClick={handleLogout}
          className="mt-5 block mx-auto px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
        >
          Cerrar sesión
        </button>
      </CenteredMessage>
    );
  }

  if (!currentUser) {
    return <CenteredMessage title="Cargando tu perfil…" />;
  }

  const common = { currentUser, data, profileName, onDataMutated: refresh };

  return (
    <AppShell currentUser={currentUser} activeRoute={activeRoute} onNavigate={navigate} onLogout={handleLogout}>
      {loadError && (
        <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-700">
          {loadError}
        </div>
      )}

      {activeRoute === '/dashboard' && (
        <DashboardView {...common} onNavigate={navigate} onSelectProject={setSelectedProjectId} />
      )}
      {activeRoute === '/proyectos' && (
        <ProjectsView {...common} selectedProjectId={selectedProjectId} onSelectProject={setSelectedProjectId} />
      )}
      {activeRoute === '/seguimiento' && <FieldTrackingView {...common} />}
      {activeRoute === '/gastos' && <ExpensesView {...common} />}
      {activeRoute === '/auditoria' && <AuditLogsView {...common} />}
    </AppShell>
  );
}

function CenteredMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg text-center">
        <h1 className="font-display text-lg font-semibold text-slate-900">{title}</h1>
        {children && <div className="mt-2 text-sm text-slate-600 leading-relaxed">{children}</div>}
      </div>
    </div>
  );
}
