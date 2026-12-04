import { describe, expect, it } from 'vitest';
import { parseAmount, parseBudgetText, SAMPLE_BUDGET_CSV } from './budgetImport';

describe('parseAmount', () => {
  it.each([
    ['1250.5', 1250.5],
    ['1,250.50', 1250.5],
    ['1.250,50', 1250.5],
    ['S/ 1250.5', 1250.5],
    ['s/ 18 500.00', 18500],
    ['"980.00"', 980],
    ['72,5', 72.5],
    ['1,234,567.89', 1234567.89],
  ])('convierte %s en %d', (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected);
  });

  it('devuelve NaN para texto vacío o no numérico', () => {
    expect(parseAmount('')).toBeNaN();
    expect(parseAmount('   ')).toBeNaN();
    expect(parseAmount('abc')).toBeNaN();
  });
});

describe('parseBudgetText', () => {
  it('devuelve una lista vacía si no hay líneas', () => {
    expect(parseBudgetText('')).toEqual([]);
    expect(parseBudgetText('\n\n  \n')).toEqual([]);
  });

  it('lee el CSV de ejemplo con encabezado y todas las filas son válidas', () => {
    const rows = parseBudgetText(SAMPLE_BUDGET_CSV);
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.isValid)).toBe(true);
    expect(rows[1]).toMatchObject({
      rowNumber: 3,
      code: '02',
      description: 'Estructuras de concreto armado',
      unit: 'm3',
      quantity: 120,
      unit_cost: 980,
      errors: [],
    });
  });

  it('acepta punto y coma con decimales en coma (Excel en español)', () => {
    const text = 'Partida;Descripción;Und;Cantidad;Precio\n01;Muros;m2;1.200,5;72,50';
    const [row] = parseBudgetText(text);
    expect(row).toMatchObject({ code: '01', unit: 'm2', quantity: 1200.5, unit_cost: 72.5, isValid: true });
  });

  it('acepta columnas separadas por tabulación (pegado desde Excel)', () => {
    const text = 'codigo\tdescripcion\tunidad\tmetrado\tprecio_unitario\n05\tPintura\tm2\t300\t12.4';
    const [row] = parseBudgetText(text);
    expect(row).toMatchObject({ code: '05', description: 'Pintura', quantity: 300, unit_cost: 12.4, isValid: true });
  });

  it('respeta comas dentro de comillas', () => {
    const text = 'codigo,descripcion,unidad,metrado,precio_unitario\n03,"Acabados (pisos, pintura)",m2,10,"1,500.00"';
    const [row] = parseBudgetText(text);
    expect(row.description).toBe('Acabados (pisos, pintura)');
    expect(row.unit_cost).toBe(1500);
    expect(row.isValid).toBe(true);
  });

  it('sin encabezado usa el orden codigo, descripcion, unidad, metrado, precio', () => {
    const [row] = parseBudgetText('07,Drywall,m2,640,150');
    expect(row).toMatchObject({ rowNumber: 1, code: '07', quantity: 640, unit_cost: 150, isValid: true });
  });

  it('calcula el precio unitario desde el parcial cuando no viene el precio', () => {
    const [row] = parseBudgetText('codigo,descripcion,unidad,metrado,parcial\n02,Concreto,m3,3,1000');
    expect(row.unit_cost).toBe(333.33);
    expect(row.isValid).toBe(true);
  });

  it('ignora el BOM y los saltos de línea de Windows', () => {
    const rows = parseBudgetText('﻿codigo,descripcion,unidad,metrado,precio_unitario\r\n01,Trazo,glb,1,500\r\n');
    expect(rows).toHaveLength(1);
    expect(rows[0].code).toBe('01');
  });

  it('marca errores por fila sin descartar la fila', () => {
    const text = [
      'codigo,descripcion,unidad,metrado,precio_unitario',
      ',,,0,-5',
      '02,Concreto,m3,abc,xyz',
    ].join('\n');
    const [first, second] = parseBudgetText(text);

    expect(first.isValid).toBe(false);
    expect(first.errors).toEqual([
      'Falta código',
      'Falta descripción',
      'Falta unidad',
      'Metrado inválido',
      'Precio unitario inválido',
    ]);

    expect(second.isValid).toBe(false);
    expect(second.errors).toEqual(['Metrado inválido', 'Precio unitario inválido']);
    // Los valores no numéricos se dejan en 0 para la vista previa
    expect(second.quantity).toBe(0);
    expect(second.unit_cost).toBe(0);
  });
});
