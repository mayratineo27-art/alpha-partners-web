import type { BudgetImportPreviewRow, BudgetImportRow } from '../types/database';

/**
 * Lee un presupuesto exportado de Excel como CSV (coma o punto y coma) o pegado directamente
 * desde Excel (columnas separadas por tabulación).
 *
 * Columnas aceptadas (en este orden si no hay encabezado):
 *   codigo, descripcion, unidad, metrado, precio_unitario
 * Con encabezado se reconocen también: item/partida, und, cantidad, costo_unitario/precio,
 * y "parcial"/"monto" (si solo viene el parcial, el precio unitario = parcial / metrado).
 *
 * Solo valida y prepara filas: el cálculo del presupuesto (metrado × precio) lo hace la base.
 */

const HEADER_ALIASES: Record<keyof BudgetImportRow | 'total', string[]> = {
  code: ['codigo', 'código', 'item', 'ítem', 'partida', 'code', 'codigo_partida'],
  description: ['descripcion', 'descripción', 'description', 'detalle'],
  unit: ['unidad', 'und', 'und.', 'unit', 'um'],
  quantity: ['metrado', 'cantidad', 'quantity', 'cant', 'cant.'],
  unit_cost: ['precio_unitario', 'precio', 'p.u.', 'pu', 'costo_unitario', 'unit_cost', 'precio unitario'],
  total: ['parcial', 'monto', 'total', 'monto_presupuestado', 'subtotal'],
};

function normalize(h: string): string {
  return h.trim().toLowerCase().replace(/^"|"$/g, '');
}

/** "1,250.50" | "1.250,50" | "S/ 1250.5" → 1250.5 */
export function parseAmount(raw: string): number {
  let s = raw.replace(/S\/|s\/|\s/g, '').replace(/^"|"$/g, '');
  if (!s) return NaN;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) {
    // coma decimal (1.250,50)
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    // punto decimal (1,250.50)
    s = s.replace(/,/g, '');
  }
  return Number(s);
}

function splitLine(line: string, delimiter: string): string[] {
  if (delimiter === '\t') return line.split('\t').map((c) => c.trim());
  // CSV con comillas
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function parseBudgetText(text: string): BudgetImportPreviewRow[] {
  const lines = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const first = lines[0];
  const delimiter = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
  const headerCells = splitLine(first, delimiter).map(normalize);

  const findCol = (key: keyof typeof HEADER_ALIASES) =>
    headerCells.findIndex((h) => HEADER_ALIASES[key].includes(h));

  const hasHeader = findCol('code') >= 0 || findCol('description') >= 0;
  const idx = hasHeader
    ? {
        code: findCol('code'),
        description: findCol('description'),
        unit: findCol('unit'),
        quantity: findCol('quantity'),
        unit_cost: findCol('unit_cost'),
        total: findCol('total'),
      }
    : { code: 0, description: 1, unit: 2, quantity: 3, unit_cost: 4, total: -1 };

  const rows: BudgetImportPreviewRow[] = [];
  for (let i = hasHeader ? 1 : 0; i < lines.length; i++) {
    const cols = splitLine(lines[i], delimiter);
    const get = (j: number) => (j >= 0 ? (cols[j] ?? '').replace(/^"|"$/g, '').trim() : '');

    const code = get(idx.code);
    const description = get(idx.description);
    const unit = get(idx.unit);
    const quantity = parseAmount(get(idx.quantity));
    let unitCost = parseAmount(get(idx.unit_cost));
    if (Number.isNaN(unitCost) && idx.total >= 0) {
      const total = parseAmount(get(idx.total));
      if (!Number.isNaN(total) && quantity > 0) unitCost = Math.round((total / quantity) * 100) / 100;
    }

    const errors: string[] = [];
    if (!code) errors.push('Falta código');
    if (!description) errors.push('Falta descripción');
    if (!unit) errors.push('Falta unidad');
    if (Number.isNaN(quantity) || quantity <= 0) errors.push('Metrado inválido');
    if (Number.isNaN(unitCost) || unitCost < 0) errors.push('Precio unitario inválido');

    rows.push({
      rowNumber: i + 1,
      code,
      description,
      unit,
      quantity: Number.isNaN(quantity) ? 0 : quantity,
      unit_cost: Number.isNaN(unitCost) ? 0 : unitCost,
      isValid: errors.length === 0,
      errors,
    });
  }
  return rows;
}

export const SAMPLE_BUDGET_CSV = [
  'codigo,descripcion,unidad,metrado,precio_unitario',
  '01,Obras preliminares y trazo,glb,1,18500.00',
  '02,Estructuras de concreto armado,m3,120,980.00',
  '03,Albañilería y tarrajeo,m2,850,72.50',
  '04,Instalaciones sanitarias y eléctricas,glb,1,64000.00',
].join('\n');
