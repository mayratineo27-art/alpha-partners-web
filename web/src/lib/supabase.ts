import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** true si faltan las variables de entorno (se muestra una pantalla de configuración) */
export const isSupabaseConfigured = Boolean(url && anonKey);

// Solo la anon key va en el frontend. La seguridad la imponen RLS y las RPC en la base.
// Nunca usar la service_role key aquí.
export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Bucket privado para fotos de obra (ver 00_LEEME.md / política de Storage de Piero) */
export const PHOTO_BUCKET = 'fotos-obra';
