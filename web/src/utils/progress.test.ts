import { describe, expect, it } from 'vitest';
import { isMeasurable, pctFromQty, qtyError, qtyFromPct } from './progress';

describe('isMeasurable', () => {
  it('las partidas con unidad física y metrado se reportan por metrado', () => {
    expect(isMeasurable('m3', 610)).toBe(true);
    expect(isMeasurable('m2', 640)).toBe(true);
    expect(isMeasurable('und', 12)).toBe(true);
  });

  it('las globales o de metrado 1 se reportan en %', () => {
    expect(isMeasurable('glb', 1)).toBe(false);
    expect(isMeasurable('GLB', 3)).toBe(false);
    expect(isMeasurable('Global', 1)).toBe(false);
    expect(isMeasurable('und', 1)).toBe(false);
    expect(isMeasurable('m3', 0)).toBe(false);
    expect(isMeasurable(null, null)).toBe(false);
  });
});

describe('pctFromQty / qtyFromPct', () => {
  it('calcula el % como la base (2 decimales)', () => {
    expect(pctFromQty(45, 120)).toBe(37.5);
    expect(pctFromQty(457.5, 610)).toBe(75);
    expect(pctFromQty(1, 3)).toBe(33.33);
    expect(pctFromQty(10, 0)).toBe(0);
  });

  it('convierte el último % validado en metrado', () => {
    expect(qtyFromPct(70, 610)).toBe(427);
    expect(qtyFromPct(37.5, 120)).toBe(45);
  });
});

describe('qtyError', () => {
  it('no permite superar el metrado ni valores negativos', () => {
    expect(qtyError(700, 610, 'm3')).toBe('El metrado ejecutado (700) no puede superar el metrado de la partida (610 m3).');
    expect(qtyError(-1, 610, 'm3')).toMatch(/0 o más/);
    expect(qtyError(Number.NaN, 610, 'm3')).toMatch(/0 o más/);
    expect(qtyError(610, 610, 'm3')).toBeNull();
    expect(qtyError(0, 610, 'm3')).toBeNull();
  });
});
