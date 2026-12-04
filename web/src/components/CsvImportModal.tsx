import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { importBudget } from '../services/api';
import type { BudgetImportPreviewRow, Project } from '../types/database';
import { parseBudgetText, SAMPLE_BUDGET_CSV } from '../utils/budgetImport';
import { downloadXlsx, readXlsxAsTsv } from '../utils/excel';
import { formatNumber, formatPEN } from '../utils/formatters';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  defaultProjectId: string;
  onImportSuccess: (summary: { projectCode: string; count: number }) => void | Promise<void>;
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  onClose,
  projects,
  defaultProjectId,
  onImportSuccess,
}) => {
  const [projectId, setProjectId] = useState<string>(defaultProjectId || projects[0]?.id || '');
  const [rawText, setRawText] = useState('');
  const [rows, setRows] = useState<BudgetImportPreviewRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Al abrir, apunta al proyecto seleccionado en la pantalla
  useEffect(() => {
    if (isOpen) setProjectId(defaultProjectId || projects[0]?.id || '');
  }, [isOpen, defaultProjectId]);

  if (!isOpen) return null;

  const update = (text: string, name?: string) => {
    setRawText(text);
    setRows(text.trim() ? parseBudgetText(text) : []);
    if (name !== undefined) setFileName(name);
    setError('');
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (/\.xls$/i.test(file.name)) {
      setError('El formato .xls (Excel 97-2003) no es compatible: guárdalo como .xlsx o CSV.');
      return;
    }
    if (/\.xlsx$/i.test(file.name)) {
      readXlsxAsTsv(file)
        .then((text) => update(text, file.name))
        .catch(() => setError('No se pudo leer el archivo .xlsx. Revisa que no esté protegido ni dañado.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => update(String(ev.target?.result ?? ''), file.name);
    reader.readAsText(file, 'utf-8');
  };

  /** Plantilla estándar .xlsx con las columnas que reconoce el importador. */
  const downloadTemplate = () => {
    const sample = parseBudgetText(SAMPLE_BUDGET_CSV);
    void downloadXlsx('plantilla_presupuesto_alpha_partners.xlsx', 'Presupuesto', sample, [
      { header: 'codigo', value: (r) => r.code, width: 10 },
      { header: 'descripcion', value: (r) => r.description, width: 40 },
      { header: 'unidad', value: (r) => r.unit, width: 10 },
      { header: 'metrado', value: (r) => r.quantity, type: 'number', width: 12 },
      { header: 'precio_unitario', value: (r) => r.unit_cost, type: 'money', width: 16 },
    ]);
  };

  const valid = rows.filter((r) => r.isValid);
  const invalid = rows.filter((r) => !r.isValid);
  const total = valid.reduce((s, r) => s + r.quantity * r.unit_cost, 0); // solo vista previa
  const project = projects.find((p) => p.id === projectId);

  const confirm = async () => {
    if (!projectId || valid.length === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const count = await importBudget(
        projectId,
        fileName || 'pegado-desde-excel.csv',
        valid.map(({ code, description, unit, quantity, unit_cost }) => ({ code, description, unit, quantity, unit_cost })),
      );
      await onImportSuccess({ projectCode: project?.code ?? '', count });
      update('', '');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al importar el presupuesto.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-slate-900 shrink-0" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">Importar presupuesto desde Excel</h3>
              <p className="text-xs text-slate-500">
                Columnas: código, descripción, unidad, metrado, precio unitario (o parcial). Montos sin IGV.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Proyecto destino</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-end gap-2.5">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap">
                <Upload className="w-4 h-4" /> Subir Excel o CSV
                <input type="file" accept=".xlsx,.csv,.txt,.xls" onChange={handleFile} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => update(SAMPLE_BUDGET_CSV, 'ejemplo.csv')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Cargar ejemplo
              </button>
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> Plantilla .xlsx
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700">
                Contenido {fileName ? `· ${fileName}` : '(o pega aquí las filas copiadas de Excel)'}
              </label>
              {rawText && (
                <button type="button" onClick={() => update('', '')} className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">
                  Limpiar
                </button>
              )}
            </div>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => update(e.target.value)}
              placeholder={'codigo,descripcion,unidad,metrado,precio_unitario\n01,Obras preliminares,glb,1,18500.00'}
              className="w-full p-3 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-slate-900"
            />
          </div>

          {error && (
            <div className="p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          {rows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 text-slate-700">
                  <span className="font-semibold text-slate-900">Vista previa ({rows.length} filas)</span>
                  <span className="text-emerald-700 font-medium">{valid.length} válidas</span>
                  {invalid.length > 0 && <span className="text-red-700 font-medium">{invalid.length} con errores</span>}
                </div>
                <div className="font-mono-num font-semibold text-slate-900">Total referencial: {formatPEN(total)}</div>
              </div>
              <div className="overflow-x-auto max-h-56">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-slate-500">
                      <th className="py-2.5 px-3 font-medium">Código</th>
                      <th className="py-2.5 px-3 font-medium">Descripción</th>
                      <th className="py-2.5 px-3 font-medium">Und.</th>
                      <th className="py-2.5 px-3 font-medium text-right">Metrado</th>
                      <th className="py-2.5 px-3 font-medium text-right">P. unitario</th>
                      <th className="py-2.5 px-3 font-medium">Validación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="py-2 px-3 font-mono-num text-slate-900">{r.code || '—'}</td>
                        <td className="py-2 px-3 text-slate-700">{r.description || '—'}</td>
                        <td className="py-2 px-3 text-slate-600">{r.unit || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatNumber(r.quantity, 2)}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatPEN(r.unit_cost)}</td>
                        <td className="py-2 px-3">
                          {r.isValid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Válida
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" /> {r.errors.join(', ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Si un código ya existe en el proyecto, se actualiza. La importación queda en auditoría.
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-lg cursor-pointer">
              Cancelar
            </button>
            <button
              type="button"
              disabled={valid.length === 0 || submitting}
              onClick={confirm}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg cursor-pointer"
            >
              {submitting ? 'Importando…' : `Importar ${valid.length} partidas`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
