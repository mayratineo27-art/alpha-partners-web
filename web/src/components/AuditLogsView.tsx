import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, Info, Lock, Search, ShieldAlert } from 'lucide-react';
import type { ViewProps } from '../types/app';
import type { AuditLog, UserRole } from '../types/database';
import { formatDateTime, formatPEN, getRoleLabel } from '../utils/formatters';

type Severity = 'info' | 'warning' | 'critical';

const ENTITY_LABEL: Record<string, string> = {
  projects: 'Proyecto',
  budget_items: 'Partida',
  field_updates: 'Reporte de campo',
  cost_expenses: 'Gasto',
  profiles: 'Perfil',
};

/** Convierte un registro de audit_logs en texto legible y severidad */
function describe(log: AuditLog): { action: string; detail: string; severity: Severity } {
  const n = (log.new_data ?? {}) as Record<string, unknown>;
  const o = (log.old_data ?? {}) as Record<string, unknown>;
  const entity = ENTITY_LABEL[log.entity] ?? log.entity;

  switch (log.action) {
    case 'import_excel':
      return { action: 'Importación de presupuesto', detail: `Archivo ${String(n.archivo ?? '')} · ${String(n.partidas ?? '')} partidas`, severity: 'warning' };
    case 'acknowledge_alert': {
      const kpi = (n.kpi ?? {}) as Record<string, unknown>;
      return {
        action: 'Decisión gerencial ante alerta',
        detail: `${String(kpi.code ?? '')} · desviación ${String(kpi.deviation_pct ?? '—')} % · ${String(n.decision ?? '')}`,
        severity: 'critical',
      };
    }
    case 'approve_over_budget':
      return { action: 'Aprobación de sobregiro', detail: 'Gasto que excede el presupuesto de la partida', severity: 'critical' };
    case 'alert_raised':
      return { action: 'Alerta de desviación', detail: `Desviación ${String(n.desviacion_pct ?? '')} % (umbral ${String(n.umbral ?? '')} %)`, severity: 'critical' };
    case 'insert':
      if (log.entity === 'cost_expenses')
        return { action: 'Registro de gasto', detail: `${String(n.doc_number ?? '')} · ${String(n.supplier ?? '')} · ${formatPEN(Number(n.amount ?? 0))} · ${String(n.status ?? '')}`, severity: 'info' };
      if (log.entity === 'field_updates')
        return { action: 'Reporte de campo', detail: `Avance reportado ${String(n.progress_pct_reported ?? '')} %${n.incident_type ? ` · incidencia ${String(n.incident_type)}` : ''}`, severity: n.incident_type ? 'warning' : 'info' };
      if (log.entity === 'projects')
        return { action: 'Alta de proyecto', detail: `${String(n.code ?? '')} · ${String(n.name ?? '')}`, severity: 'info' };
      return { action: `Alta de ${entity.toLowerCase()}`, detail: String(n.code ?? n.description ?? ''), severity: 'info' };
    case 'update': {
      if (o.status !== undefined && n.status !== undefined && o.status !== n.status) {
        const st = String(n.status);
        const bad = st === 'rechazado' || st === 'anulado' || st === 'observado';
        const reason = n.rejection_reason ?? n.validation_comment;
        return {
          action: `${entity}: ${String(o.status)} → ${st}`,
          detail: `${String(n.doc_number ?? n.code ?? '')}${reason ? ` · ${String(reason)}` : ''}`,
          severity: bad ? 'warning' : 'info',
        };
      }
      if (log.entity === 'profiles' && o.role !== n.role)
        return { action: 'Cambio de rol', detail: `${String(n.full_name ?? '')}: ${String(o.role)} → ${String(n.role)}`, severity: 'critical' };
      if (log.entity === 'budget_items' && o.progress_pct !== n.progress_pct)
        return { action: 'Avance validado de partida', detail: `${String(n.code ?? '')}: ${String(o.progress_pct)} % → ${String(n.progress_pct)} %`, severity: 'info' };
      return { action: `Actualización de ${entity.toLowerCase()}`, detail: String(n.code ?? n.name ?? ''), severity: 'info' };
    }
    case 'delete':
      return { action: `Eliminación de ${entity.toLowerCase()}`, detail: String(o.code ?? o.doc_number ?? ''), severity: 'critical' };
    default:
      return { action: log.action, detail: entity, severity: 'info' };
  }
}

export const AuditLogsView: React.FC<ViewProps> = ({ currentUser, data, profileName }) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [sevFilter, setSevFilter] = useState<'all' | Severity>('all');

  const roleOf = useMemo(() => new Map(data.profiles.map((p) => [p.id, p.role])), [data.profiles]);
  const rows = useMemo(
    () => data.auditLogs.map((l) => ({ log: l, ...describe(l), role: l.actor_id ? roleOf.get(l.actor_id) : undefined })),
    [data.auditLogs, roleOf],
  );

  if (currentUser.role !== 'gerencia') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto mt-8">
        <Lock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-lg font-semibold text-slate-900">Acceso exclusivo de Gerencia</h2>
      </div>
    );
  }

  const filtered = rows.filter((r) => {
    if (roleFilter !== 'all' && r.role !== roleFilter) return false;
    if (sevFilter !== 'all' && r.severity !== sevFilter) return false;
    const q = search.toLowerCase();
    return !q || r.action.toLowerCase().includes(q) || r.detail.toLowerCase().includes(q) || profileName(r.log.actor_id).toLowerCase().includes(q);
  });

  const exportCsv = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = filtered.map((r) =>
      [r.log.created_at, esc(profileName(r.log.actor_id)), r.role ?? 'sistema', r.severity, esc(r.action), esc(r.detail)].join(','),
    );
    const blob = new Blob(['﻿' + ['fecha_hora,usuario,rol,severidad,accion,detalle', ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditoria_alpha_partners_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Registrado automáticamente por la base de datos: quién hizo qué y cuándo
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">Auditoría</h2>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-lg cursor-pointer"
        >
          <Download className="w-4 h-4" /> Exportar CSV
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por usuario, acción o detalle…"
            className="w-full pl-10 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={roleFilter}
            onChange={setRoleFilter}
            options={[
              ['all', 'Todos'],
              ['gerencia', 'Gerencia'],
              ['finanzas', 'Finanzas'],
              ['campo', 'Campo'],
            ]}
          />
          <Segmented
            value={sevFilter}
            onChange={setSevFilter}
            options={[
              ['all', 'Toda severidad'],
              ['critical', 'Crítico'],
              ['warning', 'Advertencia'],
              ['info', 'Info'],
            ]}
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-5 font-medium">Fecha y hora</th>
                <th className="py-3 px-4 font-medium">Usuario</th>
                <th className="py-3 px-4 font-medium">Severidad</th>
                <th className="py-3 px-4 font-medium">Acción</th>
                <th className="py-3 px-5 font-medium">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    Sin registros para estos filtros.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.log.id} className="hover:bg-slate-50 align-top">
                    <td className="py-3.5 px-5 font-mono-num text-xs text-slate-600 whitespace-nowrap">{formatDateTime(r.log.created_at)}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{profileName(r.log.actor_id)}</div>
                      <div className="text-xs text-slate-500">{r.role ? getRoleLabel(r.role) : 'Sistema'}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {r.severity === 'critical' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                          <ShieldAlert className="w-3.5 h-3.5" /> Crítico
                        </span>
                      ) : r.severity === 'warning' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" /> Advertencia
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                          <Info className="w-3.5 h-3.5" /> Info
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">{r.action}</td>
                    <td className="py-3.5 px-5 text-xs text-slate-600 leading-relaxed max-w-lg">{r.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<[T, string]>;
}) {
  return (
    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
            value === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
