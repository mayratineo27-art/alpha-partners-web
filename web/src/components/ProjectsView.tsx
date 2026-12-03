import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, FileSpreadsheet, FolderKanban, FolderPlus, MapPin, Search, ShieldCheck } from 'lucide-react';
import { getBudgetItems } from '../services/api';
import type { ViewProps } from '../types/app';
import type { BudgetItem, ItemFinance } from '../types/database';
import {
  FIELD_STATUS_LABEL,
  formatDateShort,
  formatNumber,
  formatPEN,
  formatPct,
  formatSignedPct,
  HEALTH_LABEL,
  healthClass,
  ITEM_ALERT_LABEL,
  itemAlertClass,
  PROJECT_STATUS_LABEL,
} from '../utils/formatters';
import { CsvImportModal } from './CsvImportModal';
import { NewProjectModal } from './NewProjectModal';

interface ProjectsViewProps extends ViewProps {
  selectedProjectId: string;
  onSelectProject: (projectId: string) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = (props) =>
  props.currentUser.role === 'campo' ? <CampoProjects {...props} /> : <StaffProjects {...props} />;

// ======================= Gerencia y Finanzas =======================
const StaffProjects: React.FC<ProjectsViewProps> = ({
  data,
  profileName,
  onDataMutated,
  selectedProjectId,
  onSelectProject,
}) => {
  const { projects, projectFinance, itemFinance, profiles } = data;
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'alert' | 'ok'>('all');
  const [importOpen, setImportOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [toast, setToast] = useState('');

  const active = projects.find((p) => p.id === selectedProjectId) ?? projects[0];
  const financeById = useMemo(() => new Map(projectFinance.map((f) => [f.id, f])), [projectFinance]);
  const itemFinanceById = useMemo(() => new Map(itemFinance.map((i) => [i.id, i])), [itemFinance]);
  const residents = profiles.filter((p) => p.role === 'campo' && p.active);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setLoadingItems(true);
    getBudgetItems(active.id)
      .then((list) => !cancelled && setItems(list))
      .catch(() => !cancelled && setItems([]))
      .finally(() => !cancelled && setLoadingItems(false));
    return () => {
      cancelled = true;
    };
  }, [active?.id, itemFinance]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 6000);
  };

  const rows = items
    .map((it) => ({ it, fin: itemFinanceById.get(it.id) as ItemFinance | undefined }))
    .filter(({ it, fin }) => {
      const q = search.toLowerCase();
      if (q && !it.code.toLowerCase().includes(q) && !it.description.toLowerCase().includes(q)) return false;
      if (filter === 'all') return true;
      const isAlert = fin ? fin.alert !== 'ok' : false;
      return filter === 'alert' ? isAlert : !isAlert;
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Cartera de proyectos y presupuesto por partida (actividad de obra)</p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">Proyectos y Partidas</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" /> Nuevo proyecto
          </button>
          <button
            type="button"
            disabled={projects.length === 0}
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" /> Importar presupuesto (Excel/CSV)
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {toast}
        </div>
      )}

      {projects.length === 0 ? (
        <EmptyState text="Aún no hay proyectos. Crea el primero con “Nuevo proyecto”." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((p) => {
            const f = financeById.get(p.id);
            const selected = p.id === active?.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProject(p.id)}
                className={`text-left bg-white rounded-xl p-5 border transition-colors cursor-pointer ${
                  selected ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 truncate">
                      <span className="font-mono-num font-semibold text-slate-900">{p.code}</span> · {p.client}
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-slate-900">{p.name}</h3>
                  </div>
                  {f && (
                    <span className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${healthClass(f.health)}`}>
                      {f.health === 'ok' ? <CheckCircle2 className="w-3.5 h-3.5" /> : f.health === 'alerta' ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                      {f.health === 'alerta' ? formatSignedPct(f.deviation_pct) : HEALTH_LABEL[f.health]}
                    </span>
                  )}
                </div>
                <div className="mt-2 text-xs text-slate-500">{p.service_line}</div>
                <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{p.location ?? 'Sin ubicación'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{PROJECT_STATUS_LABEL[p.status]}</span>
                </div>
                {f && (
                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-2.5">
                    <Bar label="Avance físico (validado)" pct={f.physical_pct} color="bg-slate-900" />
                    <Bar
                      label={`Ejecución financiera · ${formatPEN(f.ac)} de ${formatPEN(f.bac)}`}
                      pct={f.financial_pct}
                      color={f.health === 'alerta' ? 'bg-red-600' : 'bg-sky-600'}
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {active && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500">
                <span className="font-mono-num font-semibold text-slate-900">{active.code}</span> · Residente:{' '}
                {active.resident_id ? profileName(active.resident_id) : 'sin asignar'} · Fin planificado:{' '}
                {formatDateShort(active.end_date_planned)} · Umbral {formatPct(active.alert_threshold_pct, 1)}
              </div>
              <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900">Partidas — {active.name}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SearchBox value={search} onChange={setSearch} />
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'alert', 'ok'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilter(k)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      filter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {k === 'all' ? 'Todas' : k === 'alert' ? 'Con alerta' : 'En control'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            {loadingItems ? (
              <div className="p-8 text-center text-xs text-slate-500">Cargando partidas…</div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Este proyecto no tiene partidas. Usa “Importar presupuesto”.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                    <th className="py-3 px-5 font-medium">Código</th>
                    <th className="py-3 px-4 font-medium">Partida</th>
                    <th className="py-3 px-3 font-medium text-right">Metrado</th>
                    <th className="py-3 px-4 font-medium text-right">Presupuesto</th>
                    <th className="py-3 px-4 font-medium text-right">Avance validado</th>
                    <th className="py-3 px-4 font-medium text-right">Valor ganado</th>
                    <th className="py-3 px-4 font-medium text-right">Gasto aprobado</th>
                    <th className="py-3 px-5 font-medium text-right">Desviación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                        Ninguna partida coincide con el filtro.
                      </td>
                    </tr>
                  ) : (
                    rows.map(({ it, fin }) => (
                      <tr key={it.id} className="hover:bg-slate-50 align-top">
                        <td className="py-3.5 px-5 font-mono-num text-xs font-semibold text-slate-900">{it.code}</td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{it.description}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {it.assigned_to ? profileName(it.assigned_to) : 'Sin responsable'}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-num text-slate-700 whitespace-nowrap">
                          {formatNumber(it.quantity, 2)} {it.unit}
                          <div className="text-[11px] text-slate-500">× {formatPEN(it.unit_cost)}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num">{formatPEN(it.budget_amount)}</td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-semibold">{formatPct(it.progress_pct, 0)}</td>
                        <td className="py-3.5 px-4 text-right font-mono-num">{formatPEN(fin?.ev)}</td>
                        <td className="py-3.5 px-4 text-right font-mono-num">
                          {formatPEN(fin?.ac)}
                          {fin && Number(fin.committed) > 0 && (
                            <div className="text-[11px] text-amber-700">+{formatPEN(fin.committed)} pend.</div>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          {fin ? (
                            <span className={`inline-flex flex-col items-end text-xs font-mono-num font-semibold ${itemAlertClass(fin.alert)}`}>
                              {formatSignedPct(fin.deviation_pct)}
                              <span className="font-sans font-medium text-[11px]">{ITEM_ALERT_LABEL[fin.alert]}</span>
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <CsvImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        projects={projects}
        defaultProjectId={active?.id ?? ''}
        onImportSuccess={async ({ projectCode, count }) => {
          await onDataMutated();
          showToast(`Importación registrada en ${projectCode}: ${count} partidas creadas o actualizadas (queda en auditoría).`);
        }}
      />
      <NewProjectModal
        isOpen={newOpen}
        onClose={() => setNewOpen(false)}
        residents={residents}
        onCreated={async (id, code) => {
          await onDataMutated();
          onSelectProject(id);
          showToast(`Proyecto ${code} creado. Ahora importa su presupuesto.`);
        }}
      />
    </div>
  );
};

// ======================= Campo =======================
const CampoProjects: React.FC<ProjectsViewProps> = ({ data, selectedProjectId, onSelectProject }) => {
  const { campoProjects, campoItems } = data;
  const [search, setSearch] = useState('');
  const active = campoProjects.find((p) => p.id === selectedProjectId) ?? campoProjects[0];

  if (campoProjects.length === 0) {
    return <EmptyState text="No tienes obras asignadas. Pide a Finanzas que te asigne como residente." />;
  }

  const items = campoItems.filter(
    (i) =>
      i.project_id === active?.id &&
      (!search || i.code.toLowerCase().includes(search.toLowerCase()) || i.description.toLowerCase().includes(search.toLowerCase())),
  );

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500">Solo tus obras y partidas asignadas · sin montos</p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">Mis Obras</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {campoProjects.map((p) => {
          const its = campoItems.filter((i) => i.project_id === p.id);
          const pending = its.reduce((s, i) => s + Number(i.pending_reports), 0);
          const selected = p.id === active?.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectProject(p.id)}
              className={`text-left bg-white rounded-xl p-5 border cursor-pointer ${
                selected ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-xs text-slate-500">
                <span className="font-mono-num font-semibold text-slate-900">{p.code}</span> · {PROJECT_STATUS_LABEL[p.status]}
              </div>
              <h3 className="mt-1 font-display text-base font-semibold text-slate-900">{p.name}</h3>
              <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="w-3.5 h-3.5 text-slate-400" /> {p.location ?? 'Sin ubicación'}
              </div>
              <div className="mt-3 text-xs text-slate-600">
                {its.length} partidas asignadas · {pending} reportes en revisión · Fin: {formatDateShort(p.end_date_planned)}
              </div>
            </button>
          );
        })}
      </div>

      {active && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <h3 className="font-display text-base font-semibold text-slate-900">Partidas — {active.name}</h3>
            <SearchBox value={search} onChange={setSearch} />
          </div>
          <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0" />
            El avance mostrado es el validado por Finanzas. Tus reportes pendientes no cuentan hasta su validación.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-5 font-medium">Código</th>
                  <th className="py-3 px-4 font-medium">Partida</th>
                  <th className="py-3 px-4 font-medium text-right">Metrado</th>
                  <th className="py-3 px-4 font-medium text-right">Avance validado</th>
                  <th className="py-3 px-5 font-medium">Último reporte</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-5 font-mono-num text-xs font-semibold text-slate-900">{i.code}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">{i.description}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-700">
                      {formatNumber(i.quantity, 2)} {i.unit}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-semibold">{formatPct(i.progress_pct, 0)}</td>
                    <td className="py-3.5 px-5 text-xs text-slate-600">
                      {i.last_report_status ? FIELD_STATUS_LABEL[i.last_report_status] : 'Sin reportes'}
                      {Number(i.pending_reports) > 0 && ` · ${i.pending_reports} pendiente(s)`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ======================= Auxiliares =======================
const Bar: React.FC<{ label: string; pct: number | null; color: string }> = ({ label, pct, color }) => (
  <div>
    <div className="flex items-center justify-between text-xs mb-1 gap-2">
      <span className="text-slate-600 truncate">{label}</span>
      <span className="font-mono-num font-semibold text-slate-900">{formatPct(pct)}</span>
    </div>
    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, Number(pct ?? 0))}%` }} />
    </div>
  </div>
);

const SearchBox: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => (
  <div className="relative">
    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Buscar partida…"
      className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900 w-44 sm:w-56"
    />
  </div>
);

const EmptyState: React.FC<{ text: string }> = ({ text }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
    <FolderKanban className="w-8 h-8 text-slate-400 mx-auto mb-3" />
    <p className="text-sm text-slate-600">{text}</p>
  </div>
);
