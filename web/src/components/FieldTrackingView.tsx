import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Clock, Image as ImageIcon, RotateCcw, Send, Users, XCircle } from 'lucide-react';
import {
  createFieldUpdate,
  getPhotoUrl,
  resubmitFieldUpdate,
  uploadFieldPhoto,
  validateFieldUpdate,
} from '../services/api';
import type { ViewProps } from '../types/app';
import type { FieldStatus, FieldUpdate, IncidentType } from '../types/database';
import { FIELD_STATUS_LABEL, formatDateTime, formatNumber, formatPct, INCIDENT_LABEL } from '../utils/formatters';
import { compressImage, formatBytes } from '../utils/image';
import { isMeasurable, pctFromQty, qtyError, qtyFromPct } from '../utils/progress';

type Feedback = { type: 'success' | 'error'; text: string } | null;

export const FieldTrackingView: React.FC<ViewProps> = ({ currentUser, data, profileName, onDataMutated }) => {
  const role = currentUser.role;
  const isCampo = role === 'campo';
  const canValidate = role === 'finanzas' || role === 'gerencia'; // la RPC validate_field_update acepta Finanzas y Gerencia

  // Etiquetas de partida/proyecto según lo que el rol puede leer
  const itemInfo = useMemo(() => {
    const map = new Map<string, { label: string; progress: number; unit: string; quantity: number; measurable: boolean }>();
    (isCampo ? data.campoItems : data.itemFinance).forEach((i) =>
      map.set(i.id, {
        label: `${i.code} ${i.description}`,
        progress: i.progress_pct,
        unit: i.unit ?? '',
        quantity: Number(i.quantity ?? 0),
        measurable: isMeasurable(i.unit, i.quantity),
      }),
    );
    return map;
  }, [isCampo, data.campoItems, data.itemFinance]);

  const projectCode = useMemo(() => {
    const map = new Map<string, string>();
    (isCampo ? data.campoProjects : data.projects).forEach((p) => map.set(p.id, `${p.code} · ${p.name}`));
    return map;
  }, [isCampo, data.campoProjects, data.projects]);

  const [statusFilter, setStatusFilter] = useState<'all' | FieldStatus>(role === 'finanzas' ? 'pendiente' : 'all');
  const [actionId, setActionId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [resubPct, setResubPct] = useState(0);
  const [resubQty, setResubQty] = useState('');
  const [actionError, setActionError] = useState('');

  const updates = data.fieldUpdates.filter((u) => statusFilter === 'all' || u.status === statusFilter);

  const handleValidate = async (u: FieldUpdate, status: 'validado' | 'observado') => {
    if (status === 'observado' && !comment.trim()) {
      setActionError('Para observar un reporte indica qué debe corregir el residente.');
      return;
    }
    try {
      setActionError('');
      await validateFieldUpdate(u.id, status, comment);
      setActionId(null);
      setComment('');
      await onDataMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo validar.');
    }
  };

  const handleResubmit = async (u: FieldUpdate) => {
    if (!comment.trim()) {
      setActionError('Explica la corrección en las notas.');
      return;
    }
    const info = itemInfo.get(u.budget_item_id);
    let pct = resubPct;
    let qty: number | null = null;
    if (info?.measurable) {
      qty = Number(resubQty);
      const err = resubQty.trim() === '' ? qtyError(Number.NaN, info.quantity, info.unit) : qtyError(qty, info.quantity, info.unit);
      if (err) {
        setActionError(err);
        return;
      }
      pct = pctFromQty(qty, info.quantity);
    }
    try {
      setActionError('');
      await resubmitFieldUpdate(u.id, pct, comment.trim(), [], qty);
      setActionId(null);
      setComment('');
      await onDataMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo reenviar.');
    }
  };

  const openPhoto = async (path: string) => {
    const url = await getPhotoUrl(path);
    if (url) window.open(url, '_blank', 'noopener');
    else setActionError('No se pudo abrir la foto (revisa el bucket de Storage).');
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500">
          {isCampo
            ? 'Registro rápido desde obra · el avance cuenta cuando Finanzas o Gerencia lo validan'
            : 'Valida u observa los reportes; solo el avance validado actualiza las partidas'}
        </p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-slate-900">
          {isCampo ? 'Reportar Avance' : role === 'finanzas' ? 'Validación de Avance' : 'Avance de Campo'}
        </h2>
      </div>

      {isCampo && <ReportForm data={data} onDone={onDataMutated} />}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              {isCampo ? 'Mis reportes' : 'Reportes de campo'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isCampo ? 'Si Finanzas observa un reporte, corrígelo y reenvíalo aquí.' : `${data.fieldUpdates.filter((u) => u.status === 'pendiente').length} pendientes`}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['all', 'pendiente', 'validado', 'observado'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  statusFilter === s ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s === 'all' ? 'Todos' : FIELD_STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        {actionError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{actionError}</div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-5 font-medium">Fecha / Residente</th>
                <th className="py-3 px-4 font-medium">Partida</th>
                <th className="py-3 px-4 font-medium text-right">Avance</th>
                <th className="py-3 px-4 font-medium">Cuadrilla, notas e incidencia</th>
                <th className="py-3 px-4 font-medium">Estado</th>
                <th className="py-3 px-5 font-medium text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {updates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    No hay reportes en este estado.
                  </td>
                </tr>
              ) : (
                updates.map((u) => {
                  const info = itemInfo.get(u.budget_item_id);
                  const open = actionId === u.id;
                  const isMine = u.reported_by === currentUser.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50 align-top">
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-slate-900">{profileName(u.reported_by)}</div>
                        <div className="text-xs text-slate-500 font-mono-num mt-0.5">{formatDateTime(u.created_at)}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold text-slate-900">{info?.label ?? 'Partida'}</div>
                        <div className="text-xs text-slate-500 max-w-[220px] truncate">{projectCode.get(u.project_id) ?? ''}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num whitespace-nowrap">
                        <span className="text-slate-400">{formatPct(info?.progress ?? null, 0)}</span>
                        <span className="mx-1 text-slate-400">→</span>
                        <span className="font-semibold text-slate-900">{formatPct(u.progress_pct_reported, 0)}</span>
                        {u.executed_qty != null && info && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {formatNumber(u.executed_qty)} / {formatNumber(info.quantity)} {info.unit}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 max-w-md space-y-1">
                        {u.crew && (
                          <div className="text-xs font-medium text-slate-700 flex items-center gap-1">
                            <Users className="w-3.5 h-3.5" /> {u.crew}
                          </div>
                        )}
                        {u.notes && <p className="text-xs text-slate-600 leading-relaxed">{u.notes}</p>}
                        {u.incident_type && (
                          <p className="text-xs font-medium text-amber-700 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Incidencia: {INCIDENT_LABEL[u.incident_type]}
                          </p>
                        )}
                        {u.photo_urls.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {u.photo_urls.map((path, idx) => (
                              <button
                                key={path}
                                type="button"
                                onClick={() => openPhoto(path)}
                                className="inline-flex items-center gap-1 text-xs text-sky-700 hover:underline cursor-pointer"
                              >
                                <ImageIcon className="w-3.5 h-3.5" /> Foto {idx + 1}
                              </button>
                            ))}
                          </div>
                        )}
                        {u.validation_comment && (
                          <p className="text-xs text-slate-500">
                            Revisión ({profileName(u.validated_by)}): {u.validation_comment}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge status={u.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {/* Finanzas valida u observa */}
                        {canValidate && u.status === 'pendiente' &&
                          (open ? (
                            <div className="space-y-2 min-w-[220px] text-left">
                              <input
                                type="text"
                                value={comment}
                                onChange={(e) => setComment(e.target.value)}
                                placeholder="Comentario (obligatorio si observas)"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button type="button" onClick={() => handleValidate(u, 'validado')} className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md cursor-pointer">
                                  Validar
                                </button>
                                <button type="button" onClick={() => handleValidate(u, 'observado')} className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 rounded-md cursor-pointer">
                                  Observar
                                </button>
                                <button type="button" onClick={() => setActionId(null)} className="px-2 py-1.5 text-xs text-slate-500 cursor-pointer">
                                  ✕
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setActionId(u.id);
                                setComment('');
                                setActionError('');
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              Revisar
                            </button>
                          ))}

                        {/* Campo corrige su reporte observado */}
                        {isCampo && isMine && u.status === 'observado' &&
                          (open ? (
                            <div className="space-y-2 min-w-[220px] text-left">
                              {info?.measurable ? (
                                <label className="block text-[11px] text-slate-500">
                                  Metrado ejecutado acumulado (de {formatNumber(info.quantity)} {info.unit})
                                  <input
                                    type="number"
                                    min={0}
                                    max={info.quantity}
                                    step="any"
                                    inputMode="decimal"
                                    aria-label={`Metrado ejecutado (${info.unit})`}
                                    value={resubQty}
                                    onChange={(e) => setResubQty(e.target.value)}
                                    className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-md"
                                  />
                                </label>
                              ) : (
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  aria-label="Avance (%)"
                                  value={resubPct}
                                  onChange={(e) => setResubPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                                  className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-200 rounded-md"
                                />
                              )}
                              <input
                                type="text"
                                value={comment}
                                onChange={(e) => setComment(e.target.value)}
                                placeholder="Qué corregiste"
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button type="button" onClick={() => handleResubmit(u)} className="px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md cursor-pointer">
                                  Reenviar
                                </button>
                                <button type="button" onClick={() => setActionId(null)} className="px-2 py-1.5 text-xs text-slate-500 cursor-pointer">
                                  ✕
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setActionId(u.id);
                                setResubPct(Number(u.progress_pct_reported));
                                setResubQty(
                                  u.executed_qty != null
                                    ? String(u.executed_qty)
                                    : info?.measurable
                                      ? String(qtyFromPct(u.progress_pct_reported, info.quantity))
                                      : '',
                                );
                                setComment(u.notes ?? '');
                                setActionError('');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Corregir
                            </button>
                          ))}
                      </td>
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

const StatusBadge: React.FC<{ status: FieldStatus }> = ({ status }) =>
  status === 'validado' ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
      <CheckCircle2 className="w-3.5 h-3.5" /> Validado
    </span>
  ) : status === 'observado' ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
      <XCircle className="w-3.5 h-3.5" /> Observado
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
      <Clock className="w-3.5 h-3.5" /> Pendiente
    </span>
  );

// ======================= Formulario de campo =======================
const ReportForm: React.FC<{ data: ViewProps['data']; onDone: () => Promise<void> }> = ({ data, onDone }) => {
  const { campoProjects, campoItems } = data;
  const [projectId, setProjectId] = useState(campoProjects[0]?.id ?? '');
  const items = campoItems.filter((i) => i.project_id === projectId);
  const [itemId, setItemId] = useState('');
  const [progress, setProgress] = useState(0); // partidas globales: % directo
  const [qty, setQty] = useState(''); // partidas con metrado: metrado ejecutado acumulado
  const [crew, setCrew] = useState('');
  const [incident, setIncident] = useState<IncidentType | ''>('');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<File | null>(null); // ya comprimida, lista para subir
  const [photoInfo, setPhotoInfo] = useState<{ preview: string; originalSize: number } | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  // Libera la miniatura anterior de la memoria del navegador
  useEffect(() => () => {
    if (photoInfo) URL.revokeObjectURL(photoInfo.preview);
  }, [photoInfo]);

  const clearPhoto = () => {
    setPhoto(null);
    setPhotoInfo(null);
  };

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite volver a elegir la misma foto
    if (!file) return;
    setProcessingPhoto(true);
    setFeedback(null);
    try {
      const ready = await compressImage(file);
      setPhoto(ready);
      setPhotoInfo({ preview: URL.createObjectURL(ready), originalSize: file.size });
    } catch (err) {
      clearPhoto();
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'No se pudo procesar la foto.' });
    } finally {
      setProcessingPhoto(false);
    }
  };

  useEffect(() => {
    if (!campoProjects.some((p) => p.id === projectId)) setProjectId(campoProjects[0]?.id ?? '');
  }, [campoProjects, projectId]);

  /** Precarga el último avance validado de la partida (en % o en metrado). */
  const loadItem = (it: (typeof items)[number] | undefined) => {
    setItemId(it?.id ?? '');
    setProgress(Number(it?.progress_pct ?? 0));
    setQty(it ? String(qtyFromPct(it.progress_pct, it.quantity)) : '');
  };

  useEffect(() => {
    loadItem(items.find((i) => i.id === itemId) ?? items[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, campoItems]);

  const active = items.find((i) => i.id === itemId);
  const measurable = !!active && isMeasurable(active.unit, active.quantity);
  const qtyNum = qty.trim() === '' ? Number.NaN : Number(qty);
  const qtyMsg = measurable && active ? qtyError(qtyNum, Number(active.quantity), active.unit) : null;
  const pct = measurable && active ? (qtyMsg ? null : pctFromQty(qtyNum, Number(active.quantity))) : progress;

  if (campoProjects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        No tienes obras asignadas.
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemId) return;
    if (qtyMsg || pct === null) {
      setFeedback({ type: 'error', text: qtyMsg ?? 'Revisa el avance.' });
      return;
    }
    if (!notes.trim()) {
      setFeedback({ type: 'error', text: 'Describe brevemente el trabajo ejecutado.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const photoUrls: string[] = [];
      if (photo) photoUrls.push(await uploadFieldPhoto(photo));
      await createFieldUpdate({
        project_id: projectId,
        budget_item_id: itemId,
        progress_pct_reported: pct,
        ...(measurable ? { executed_qty: qtyNum } : {}),
        crew: crew.trim() || undefined,
        incident_type: incident || null,
        notes: notes.trim(),
        photo_urls: photoUrls,
      });
      setNotes('');
      setIncident('');
      clearPhoto();
      setFeedback({ type: 'success', text: 'Reporte enviado. Queda pendiente hasta que Finanzas o Gerencia lo validen.' });
      await onDone();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'No se pudo enviar el reporte.' });
    } finally {
      setSubmitting(false);
    }
  };

  const input =
    'w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
      <div className="mb-5 pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-slate-900">Nuevo reporte de avance</h3>
        {active && (
          <span className="text-xs text-slate-600 font-mono-num">
            Avance validado: <b className="text-slate-900">{formatPct(active.progress_pct, 0)}</b>
          </span>
        )}
      </div>

      <form onSubmit={submit} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">1. Obra</label>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={input}>
              {campoProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">2. Partida</label>
            <select
              value={itemId}
              onChange={(e) => loadItem(items.find((i) => i.id === e.target.value))}
              className={input}
            >
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.code} — {i.description} ({formatPct(i.progress_pct, 0)})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {measurable && active ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="executed-qty" className="text-xs font-medium text-slate-700">
                  3. Metrado ejecutado acumulado ({active.unit})
                </label>
                <span className="font-mono-num text-lg font-semibold text-slate-900">{formatPct(pct, 1)}</span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  id="executed-qty"
                  type="number"
                  min={0}
                  max={active.quantity}
                  step="any"
                  inputMode="decimal"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="flex-1 min-h-[44px] px-3 py-2 text-sm text-right font-mono-num bg-white border border-slate-200 rounded-lg"
                />
                <span className="text-sm text-slate-600 font-mono-num whitespace-nowrap">
                  de {formatNumber(active.quantity)} {active.unit}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Mide en obra todo lo ejecutado hasta hoy (no solo lo del día). El sistema calcula el porcentaje.
              </p>
              {qtyMsg && qty.trim() !== '' && <p className="text-[11px] text-red-700">{qtyMsg}</p>}
              {!qtyMsg && pct !== null && pct < Number(active.progress_pct) && (
                <p className="text-[11px] text-amber-700">Es menor al avance validado; explica el motivo en las notas.</p>
              )}
            </div>
          ) : (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="progress" className="text-xs font-medium text-slate-700">
                  3. Avance acumulado de la partida (%)
                </label>
                <input
                  id="progress"
                  type="number"
                  min={0}
                  max={100}
                  value={progress}
                  onChange={(e) => setProgress(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-24 min-h-[44px] px-3 py-2 text-sm text-right font-mono-num bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex gap-2" role="group" aria-label="Hitos de avance">
                {[25, 50, 75, 100].map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setProgress(h)}
                    className={`flex-1 min-h-[40px] text-xs font-medium rounded-lg border cursor-pointer ${
                      progress === h ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {h} %
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">Partida global: reporta el hito alcanzado (sin metrado que medir).</p>
              {active && progress < Number(active.progress_pct) && (
                <p className="text-[11px] text-amber-700">Es menor al avance validado; explica el motivo en las notas.</p>
              )}
            </div>
          )}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">4. Cuadrilla (los obreros no tienen usuario)</label>
              <div className="relative">
                <Users className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input value={crew} onChange={(e) => setCrew(e.target.value)} placeholder="Ej.: Cuadrilla A – 6 operarios" className={`${input} pl-10`} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">5. Incidencia</label>
              <select value={incident} onChange={(e) => setIncident(e.target.value as IncidentType | '')} className={input}>
                <option value="">Sin incidencia</option>
                {(Object.keys(INCIDENT_LABEL) as IncidentType[]).map((k) => (
                  <option key={k} value={k}>
                    {INCIDENT_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-8">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">6. Notas del trabajo ejecutado</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Frente avanzado, sector, pruebas o detalle de la incidencia…"
              className="w-full p-3.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">7. Foto (opcional)</label>
            {photo && photoInfo ? (
              <div className="flex items-center gap-3 p-2 border border-slate-200 rounded-lg">
                <img src={photoInfo.preview} alt="Vista previa de la foto" className="w-20 h-20 object-cover rounded-md bg-slate-100 shrink-0" />
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-medium text-slate-900 truncate">{photo.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono-num" data-testid="photo-size">
                    {photoInfo.originalSize === photo.size
                      ? formatBytes(photo.size)
                      : `${formatBytes(photoInfo.originalSize)} → ${formatBytes(photo.size)}`}
                  </div>
                  <button type="button" onClick={clearPhoto} className="text-xs font-medium text-red-700 hover:underline cursor-pointer">
                    Quitar foto
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex items-center gap-2 min-h-[44px] px-3.5 py-2.5 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 text-sm text-slate-600">
                <Camera className="w-4 h-4" />
                <span className="truncate">{processingPhoto ? 'Comprimiendo foto…' : 'Tomar o elegir foto'}</span>
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhoto} />
              </label>
            )}
            <p className="mt-1 text-[11px] text-slate-500">Se reduce a 1280 px y menos de 450 KB antes de enviarla.</p>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
              feedback.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {feedback.text}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || processingPhoto || !itemId}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
          >
            <Send className="w-4 h-4" /> {submitting ? 'Enviando…' : 'Enviar reporte'}
          </button>
        </div>
      </form>
    </div>
  );
};
