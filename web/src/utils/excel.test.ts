import { describe, expect, it } from 'vitest';
import { parseBudgetText } from './budgetImport';
import { buildSheet, datedFileName, sheetToTsv } from './excel';

describe('buildSheet', () => {
  const rows = [
    { code: '01', amount: 1250.5, pct: 72.25, date: '2026-12-02', note: null as string | null },
    { code: '02', amount: 'abc', pct: null, date: 'sin fecha', note: 'ok' },
  ];
  const sheet = buildSheet(rows, [
    { header: 'Código', value: (r) => r.code },
    { header: 'Monto', value: (r) => r.amount, type: 'money' },
    { header: '%', value: (r) => r.pct, type: 'percent' },
    { header: 'Fecha', value: (r) => r.date, type: 'date' },
    { header: 'Nota', value: (r) => r.note },
  ]);

  it('pone el encabezado en negrita', () => {
    expect(sheet[0]).toEqual([
      { value: 'Código', fontWeight: 'bold' },
      { value: 'Monto', fontWeight: 'bold' },
      { value: '%', fontWeight: 'bold' },
      { value: 'Fecha', fontWeight: 'bold' },
      { value: 'Nota', fontWeight: 'bold' },
    ]);
  });

  it('guarda los montos como números con formato, no como texto', () => {
    expect(sheet[1][1]).toEqual({ value: 1250.5, type: Number, format: '#,##0.00' });
    expect(sheet[1][2]).toEqual({ value: 72.25, type: Number, format: '0.0' });
  });

  it('los códigos quedan como texto (no pierden el cero inicial)', () => {
    expect(sheet[1][0]).toEqual({ value: '01', type: String });
  });

  it('convierte fechas ISO a fecha de Excel', () => {
    const cell = sheet[1][3] as { value: Date; format: string };
    expect(cell.value).toBeInstanceOf(Date);
    expect(cell.value.getFullYear()).toBe(2026);
    expect(cell.value.getDate()).toBe(2);
    expect(cell.format).toBe('dd/mm/yyyy');
  });

  it('deja vacías las celdas nulas y como texto lo que no es número o fecha', () => {
    expect(sheet[1][4]).toBeNull();
    expect(sheet[2][1]).toEqual({ value: 'abc', type: String });
    expect(sheet[2][2]).toBeNull();
    expect(sheet[2][3]).toEqual({ value: 'sin fecha', type: String });
  });
});

describe('sheetToTsv', () => {
  it('convierte la hoja al formato de "pegar desde Excel" y lo lee el importador', () => {
    const tsv = sheetToTsv([
      ['codigo', 'descripcion', 'unidad', 'metrado', 'precio_unitario'],
      ['01', 'Obras preliminares\ny trazo', 'glb', 1, 18500],
      [null, null, null, null, null],
      ['02', 'Concreto', 'm3', 120.5, 980.25],
    ]);
    expect(tsv.split('\n')).toHaveLength(3); // la fila vacía se descarta
    const rows = parseBudgetText(tsv);
    expect(rows.map(({ code, description, quantity, unit_cost, isValid }) => ({ code, description, quantity, unit_cost, isValid }))).toEqual([
      { code: '01', description: 'Obras preliminares y trazo', quantity: 1, unit_cost: 18500, isValid: true },
      { code: '02', description: 'Concreto', quantity: 120.5, unit_cost: 980.25, isValid: true },
    ]);
  });
});

describe('datedFileName', () => {
  it('agrega la fecha del día', () => {
    expect(datedFileName('gastos')).toMatch(/^gastos_\d{4}-\d{2}-\d{2}\.xlsx$/);
  });
});
