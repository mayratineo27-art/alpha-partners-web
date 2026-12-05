import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---- Supabase simulado: nunca se llama a la base real ----
const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  upload: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  PHOTO_BUCKET: 'fotos-obra',
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signOut: vi.fn(),
      getUser: mocks.getUser,
    },
    from: mocks.from,
    rpc: mocks.rpc,
    storage: { from: () => ({ upload: mocks.upload }) },
  },
}));

import * as api from './api';

type Result = { data: unknown; error: { message: string; code?: string } | null };

/** Constructor de consultas encadenable (select().eq().order()...) que resuelve con `result`. */
function query(result: Result) {
  const calls: Record<string, unknown[][]> = {};
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit', 'insert', 'single', 'maybeSingle']) {
    builder[m] = (...args: unknown[]) => {
      (calls[m] ??= []).push(args);
      return builder;
    };
  }
  builder.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return { builder, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('signIn', () => {
  it('quita espacios del correo y no lanza error si Supabase acepta', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: null });
    await api.signIn('  finanzas@alphapartners.test ', 'clave');
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: 'finanzas@alphapartners.test',
      password: 'clave',
    });
  });

  it('traduce credenciales inválidas a un mensaje en español', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    await expect(api.signIn('a@b.test', 'x')).rejects.toThrow('Correo o contraseña incorrectos.');
  });

  it('muestra tal cual otros errores (p. ej. correo sin confirmar)', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: { message: 'Email not confirmed' } });
    await expect(api.signIn('a@b.test', 'x')).rejects.toThrow('Email not confirmed');
  });
});

describe('traducción de errores de la base', () => {
  it.each([
    [{ code: '42501', message: 'new row violates row-level security policy' }, 'No tienes permiso para esta acción con tu rol.'],
    [{ code: '23505', message: 'duplicate key' }, 'Ya existe un registro con ese código o comprobante.'],
    [{ code: '23503', message: 'foreign key violation' }, 'La partida o el proyecto seleccionado no es válido.'],
    [{ code: '23514', message: 'check constraint' }, 'Datos inválidos: revisa montos, porcentajes y motivos.'],
    [{ message: 'JWT expired' }, 'Tu sesión expiró. Vuelve a iniciar sesión.'],
    [{ code: 'P0001', message: 'Proyecto no existe' }, 'Proyecto no existe'],
  ])('%o → "%s"', async (error, expected) => {
    mocks.from.mockReturnValue(query({ data: null, error }).builder);
    await expect(api.getProjects()).rejects.toThrow(expected);
  });
});

describe('lecturas', () => {
  it('getProjects ordena por código y devuelve [] si no hay datos', async () => {
    const q = query({ data: null, error: null });
    mocks.from.mockReturnValue(q.builder);
    await expect(api.getProjects()).resolves.toEqual([]);
    expect(mocks.from).toHaveBeenCalledWith('projects');
    expect(q.calls.order).toEqual([['code']]);
  });

  it('getItemFinance filtra por proyecto solo si se indica', async () => {
    const q = query({ data: [{ id: 'i1' }], error: null });
    mocks.from.mockReturnValue(q.builder);
    await api.getItemFinance('p1');
    expect(q.calls.eq).toEqual([['project_id', 'p1']]);

    const q2 = query({ data: [], error: null });
    mocks.from.mockReturnValue(q2.builder);
    await api.getItemFinance();
    expect(q2.calls.eq).toBeUndefined();
  });

  it('getMyProfile devuelve null sin sesión, sin consultar la tabla', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(api.getMyProfile()).resolves.toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('getMyProfile usa el id de la sesión sin volver a consultar Auth', async () => {
    const q = query({ data: { id: 'u-9', role: 'campo' }, error: null });
    mocks.from.mockReturnValue(q.builder);
    await expect(api.getMyProfile('u-9')).resolves.toEqual({ id: 'u-9', role: 'campo' });
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(q.calls.eq).toEqual([['id', 'u-9']]);
  });

  it('getMyProfile informa el error real si Auth falla (no dice "sin perfil")', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'Lock timeout' } });
    await expect(api.getMyProfile()).rejects.toThrow('No se pudo verificar la sesión: Lock timeout');
  });

  it('getMyProfile: "permission denied" (petición sin sesión) se reporta como sesión vencida', async () => {
    const q = query({ data: null, error: { code: '42501', message: 'permission denied for table profiles' } });
    mocks.from.mockReturnValue(q.builder);
    const err = await api.getMyProfile('u-9').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(api.SessionExpiredError);
    expect((err as Error).message).toBe('Tu sesión expiró. Vuelve a iniciar sesión.');
  });

  it('un bloqueo de RLS sigue siendo "sin permiso", no sesión vencida', async () => {
    const q = query({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    mocks.from.mockReturnValue(q.builder);
    const err = await api.getMyProfile('u-9').catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(api.SessionExpiredError);
    expect((err as Error).message).toBe('No tienes permiso para esta acción con tu rol.');
  });

  it('getMyProfile busca el perfil del usuario autenticado', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u-1' } } });
    const profile = { id: 'u-1', full_name: 'Lucía Ramos', role: 'finanzas' };
    const q = query({ data: profile, error: null });
    mocks.from.mockReturnValue(q.builder);
    await expect(api.getMyProfile()).resolves.toEqual(profile);
    expect(mocks.from).toHaveBeenCalledWith('profiles');
    expect(q.calls.eq).toEqual([['id', 'u-1']]);
  });
});

describe('acciones', () => {
  it('createExpense limpia el proveedor, pone el comprobante en mayúsculas y RUC vacío → null', async () => {
    const q = query({ data: null, error: null });
    mocks.from.mockReturnValue(q.builder);
    await api.createExpense({
      project_id: 'p1',
      budget_item_id: 'b1',
      expense_date: '2026-12-01',
      category: 'material',
      supplier: '  Aceros SAC ',
      supplier_ruc: '   ',
      doc_type: 'factura',
      doc_number: ' f001-123 ',
      amount: 1500,
      status: 'pendiente',
    });
    expect(q.calls.insert[0][0]).toMatchObject({
      supplier: 'Aceros SAC',
      doc_number: 'F001-123',
      supplier_ruc: null,
    });
  });

  it('createFieldUpdate envía photo_urls vacío si no hay fotos', async () => {
    const q = query({ data: null, error: null });
    mocks.from.mockReturnValue(q.builder);
    await api.createFieldUpdate({ project_id: 'p1', budget_item_id: 'b1', progress_pct_reported: 40 });
    expect(q.calls.insert[0][0]).toMatchObject({ photo_urls: [] });
  });

  it('validateFieldUpdate envía comentario null si está vacío', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await api.validateFieldUpdate('f1', 'validado', '   ');
    expect(mocks.rpc).toHaveBeenCalledWith('validate_field_update', {
      p_id: 'f1',
      p_status: 'validado',
      p_comment: null,
    });
  });

  it('reviewExpense propaga el error de sobregiro y se reconoce como tal', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'SOBREGIRO: la partida quedaría en S/ 120 de S/ 100.' },
    });
    const err = await api.reviewExpense('e1', 'aprobado').catch((e: unknown) => e);
    expect(api.isOverBudgetError(err)).toBe(true);
    expect(api.isOverBudgetError(new Error('otro'))).toBe(false);
    expect(api.isOverBudgetError('SOBREGIRO')).toBe(false);
  });

  it('importBudget devuelve el número de partidas importadas', async () => {
    mocks.rpc.mockResolvedValue({ data: 5, error: null });
    const rows = [{ code: '01', description: 'Trazo', unit: 'glb', quantity: 1, unit_cost: 500 }];
    await expect(api.importBudget('p1', 'presupuesto.csv', rows)).resolves.toBe(5);
    expect(mocks.rpc).toHaveBeenCalledWith('import_budget', {
      p_project: 'p1',
      p_file_name: 'presupuesto.csv',
      p_items: rows,
    });
  });
});

describe('uploadFieldPhoto', () => {
  it('exige sesión', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(api.uploadFieldPhoto(new File(['x'], 'a.jpg'))).rejects.toThrow('Sesión no válida.');
  });

  it('guarda en <uid>/<timestamp>-<nombre seguro>', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u-9' } } });
    mocks.upload.mockResolvedValue({ error: null });
    const path = await api.uploadFieldPhoto(new File(['x'], 'foto losa #4 (1).jpg', { type: 'image/jpeg' }));
    expect(path).toMatch(/^u-9\/\d+-foto_losa__4__1_\.jpg$/);
  });

  it('explica cuando falta el bucket', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'u-9' } } });
    mocks.upload.mockResolvedValue({ error: { message: 'Bucket not found' } });
    await expect(api.uploadFieldPhoto(new File(['x'], 'a.jpg'))).rejects.toThrow(/bucket de fotos/);
  });
});
