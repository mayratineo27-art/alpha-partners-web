import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, Clock, Gavel, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { acknowledgeAlert } from '../services/api';
import type { AppRoute, ViewProps } from '../types/app';
import type { ProjectFinance, ProjectHealth } from '../types/database';
import {
  formatDateShort,
  formatDateTime,
  formatNumber,
  formatPEN,
  formatPct,
  formatSignedPct,
  HEALTH_LABEL,
  healthClass,
  ITEM_ALERT_LABEL,
  itemAlertClass,
} from '../utils/formatters';
import { SERVICE_LINES, TYPOLOGIES, TYPOLOGY_LABEL } from '../utils/catalogs';

interface DashboardViewProps extends ViewProps {
  onNavigate: (route: AppRoute) => void;
  onSelectProject: (projectId: string) => void;
}

const ChartTooltip: React.FC<{ active?: boolean; payload?: Array<{ payload: ProjectFinance }> }> = ({
  active,
  payload,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0].payload;
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-3.5 shadow-sm text-xs space-y-1.5 min-w-[240px]">
      <div className="font-semibold text-slate-900">
        {p.code} · {p.name}
      </div>
      <Row label="Avance físico (validado)" value={formatPct(p.physical_pct)} />
      <Row label="Ejecución financiera" value={formatPct(p.financial_pct)} />
      <Row label="Desviación (valor ganado)" value={formatSignedPct(p.deviation_pct)} strong />
      <Row label="Estado" value={HEALTH_LABEL[p.health]} />
    </div>
  );
};

const Row: React.FC<{ label: string; value: string; strong?: boolean }> = ({ label, value, strong }) => (
  <div className="flex justify-between gap-4 text-slate-600">
    <span>{label}</span>
    <span className={`font-mono-num ${strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{value}</span>
  </div>
);

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  data,
  profileName,
  onDataMutated,
  onNavigate,
  onSelectProject,
}) => {
  const isGerencia = currentUser.role === 'gerencia';
  const { delegation, auditLogs } = data;

  // ---------- Filtros (RF-09): proyecto y estado de salud ----------
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [healthFilter, setHealthFilter] = useState<'all' | ProjectHealth>('all');
  const [lineFilter, setLineFilter] = useState('all');
  const [typologyFilter, setTypologyFilter] = useState('all');
  const visibleIds = useMemo(() => {
    const byId = new Map(data.projects.map((p) => [p.id, p]));
    return new Set(
      data.projectFinance
        .filter((p) => {
          const proj = byId.get(p.id);
          return (
            (projectFilter === 'all' || p.id === projectFilter) &&
            (healthFilter === 'all' || p.health === healthFilter) &&
            (lineFilter === 'all' || p.service_line === lineFilter) &&
            (typologyFilter === 'all' || proj?.typology === typologyFilter)
          );
        })
        .map((p) => p.id),
    );
  }, [data.projectFinance, data.projects, projectFilter, healthFilter, lineFilter, typologyFilter]);
  const isFiltered = projectFilter !== 'all' || healthFilter !== 'all' || lineFilter !== 'all' || typologyFilter !== 'all';
  const projectFinance = data.projectFinance.filter((p) => visibleIds.has(p.id));
  const itemFinance = data.itemFinance.filter((i) => visibleIds.has(i.project_id));
  const margins = data.margins.filter((m) => visibleIds.has(m.id));
  const fieldUpdates = data.fieldUpdates.filter((u) => visibleIds.has(u.project_id));

  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [decision, setDecision] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');

  // Sumas de cartera (solo totales para mostrar; los indicadores vienen de las vistas)
  const totalBac = projectFinance.reduce((s, p) => s + Number(p.bac), 0);
  const totalAc = projectFinance.reduce((s, p) => s + Number(p.ac), 0);
  const totalCommitted = projectFinance.reduce((s, p) => s + Number(p.committed), 0);
  const inAlert = projectFinance.filter((p) => p.health === 'alerta');
  const pendingValidation = projectFinance.filter((p) => p.health === 'pendiente_validacion');
  const pendingUpdates = fieldUpdates.filter((u) => u.status === 'pendiente');
  const overdueIncidents = projectFinance.reduce((s, p) => s + Number(p.overdue_incidents), 0);

  const projectAlerts = projectFinance.filter((p) => p.health !== 'ok');
  const itemAlerts = itemFinance.filter((i) => i.alert !== 'ok');

  const lastDecision = (projectId: string) =>
    auditLogs.find((l) => l.action === 'acknowledge_alert' && l.entity_id === projectId);

  const itemLabel = (itemId: string) => {
    const it = itemFinance.find((i) => i.id === itemId);
    return it ? `${it.code} ${it.description}` : 'Partida';
  };

  const handleDecision = async (projectId: string) => {
    if (!decision.trim()) {
      setActionError('Escribe la decisión o plan de acción.');
      return;
    }
    try {
      setActionError('');
      await acknowledgeAlert(projectId, decision.trim());
      setDecidingId(null);
      setDecision('');
      await onDataMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo registrar la decisión.');
    }
  };

  if (data.projectFinance.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto mt-8">
        <h2 className="font-display text-lg font-semibold text-slate-900">Aún no hay proyectos</h2>
        <p className="mt-2 text-sm text-slate-600">
          Registra un proyecto e importa su presupuesto en “Proyectos y Partidas”.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/proyectos')}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          Ir a Proyectos <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Avance físico validado vs. ejecución financiera · Alerta si la desviación es ≥ umbral del proyecto
          </p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">
            {isGerencia ? 'Resumen Ejecutivo' : 'Resumen Operativo'}
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/gastos')}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
          >
            Gastos y aprobaciones
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/seguimiento')}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            {`Validar reportes (${pendingUpdates.length})`}
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col md:flex-row md:items-center gap-3">
        <span className="text-xs font-medium text-slate-500">Filtrar tablero</span>
        <label className="flex items-center gap-2 text-xs text-slate-700">
          Proyecto
          <select
            aria-label="Filtrar por proyecto"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
          >
            <option value="all">Todos</option>
            {data.projectFinance.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-700">
          Estado
          <select
            aria-label="Filtrar por estado de salud"
            value={healthFilter}
            onChange={(e) => setHealthFilter(e.target.value as 'all' | ProjectHealth)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
          >
            <option value="all">Todos</option>
            {(Object.keys(HEALTH_LABEL) as ProjectHealth[]).map((h) => (
              <option key={h} value={h}>
                {HEALTH_LABEL[h]}
              </option>
            ))}
          </select>
        </label>
        <select
          aria-label="Filtrar por línea de servicio"
          value={lineFilter}
          onChange={(e) => setLineFilter(e.target.value)}
          className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
        >
          <option value="all">Todas las líneas</option>
          {SERVICE_LINES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar por tipología"
          value={typologyFilter}
          onChange={(e) => setTypologyFilter(e.target.value)}
          className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
        >
          <option value="all">Todas las tipologías</option>
          {TYPOLOGIES.map((t) => (
            <option key={t} value={t}>
              {TYPOLOGY_LABEL[t]}
            </option>
          ))}
        </select>
        {isFiltered && (
          <button
            type="button"
            onClick={() => {
              setProjectFilter('all');
              setHealthFilter('all');
              setLineFilter('all');
              setTypologyFilter('all');
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer md:ml-auto"
          >
            Quitar filtros
          </button>
        )}
      </div>

      {projectFinance.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Ningún proyecto coincide con los filtros.
        </div>
      ) : (
      <>
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi title="Presupuesto de obra" value={formatPEN(totalBac)} foot={`${projectFinance.length} proyectos`} />
        <Kpi
          title="Gasto aprobado"
          value={formatPEN(totalAc)}
          foot={`Comprometido (pendiente): ${formatPEN(totalCommitted)}`}
        />
        {isGerencia ? (
          <Kpi
            title="Actividades delegadas"
            value={formatPct(delegation?.delegated_pct ?? null)}
            foot={
              delegation
                ? `${delegation.delegated_actions} de ${delegation.total_actions} acciones las hicieron Finanzas o Campo`
                : 'Sin datos'
            }
            icon={<Users className="w-3.5 h-3.5" />}
          />
        ) : (
          <Kpi
            title="Reportes por validar"
            value={String(pendingUpdates.length)}
            valueClass={pendingUpdates.length > 0 ? 'text-amber-700' : 'text-emerald-700'}
            foot={`Incidencias vencidas (> 48 h): ${overdueIncidents}`}
          />
        )}
        <Kpi
          title="Proyectos en alerta"
          value={`${inAlert.length} de ${projectFinance.length}`}
          valueClass={inAlert.length > 0 ? 'text-red-700' : 'text-emerald-700'}
          foot={`${pendingValidation.length} con datos pendientes de validación`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Gráfico */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Avance físico vs. ejecución financiera
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            El avance cuenta solo si Finanzas o Gerencia validaron el reporte de campo.
          </p>
          <div className="flex-1 min-h-[290px] w-full">
            <ResponsiveContainer width="100%" height={290}>
              <BarChart data={projectFinance} margin={{ top: 10, right: 16, left: -12, bottom: 10 }} barGap={8}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="code"
                  tick={{ fill: '#334155', fontSize: 12, fontWeight: 500 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f8fafc' }} />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} iconType="square" />
                <Bar dataKey="physical_pct" name="% Avance físico" fill="#0f172a" radius={[4, 4, 0, 0]} maxBarSize={48} />
                <Bar
                  dataKey="financial_pct"
                  name="% Ejecución financiera"
                  fill="#0284c7"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Alertas */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Alertas</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isGerencia ? 'Gerencia decide solo sobre estas excepciones' : 'Proyectos y partidas fuera de control'}
              </p>
            </div>
            <span className="font-mono-num text-xs font-semibold text-red-700">
              {projectAlerts.length + itemAlerts.length} activas
            </span>
          </div>

          {actionError && (
            <div className="mb-3 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{actionError}</div>
          )}

          {projectAlerts.length + itemAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mb-2" />
              <p className="text-sm font-medium text-slate-900">Sin desviaciones</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-y-auto max-h-[340px] pr-1">
              {projectAlerts.map((p) => {
                const last = lastDecision(p.id);
                return (
                  <div key={p.id} className="py-3.5 first:pt-0 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-slate-500">
                          <span className="font-mono-num font-semibold text-slate-900">{p.code}</span> · Proyecto
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectProject(p.id);
                            onNavigate('/proyectos');
                          }}
                          className="mt-0.5 text-sm font-medium text-slate-900 hover:underline text-left cursor-pointer"
                        >
                          {p.name}
                        </button>
                      </div>
                      <span className={`text-xs font-mono-num font-semibold whitespace-nowrap ${healthClass(p.health)}`}>
                        {p.health === 'alerta' ? formatSignedPct(p.deviation_pct) : `${p.pending_updates} pendientes`}
                      </span>
                    </div>
                    <p className={`text-xs font-medium ${healthClass(p.health)}`}>
                      {HEALTH_LABEL[p.health]}
                      {p.health === 'pendiente_validacion' &&
                        ' — no se alerta hasta validar los reportes (la desviación actual no es confiable)'}
                    </p>

                    {isGerencia && p.health === 'alerta' && (
                      <div className="text-xs">
                        {last && (
                          <p className="text-slate-500 mb-1.5">
                            Última decisión ({formatDateTime(last.created_at)}):{' '}
                            <span className="text-slate-800">{String(last.new_data?.decision ?? '')}</span>
                          </p>
                        )}
                        {decidingId === p.id ? (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={decision}
                              onChange={(e) => setDecision(e.target.value)}
                              placeholder="Ej.: Congelar adicionales y renegociar fachada"
                              className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setDecidingId(null)}
                                className="px-2.5 py-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDecision(p.id)}
                                className="px-3 py-1.5 font-medium text-white bg-slate-900 rounded-md cursor-pointer"
                              >
                                Registrar decisión
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setDecidingId(p.id);
                              setDecision('');
                            }}
                            className="inline-flex items-center gap-1 font-medium text-slate-900 underline cursor-pointer"
                          >
                            <Gavel className="w-3.5 h-3.5" /> Registrar decisión (queda en auditoría)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {itemAlerts.map((i) => (
                <div key={i.id} className="py-3 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 text-xs text-slate-500">
                      <span className="font-mono-num font-semibold text-slate-900">{i.project_code}</span> · Partida{' '}
                      {i.code}
                      <div className="text-sm font-medium text-slate-900">{i.description}</div>
                    </div>
                    <span className={`inline-flex items-center gap-1 text-xs font-mono-num font-semibold ${itemAlertClass(i.alert)}`}>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {formatSignedPct(i.deviation_pct)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 font-mono-num">
                    {ITEM_ALERT_LABEL[i.alert]} · Avance {formatPct(i.progress_pct, 0)} · Consumo{' '}
                    {formatPct(i.consumption_pct)} · Gasto {formatPEN(i.ac)} de {formatPEN(i.budget_amount)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Indicadores de éxito del informe */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">Indicadores de éxito por proyecto</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Desviación costo-presupuesto, avance físico vs. financiero, tiempo de actualización e incidencias vencidas
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-5 font-medium">Proyecto</th>
                <th className="py-3 px-4 font-medium text-right">Avance físico</th>
                <th className="py-3 px-4 font-medium text-right">Ejecución fin.</th>
                <th className="py-3 px-4 font-medium text-right">Desviación</th>
                <th className="py-3 px-4 font-medium text-right">Validación prom.</th>
                <th className="py-3 px-4 font-medium text-right">Incid. vencidas</th>
                <th className="py-3 px-4 font-medium">Último reporte</th>
                <th className="py-3 px-5 font-medium">Salud</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projectFinance.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-3 px-5">
                    <div className="font-mono-num text-xs font-semibold text-slate-900">{p.code}</div>
                    <div className="text-xs text-slate-600 max-w-[260px] truncate">{p.name}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">{formatPct(p.physical_pct)}</td>
                  <td className="py-3 px-4 text-right font-mono-num">{formatPct(p.financial_pct)}</td>
                  <td className={`py-3 px-4 text-right font-mono-num font-semibold ${healthClass(p.health)}`}>
                    {formatSignedPct(p.deviation_pct)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                    {p.avg_validation_hours === null ? `${p.pending_updates} pend.` : `${formatNumber(p.avg_validation_hours, 1)} h`}
                  </td>
                  <td className={`py-3 px-4 text-right font-mono-num ${p.overdue_incidents > 0 ? 'text-red-700 font-semibold' : ''}`}>
                    {p.overdue_incidents}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">{formatDateShort(p.last_report_date)}</td>
                  <td className={`py-3 px-5 text-xs font-medium ${healthClass(p.health)}`}>{HEALTH_LABEL[p.health]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Márgenes: solo gerencia */}
      {isGerencia && margins.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900">Márgenes (confidencial · solo Gerencia)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Costo final estimado = presupuesto × gasto aprobado ÷ valor ganado
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-5 font-medium">Proyecto</th>
                  <th className="py-3 px-4 font-medium text-right">Contrato</th>
                  <th className="py-3 px-4 font-medium text-right">Presupuesto</th>
                  <th className="py-3 px-4 font-medium text-right">Margen contratado</th>
                  <th className="py-3 px-4 font-medium text-right">Costo final estimado</th>
                  <th className="py-3 px-5 font-medium text-right">Margen proyectado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {margins.map((m) => {
                  const drop = (m.projected_margin_pct ?? 0) < (m.planned_margin_pct ?? 0) - 1;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-3 px-5 font-mono-num text-xs font-semibold text-slate-900">{m.code}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatPEN(m.contract_amount)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatPEN(m.bac)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatPct(m.planned_margin_pct)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatPEN(m.eac)}</td>
                      <td className={`py-3 px-5 text-right font-mono-num font-semibold ${drop ? 'text-red-700' : 'text-emerald-700'}`}>
                        {formatPct(m.projected_margin_pct)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cola de reportes pendientes */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">Reportes de campo pendientes</h3>
            <p className="text-xs text-slate-500 mt-0.5">Los valida Finanzas; solo el avance validado entra en los indicadores</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/seguimiento')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 cursor-pointer whitespace-nowrap"
          >
            {isGerencia ? 'Ver detalle' : 'Ir a validar'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        {pendingUpdates.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <ClipboardCheck className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
            No hay reportes pendientes.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pendingUpdates.slice(0, 6).map((u) => (
              <li key={u.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900">{itemLabel(u.budget_item_id)}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {profileName(u.reported_by)} · {formatDateTime(u.created_at)}
                  </div>
                </div>
                <span className="font-mono-num text-sm font-semibold text-slate-900">
                  {formatPct(u.progress_pct_reported, 0)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      </>
      )}
    </div>
  );
};

const Kpi: React.FC<{
  title: string;
  value: string;
  foot: string;
  valueClass?: string;
  icon?: React.ReactNode;
}> = ({ title, value, foot, valueClass = 'text-slate-900', icon }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5">
    <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
      {icon}
      {title}
    </div>
    <div className={`mt-2 font-mono-num text-2xl font-semibold ${valueClass}`}>{value}</div>
    <div className="mt-2 text-xs text-slate-500">{foot}</div>
  </div>
);
