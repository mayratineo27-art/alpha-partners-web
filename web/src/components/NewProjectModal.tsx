import React, { useEffect, useState } from 'react';
import { AlertTriangle, FolderPlus, Pencil, X } from 'lucide-react';
import { createProject, updateProject } from '../services/api';
import type { Profile, Project, ProjectStatus } from '../types/database';
import { PROJECT_STATUS_LABEL } from '../utils/formatters';
import { SERVICE_LINES, TYPOLOGIES, TYPOLOGY_LABEL } from '../utils/catalogs';

interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  residents: Profile[];
  onCreated: (projectId: string, code: string) => void;
  /** Si se pasa, el formulario edita ese proyecto en lugar de crear uno. */
  project?: Project | null;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({ isOpen, onClose, residents, onCreated, project }) => {
  const isEdit = Boolean(project);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [serviceLine, setServiceLine] = useState<string>(SERVICE_LINES[0]);
  const [typology, setTypology] = useState<string>('');
  const [client, setClient] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('planificado');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [contract, setContract] = useState('');
  const [threshold, setThreshold] = useState('5');
  const [residentId, setResidentId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Al abrir en modo edición, carga los datos actuales del proyecto
  useEffect(() => {
    if (!isOpen || !project) return;
    setCode(project.code);
    setName(project.name);
    // Una línea antigua (fuera del brochure) obliga a elegir una de la lista al guardar
    setServiceLine((SERVICE_LINES as readonly string[]).includes(project.service_line) ? project.service_line : '');
    setTypology(project.typology ?? '');
    setClient(project.client);
    setLocation(project.location ?? '');
    setStatus(project.status);
    setStartDate(project.start_date ?? '');
    setEndDate(project.end_date_planned ?? '');
    setContract(String(project.contract_amount));
    setThreshold(String(project.alert_threshold_pct));
    setResidentId(project.resident_id ?? '');
    setError('');
  }, [isOpen, project]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(contract);
    const thr = Number(threshold);
    if (!code.trim() || !name.trim() || !client.trim() || !serviceLine || !typology) {
      setError('Completa código, nombre, cliente, línea de servicio y tipología.');
      return;
    }
    if (Number.isNaN(amount) || amount < 0) {
      setError('El monto del contrato debe ser un número válido (S/ sin IGV).');
      return;
    }
    if (Number.isNaN(thr) || thr <= 0) {
      setError('El umbral de alerta debe ser mayor a 0 %.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const fields = {
        name: name.trim(),
        service_line: serviceLine,
        typology,
        client: client.trim(),
        location: location.trim() || undefined,
        status,
        start_date: startDate || undefined,
        end_date_planned: endDate || undefined,
        contract_amount: amount,
        alert_threshold_pct: thr,
        resident_id: residentId || null,
      };
      const saved = project
        ? await updateProject(project.id, fields)
        : await createProject({ code: code.trim().toUpperCase(), ...fields });
      onCreated(saved.id, saved.code);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : isEdit ? 'No se pudo guardar el proyecto.' : 'No se pudo crear el proyecto.');
    } finally {
      setSaving(false);
    }
  };

  const input =
    'w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {isEdit ? <Pencil className="w-5 h-5 text-slate-900" /> : <FolderPlus className="w-5 h-5 text-slate-900" />}
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                {isEdit ? `Editar proyecto ${project?.code}` : 'Nuevo proyecto'}
              </h3>
              <p className="text-xs text-slate-500">
                {isEdit ? 'Los cambios quedan registrados en auditoría' : 'Luego importa sus partidas desde Excel'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Código *">
            <input
              className={`${input} disabled:bg-slate-100 disabled:text-slate-500`}
              value={code}
              disabled={isEdit}
              onChange={(e) => setCode(e.target.value)}
              placeholder="AP-2026-030"
            />
          </Field>
          <Field label="Estado">
            <select className={input} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              {(Object.keys(PROJECT_STATUS_LABEL) as ProjectStatus[]).map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nombre del proyecto *" wide>
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Casa de Campo Cieneguilla" />
          </Field>
          <Field label="Línea de servicio *">
            <select className={input} value={serviceLine} onChange={(e) => setServiceLine(e.target.value)}>
              {!serviceLine && <option value="">Elige una línea del brochure…</option>}
              {SERVICE_LINES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {isEdit && project && !serviceLine && (
              <p className="mt-1 text-[11px] text-amber-700">Línea anterior: «{project.service_line}». Elige la equivalente.</p>
            )}
          </Field>
          <Field label="Tipología de obra *">
            <select className={input} value={typology} onChange={(e) => setTypology(e.target.value)}>
              <option value="">Elige el tipo de obra…</option>
              {TYPOLOGIES.map((t) => (
                <option key={t} value={t}>
                  {TYPOLOGY_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cliente *">
            <input className={input} value={client} onChange={(e) => setClient(e.target.value)} />
          </Field>
          <Field label="Ubicación">
            <input className={input} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Distrito, Lima" />
          </Field>
          <Field label="Inicio">
            <input type="date" className={input} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Fin planificado">
            <input type="date" className={input} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
          <Field label="Monto del contrato (S/ sin IGV) *">
            <input type="number" min="0" step="0.01" className={`${input} font-mono-num`} value={contract} onChange={(e) => setContract(e.target.value)} />
          </Field>
          <Field label="Umbral de alerta (%)">
            <input type="number" min="0.5" step="0.5" className={`${input} font-mono-num`} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </Field>
          <Field label="Residente de obra" wide>
            <select className={input} value={residentId} onChange={(e) => setResidentId(e.target.value)}>
              <option value="">Sin asignar</option>
              {residents.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.full_name} · {r.email}
                </option>
              ))}
            </select>
          </Field>
          {error && (
            <div className="sm:col-span-2 p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-lg cursor-pointer">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
          >
            {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear proyecto'}
          </button>
        </div>
      </form>
    </div>
  );
};

const Field: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({ label, wide, children }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <label className="block text-xs font-medium text-slate-700 mb-1.5">{label}</label>
    {children}
  </div>
);
