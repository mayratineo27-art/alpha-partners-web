import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Download, Plus, Search, ShieldAlert, XCircle } from 'lucide-react';
import { annulExpense, createExpense, isOverBudgetError, reviewExpense } from '../services/api';
import type { ViewProps } from '../types/app';
import type { CostExpense, DocType, ExpenseCategory, ExpenseStatus, NewExpenseInput } from '../types/database';
import {
  DOC_TYPE_LABEL,
  EXPENSE_CATEGORY_LABEL,
  EXPENSE_STATUS_LABEL,
  formatDateShort,
  formatPEN,
  formatPct,
  ITEM_ALERT_LABEL,
  itemAlertClass,
  todayISO,
} from '../utils/formatters';
import { datedFileName, downloadXlsx } from '../utils/excel';

type Feedback = { type: 'success' | 'warning' | 'error'; text: string } | null;

export const ExpensesView: React.FC<ViewProps> = ({ currentUser, data, profileName, onDataMutated }) => {
  const isCampo = currentUser.role === 'campo';
  const isGerencia = currentUser.role === 'gerencia';

  // Proyectos y partidas que el rol puede usar
  const projectOptions = isCampo
    ? data.campoProjects.map((p) => ({ id: p.id, label: `${p.code} — ${p.name}` }))
    : data.projects.map((p) => ({ id: p.id, label: `${p.code} — ${p.name}` }));
  const itemOptions = (projectId: string) =>
    isCampo
      ? data.campoItems.filter((i) => i.project_id === projectId).map((i) => ({ id: i.id, label: `${i.code} — ${i.description}` }))
      : data.itemFinance.filter((i) => i.project_id === projectId).map((i) => ({ id: i.id, label: `${i.code} — ${i.description}` }));

  const itemLabel = useMemo(() => {
    const map = new Map<string, string>();
    (isCampo ? data.campoItems : data.itemFinance).forEach((i) => map.set(i.id, `${i.code} ${i.description}`));
    return map;
  }, [isCampo, data.campoItems, data.itemFinance]);
  const projectLabel = useMemo(() => new Map(projectOptions.map((p) => [p.id, p.label.split(' — ')[0]])), [projectOptions]);

  // ---------- Formulario ----------
  const [projectId, setProjectId] = useState(projectOptions[0]?.id ?? '');
  const items = itemOptions(projectId);
  const [itemId, setItemId] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('material');
  const [docType, setDocType] = useState<DocType>('factura');
  const [supplier, setSupplier] = useState('');
  const [ruc, setRuc] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [approveNow, setApproveNow] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [overBudgetDraft, setOverBudgetDraft] = useState<NewExpenseInput | null>(null);

  useEffect(() => {
    if (!projectOptions.some((p) => p.id === projectId)) setProjectId(projectOptions[0]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.projects, data.campoProjects]);

  useEffect(() => {
    if (!items.some((i) => i.id === itemId)) setItemId(items[0]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, data.itemFinance, data.campoItems]);

  const itemFin = !isCampo ? data.itemFinance.find((i) => i.id === itemId) : undefined;

  const resetForm = () => {
    setSupplier('');
    setRuc('');
    setDocNumber('');
    setAmount('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(amount);
    if (!projectId || !itemId || !supplier.trim() || !docNumber.trim() || !(value > 0)) {
      setFeedback({ type: 'error', text: 'Completa partida, proveedor, comprobante y un monto mayor a S/ 0 (sin IGV).' });
      return;
    }
    if (ruc.trim() && !/^\d{11}$/.test(ruc.trim())) {
      setFeedback({ type: 'error', text: 'El RUC debe tener 11 dígitos.' });
      return;
    }
    const input: NewExpenseInput = {
      project_id: projectId,
      budget_item_id: itemId,
      expense_date: date,
      category,
      supplier,
      supplier_ruc: ruc,
      doc_type: docType,
      doc_number: docNumber,
      amount: value,
      status: isCampo || !approveNow ? 'pendiente' : 'aprobado',
    };
    setSubmitting(true);
    setFeedback(null);
    setOverBudgetDraft(null);
    try {
      await createExpense(input);
      resetForm();
      setFeedback({
        type: 'success',
        text:
          input.status === 'aprobado'
            ? 'Gasto registrado y aprobado. Los indicadores ya lo incluyen.'
            : isCampo
              ? 'Requerimiento enviado. Finanzas lo revisará.'
              : 'Gasto registrado como pendiente. Debe aprobarlo otra persona.',
      });
      await onDataMutated();
    } catch (err) {
      if (isOverBudgetError(err)) {
        setOverBudgetDraft({ ...input, status: 'pendiente' });
        setFeedback({ type: 'warning', text: (err as Error).message });
      } else {
        setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Error al registrar el gasto.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const sendToGerencia = async () => {
    if (!overBudgetDraft) return;
    try {
      await createExpense(overBudgetDraft);
      setOverBudgetDraft(null);
      resetForm();
      setFeedback({ type: 'success', text: 'Enviado como pendiente: Gerencia debe aprobar el sobregiro.' });
      await onDataMutated();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'No se pudo enviar.' });
    }
  };

  // ---------- Historial y acciones ----------
  const [statusFilter, setStatusFilter] = useState<'all' | ExpenseStatus>(isCampo ? 'all' : 'pendiente');
  const [search, setSearch] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState('');

  const list = data.expenses.filter((x) => {
    if (statusFilter !== 'all' && x.status !== statusFilter) return false;
    const q = search.toLowerCase();
    return !q || x.supplier.toLowerCase().includes(q) || x.doc_number.toLowerCase().includes(q);
  });
  const pendingCount = data.expenses.filter((x) => x.status === 'pendiente').length;

  /** Exporta a Excel los gastos que se ven en la lista (respeta el filtro y la búsqueda). */
  const exportExpenses = () =>
    downloadXlsx(datedFileName('gastos'), 'Gastos', list, [
      { header: 'Fecha', value: (x) => x.expense_date, type: 'date', width: 12 },
      { header: 'Proyecto', value: (x) => projectLabel.get(x.project_id) ?? '', width: 14 },
      { header: 'Partida', value: (x) => itemLabel.get(x.budget_item_id) ?? '', width: 36 },
      { header: 'Categoría', value: (x) => EXPENSE_CATEGORY_LABEL[x.category], width: 14 },
      { header: 'Proveedor', value: (x) => x.supplier, width: 28 },
      { header: 'RUC', value: (x) => x.supplier_ruc, width: 13 },
      { header: 'Comprobante', value: (x) => DOC_TYPE_LABEL[x.doc_type], width: 13 },
      { header: 'N° comprobante', value: (x) => x.doc_number, width: 16 },
      { header: 'Monto S/ (sin IGV)', value: (x) => x.amount, type: 'money', width: 18 },
      { header: 'Estado', value: (x) => EXPENSE_STATUS_LABEL[x.status], width: 12 },
      { header: 'Registrado por', value: (x) => profileName(x.registered_by), width: 22 },
      { header: 'Revisado por', value: (x) => (x.approved_by ? profileName(x.approved_by) : ''), width: 22 },
      { header: 'Motivo', value: (x) => x.rejection_reason, width: 30 },
    ]);

  const act = async (x: CostExpense, kind: 'aprobar' | 'rechazar' | 'anular') => {
    if ((kind === 'rechazar' || kind === 'anular') && !reason.trim()) {
      setActionError('Indica el motivo.');
      return;
    }
    try {
      setActionError('');
      if (kind === 'aprobar') await reviewExpense(x.id, 'aprobado');
      if (kind === 'rechazar') await reviewExpense(x.id, 'rechazado', reason);
      if (kind === 'anular') await annulExpense(x.id, reason.trim());
      setActionId(null);
      setReason('');
      await onDataMutated();
    } catch (err) {
      setActionError(
        isOverBudgetError(err)
          ? `${(err as Error).message} Solo Gerencia puede aprobar este gasto.`
          : err instanceof Error
            ? err.message
            : 'No se pudo completar la acción.',
      );
    }
  };

  const input =
    'w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900';

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500">
          {isCampo
            ? 'Registra compras o requerimientos de obra; Finanzas los revisa y aprueba'
            : 'Gastos reales sin IGV · solo los aprobados cuentan en los indicadores'}
        </p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">
          {isCampo ? 'Mis Requerimientos' : 'Gastos y Aprobaciones'}
        </h2>
      </div>

      {projectOptions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-5 pb-4 border-b border-slate-100">
            {isCampo ? 'Nuevo requerimiento' : 'Registrar comprobante'}
          </h3>
          <form onSubmit={submit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Proyecto">
                <select className={input} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  {projectOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Partida">
                <select className={input} value={itemId} onChange={(e) => setItemId(e.target.value)}>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Categoría">
                <select className={input} value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
                  {(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategory[]).map((c) => (
                    <option key={c} value={c}>
                      {EXPENSE_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Field label="Proveedor / cuadrilla">
                <input className={input} value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Razón social" />
              </Field>
              <Field label="RUC (opcional)">
                <input className={`${input} font-mono-num`} value={ruc} onChange={(e) => setRuc(e.target.value)} placeholder="20xxxxxxxxx" />
              </Field>
              <Field label="Tipo de comprobante">
                <select className={input} value={docType} onChange={(e) => setDocType(e.target.value as DocType)}>
                  {(Object.keys(DOC_TYPE_LABEL) as DocType[]).map((d) => (
                    <option key={d} value={d}>
                      {DOC_TYPE_LABEL[d]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="N° de comprobante">
                <input className={`${input} font-mono-num`} value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="F001-000123" />
              </Field>
              <Field label="Monto S/ (sin IGV)">
                <input type="number" step="0.01" min="0" className={`${input} font-mono-num`} value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <Field label="Fecha de emisión">
                <input type="date" className={`${input} font-mono-num`} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>

            {/* Situación de la partida (desde v_item_finance; no se calcula aquí) */}
            {itemFin && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-slate-600 font-mono-num space-y-0.5">
                  <div>
                    Presupuesto <b className="text-slate-900">{formatPEN(itemFin.budget_amount)}</b> · Aprobado{' '}
                    <b className="text-slate-900">{formatPEN(itemFin.ac)}</b> · Comprometido{' '}
                    <b className="text-slate-900">{formatPEN(itemFin.committed)}</b>
                  </div>
                  <div>
                    Consumo {formatPct(itemFin.consumption_pct)} · Avance validado {formatPct(itemFin.progress_pct, 0)}
                  </div>
                </div>
                <span className={`font-medium ${itemAlertClass(itemFin.alert)}`}>{ITEM_ALERT_LABEL[itemFin.alert]}</span>
              </div>
            )}

            {!isCampo && (
              <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={approveNow} onChange={(e) => setApproveNow(e.target.checked)} className="mt-1 w-4 h-4 accent-slate-900" />
                <span>
                  Aprobar al registrar (tengo el comprobante).{' '}
                  <span className="text-xs text-slate-500">
                    Si lo dejas pendiente, debe aprobarlo otra persona. Un sobregiro solo lo aprueba Gerencia.
                  </span>
                </span>
              </label>
            )}

            {feedback && (
              <div
                className={`p-3.5 rounded-lg border text-xs font-medium flex flex-wrap items-center gap-2 ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : feedback.type === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                <span className="flex-1">{feedback.text}</span>
                {overBudgetDraft && !isGerencia && (
                  <button type="button" onClick={sendToGerencia} className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 rounded-md cursor-pointer">
                    Enviar a Gerencia como pendiente
                  </button>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting || !itemId}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {submitting ? 'Registrando…' : isCampo ? 'Enviar requerimiento' : 'Registrar gasto'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Historial */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">{isCampo ? 'Mis registros' : 'Historial de gastos'}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{pendingCount} pendientes de aprobación</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!isCampo && (
              <button
                type="button"
                onClick={() => void exportExpenses()}
                disabled={list.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Exportar a Excel
              </button>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Proveedor o comprobante…"
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-52 focus:outline-none focus:border-slate-900"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(['all', 'pendiente', 'aprobado', 'rechazado', 'anulado'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    statusFilter === s ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s === 'all' ? 'Todos' : EXPENSE_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {actionError && <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{actionError}</div>}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-5 font-medium">Fecha</th>
                <th className="py-3 px-4 font-medium">Comprobante</th>
                <th className="py-3 px-4 font-medium">Proyecto / partida</th>
                <th className="py-3 px-4 font-medium">Proveedor</th>
                <th className="py-3 px-4 font-medium text-right">Monto</th>
                <th className="py-3 px-4 font-medium">Estado</th>
                {!isCampo && <th className="py-3 px-5 font-medium text-right">Acción</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={isCampo ? 6 : 7} className="py-8 text-center text-xs text-slate-500">
                    No hay gastos con este filtro.
                  </td>
                </tr>
              ) : (
                list.map((x) => {
                  const mine = x.registered_by === currentUser.id;
                  const open = actionId === x.id;
                  return (
                    <tr key={x.id} className="hover:bg-slate-50 align-top">
                      <td className="py-3.5 px-5 font-mono-num text-xs text-slate-600 whitespace-nowrap">{formatDateShort(x.expense_date)}</td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <div className="font-mono-num font-semibold text-slate-900">{x.doc_number}</div>
                        <div className="text-slate-500">{DOC_TYPE_LABEL[x.doc_type]}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-mono-num font-medium text-slate-800">{projectLabel.get(x.project_id) ?? ''}</div>
                        <div className="text-slate-600 max-w-[220px] truncate">{itemLabel.get(x.budget_item_id) ?? ''}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-medium text-slate-900 text-sm">{x.supplier}</div>
                        <div className="text-slate-500">
                          {EXPENSE_CATEGORY_LABEL[x.category]} · Registró {profileName(x.registered_by)}
                        </div>
                        {x.approved_by && x.status === 'aprobado' && (
                          <div className="text-slate-400">Aprobó {profileName(x.approved_by)}</div>
                        )}
                        {x.rejection_reason && <div className="text-red-700">Motivo: {x.rejection_reason}</div>}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">{formatPEN(x.amount)}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <ExpenseBadge status={x.status} />
                      </td>
                      {!isCampo && (
                        <td className="py-3.5 px-5 text-right">
                          {x.status === 'pendiente' &&
                            (mine ? (
                              <span className="text-[11px] text-slate-400">Lo registraste tú: debe aprobarlo otra persona</span>
                            ) : open ? (
                              <ReasonBox
                                reason={reason}
                                setReason={setReason}
                                onCancel={() => setActionId(null)}
                                actions={[
                                  { label: 'Aprobar', tone: 'ok', run: () => act(x, 'aprobar') },
                                  { label: 'Rechazar', tone: 'bad', run: () => act(x, 'rechazar') },
                                ]}
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionId(x.id);
                                  setReason('');
                                  setActionError('');
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md cursor-pointer"
                              >
                                Revisar
                              </button>
                            ))}
                          {x.status === 'aprobado' &&
                            (open ? (
                              <ReasonBox
                                reason={reason}
                                setReason={setReason}
                                onCancel={() => setActionId(null)}
                                actions={[{ label: 'Anular', tone: 'bad', run: () => act(x, 'anular') }]}
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionId(x.id);
                                  setReason('');
                                  setActionError('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-md cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" /> Anular
                              </button>
                            ))}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <label className="block text-xs font-medium text-slate-700 mb-1.5">{label}</label>
    {children}
  </div>
);

const ExpenseBadge: React.FC<{ status: ExpenseStatus }> = ({ status }) => {
  const map: Record<ExpenseStatus, { cls: string; icon: React.ReactNode }> = {
    aprobado: { cls: 'text-emerald-700', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
    pendiente: { cls: 'text-amber-700', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    rechazado: { cls: 'text-red-700', icon: <XCircle className="w-3.5 h-3.5" /> },
    anulado: { cls: 'text-slate-500', icon: <Ban className="w-3.5 h-3.5" /> },
  };
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${map[status].cls}`}>
      {map[status].icon} {EXPENSE_STATUS_LABEL[status]}
    </span>
  );
};

const ReasonBox: React.FC<{
  reason: string;
  setReason: (v: string) => void;
  onCancel: () => void;
  actions: Array<{ label: string; tone: 'ok' | 'bad'; run: () => void }>;
}> = ({ reason, setReason, onCancel, actions }) => (
  <div className="space-y-2 min-w-[220px] text-left">
    <input
      value={reason}
      onChange={(e) => setReason(e.target.value)}
      placeholder="Motivo (obligatorio para rechazar o anular)"
      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
    />
    <div className="flex justify-end gap-1.5">
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          onClick={a.run}
          className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            a.tone === 'ok' ? 'text-white bg-emerald-700' : 'text-red-700 bg-red-50'
          }`}
        >
          {a.label}
        </button>
      ))}
      <button type="button" onClick={onCancel} className="px-2 py-1.5 text-xs text-slate-500 cursor-pointer">
        ✕
      </button>
    </div>
  </div>
);
