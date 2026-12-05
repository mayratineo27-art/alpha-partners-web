import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Lock, Mail, ShieldCheck } from 'lucide-react';
import { signIn } from '../services/api';
import loginBg from '../assets/login-bg.jpg';
import logoMark from '../assets/logo-mark.png';

/**
 * Cuentas de demostración creadas en Supabase Auth (ver 02_seed.sql). Solo rellenan el correo.
 * Se muestran únicamente en desarrollo (`npm run dev`): en producción no se listan usuarios.
 */
const DEMO_ACCOUNTS = import.meta.env.DEV
  ? [
    {
      email: 'gerencia@alphapartners.test',
      label: 'Gerencia General',
      summary: 'Tablero ejecutivo, márgenes, alertas ≥ 5 %, decisiones y auditoría.',
    },
    {
      email: 'finanzas@alphapartners.test',
      label: 'Finanzas',
      summary: 'Proyectos, importación de presupuesto, gastos y validación de reportes.',
    },
    {
      email: 'residente1@alphapartners.test',
      label: 'Campo · Residente 1',
      summary: 'Sus obras y partidas, reporte de avance e incidencias. Sin montos.',
    },
    {
      email: 'residente2@alphapartners.test',
      label: 'Campo · Residente 2',
      summary: 'Sus obras y partidas, reporte de avance e incidencias. Sin montos.',
    },
  ]
  : [];

interface LoginScreenProps {
  /** Por defecto solo en desarrollo. */
  showDemoAccounts?: boolean;
  /** Aviso al volver al login (p. ej., sesión vencida). */
  notice?: string;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ showDemoAccounts = import.meta.env.DEV, notice }) => {
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    try {
      await signIn(email, password);
      // App detecta la sesión con onAuthStateChange y carga el perfil
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Panel de marca */}
      <div className="relative overflow-hidden lg:w-5/12 bg-slate-900 text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between">
        <img
          src={loginBg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center opacity-40"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-900/60 to-slate-950/90"
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3 text-slate-200">
            <div className="w-10 h-10 rounded-lg bg-white p-1 shadow-sm flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={logoMark}
                alt="Alpha Partners Perú"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight text-white">
              Alpha Partners Perú S.A.C.
            </span>
          </div>

          <div className="mt-12 lg:mt-20 max-w-md">
            <p className="text-xs font-medium text-slate-300 tracking-wide">
              Diseñamos Arte, Construimos Legado
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white leading-tight [text-wrap:balance]">
              Control Físico-Financiero de Proyectos
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-200/90 leading-relaxed">
              Fuente única para presupuestos de obra, avance físico validado, gastos reales, alertas de
              desviación y trazabilidad gerencial.
            </p>
          </div>
        </div>

        <div className="relative z-10 mt-12 pt-8 border-t border-slate-700/70 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-200 leading-relaxed">
              <span className="font-semibold text-white">Confidencialidad por rol (RLS):</span> montos,
              márgenes y costos se muestran solo a quien corresponde.
            </div>
          </div>
          <div className="text-xs text-slate-400">
            Convive con Excel (importación de presupuestos). Los planos y modelos siguen en AutoCAD, Revit,
            SketchUp y V-Ray.
          </div>
        </div>
      </div>

      {/* Formulario */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-lg">
          <div className="mb-8">
            <h2 className="font-display text-2xl font-semibold text-slate-900">Iniciar sesión</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Ingresa con tu cuenta. Tu rol define qué pantallas y datos ves.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Correo
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            {notice && !error && (
              <div role="status" className="p-3 border border-amber-200 bg-amber-50 rounded-lg text-xs text-amber-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <div className="p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 py-3 px-4 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              <span>{isSubmitting ? 'Ingresando…' : 'Ingresar'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Accesos rápidos para la demo del piloto (solo en desarrollo) */}
          {showDemoAccounts && (
          <div className="mt-8 pt-6 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-500 mb-3">
              Cuentas del piloto (datos simulados) — elige una y escribe su contraseña
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_ACCOUNTS.map((acc) => {
                const selected = email.trim().toLowerCase() === acc.email;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setError('');
                      document.getElementById('password')?.focus();
                    }}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white border-slate-900 ring-1 ring-slate-900'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-medium text-slate-900">{acc.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 leading-relaxed">{acc.summary}</div>
                  </button>
                );
              })}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
