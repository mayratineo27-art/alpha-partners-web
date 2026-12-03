import type {
  AuditLog,
  CampoItem,
  CampoProject,
  CostExpense,
  Delegation,
  FieldUpdate,
  ItemFinance,
  Profile,
  Project,
  ProjectFinance,
  ProjectMargins,
} from './database';

/** Datos cargados según el rol. Lo que un rol no puede leer llega vacío (RLS). */
export interface AppData {
  profiles: Profile[];
  // gerencia y finanzas
  projects: Project[];
  projectFinance: ProjectFinance[];
  itemFinance: ItemFinance[];
  // solo gerencia
  margins: ProjectMargins[];
  delegation: Delegation | null;
  auditLogs: AuditLog[];
  // solo campo
  campoProjects: CampoProject[];
  campoItems: CampoItem[];
  // todos (filtrado por RLS)
  fieldUpdates: FieldUpdate[];
  expenses: CostExpense[];
}

export const EMPTY_DATA: AppData = {
  profiles: [],
  projects: [],
  projectFinance: [],
  itemFinance: [],
  margins: [],
  delegation: null,
  auditLogs: [],
  campoProjects: [],
  campoItems: [],
  fieldUpdates: [],
  expenses: [],
};

export type AppRoute = '/dashboard' | '/proyectos' | '/seguimiento' | '/gastos' | '/auditoria';

/** Props comunes que App pasa a cada pantalla */
export interface ViewProps {
  currentUser: import('./database').Profile;
  data: AppData;
  /** Nombre visible de un perfil por id (staff ve todos; campo solo el suyo) */
  profileName: (id: string | null | undefined) => string;
  /** Vuelve a cargar los datos desde Supabase tras una acción */
  onDataMutated: () => Promise<void>;
}
