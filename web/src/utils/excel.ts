import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile from 'write-excel-file/browser';
import type { SheetData } from 'write-excel-file/browser';

/**
 * Interoperabilidad con Excel (RNF-03).
 *  - Exportación: tablas a .xlsx con montos como números (no texto), para que Excel pueda sumarlos.
 *  - Importación: la primera hoja de un .xlsx se convierte a texto separado por tabulaciones,
 *    el mismo formato que "copiar y pegar desde Excel", y lo lee `parseBudgetText`.
 */

export type ExcelColumnType = 'text' | 'money' | 'number' | 'percent' | 'date';

export interface ExcelColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
  type?: ExcelColumnType;
  width?: number;
}

const FORMATS: Partial<Record<ExcelColumnType, string>> = {
  money: '#,##0.00',
  number: '#,##0.###',
  percent: '0.0',
};

/** Arma la hoja (encabezado + filas). Separada de la descarga para poder probarla. */
export function buildSheet<T>(rows: T[], columns: ExcelColumn<T>[]): SheetData {
  const header = columns.map((c) => ({ value: c.header, fontWeight: 'bold' as const }));
  const body = rows.map((row) =>
    columns.map((c) => {
      const raw = c.value(row);
      if (raw === null || raw === undefined || raw === '') return null;
      const type = c.type ?? 'text';
      if (type === 'text') return { value: String(raw), type: String };
      if (type === 'date') {
        // Fechas ISO (yyyy-mm-dd o timestamp) → fecha de Excel
        const d = new Date(String(raw).length === 10 ? `${raw}T00:00:00` : String(raw));
        return Number.isNaN(d.getTime())
          ? { value: String(raw), type: String }
          : { value: d, type: Date, format: String(raw).length === 10 ? 'dd/mm/yyyy' : 'dd/mm/yyyy hh:mm' };
      }
      const n = Number(raw);
      if (Number.isNaN(n)) return { value: String(raw), type: String };
      return { value: n, type: Number, format: FORMATS[type] };
    }),
  );
  return [header, ...body] as SheetData;
}

export async function downloadXlsx<T>(
  fileName: string,
  sheetName: string,
  rows: T[],
  columns: ExcelColumn<T>[],
): Promise<void> {
  const data = buildSheet(rows, columns);
  await writeXlsxFile(data, {
    sheet: sheetName.slice(0, 31), // límite de Excel
    columns: columns.map((c) => ({ width: c.width ?? Math.max(12, c.header.length + 2) })),
    stickyRowsCount: 1,
  }).toFile(fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

/** Nombre de archivo con fecha: gastos_2026-12-04.xlsx */
export function datedFileName(base: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${base}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.xlsx`;
}

/** Celdas de una hoja → texto separado por tabulaciones (como al pegar desde Excel). */
export function sheetToTsv(rows: (string | number | boolean | Date | null)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          if (cell === null || cell === undefined) return '';
          if (cell instanceof Date) return cell.toISOString().slice(0, 10);
          return String(cell).replace(/[\t\r\n]+/g, ' ').trim();
        })
        .join('\t'),
    )
    .filter((line) => line.replace(/\t/g, '').trim().length > 0)
    .join('\n');
}

/** Lee la primera hoja de un .xlsx y la devuelve como texto separado por tabulaciones. */
export async function readXlsxAsTsv(file: File | Blob): Promise<string> {
  const rows = await readSheet(file);
  return sheetToTsv(rows);
}
