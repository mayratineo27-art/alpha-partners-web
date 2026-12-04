import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatDateShort,
  formatDateTime,
  formatNumber,
  formatPct,
  formatPEN,
  formatSignedPct,
  getRoleLabel,
  healthClass,
  itemAlertClass,
  todayISO,
} from './formatters';

// Intl puede usar espacio normal o no separable entre "S/" y el número.
const squash = (s: string) => s.replace(/\s/g, ' ');

describe('formatPEN', () => {
  it('formatea soles con dos decimales y símbolo S/', () => {
    expect(squash(formatPEN(1250.5))).toBe('S/ 1,250.50');
    expect(squash(formatPEN(0))).toBe('S/ 0.00');
  });

  it('trata null y undefined como 0', () => {
    expect(squash(formatPEN(null))).toBe('S/ 0.00');
    expect(squash(formatPEN(undefined))).toBe('S/ 0.00');
  });

  it('muestra montos negativos', () => {
    expect(squash(formatPEN(-30))).toContain('30.00');
    expect(formatPEN(-30)).toContain('-');
  });
});

describe('formatNumber', () => {
  it('usa separador de miles y los decimales indicados', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89');
    expect(formatNumber(3.14159, 0)).toBe('3');
    expect(formatNumber(null)).toBe('0.00');
  });
});

describe('formatPct y formatSignedPct', () => {
  it('formatea porcentajes y usa — cuando no hay dato', () => {
    expect(formatPct(43.44)).toBe('43.4%');
    expect(formatPct(5, 0)).toBe('5%');
    expect(formatPct(null)).toBe('—');
    expect(formatPct(undefined)).toBe('—');
    expect(formatPct(Number.NaN)).toBe('—');
  });

  it('agrega + a las desviaciones positivas', () => {
    expect(formatSignedPct(11.42)).toBe('+11.4%');
    expect(formatSignedPct(-2.5)).toBe('-2.5%');
    expect(formatSignedPct(0)).toBe('0.0%');
    expect(formatSignedPct(null)).toBe('—');
  });
});

describe('fechas', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formatDateShort no corre la fecha por la zona horaria', () => {
    expect(formatDateShort('2026-11-27')).toMatch(/27/);
    expect(formatDateShort('2026-11-27')).toMatch(/2026/);
    expect(formatDateShort('2026-01-01')).toMatch(/^01/);
  });

  it('devuelve — sin valor y el texto original si no es fecha', () => {
    expect(formatDateShort(null)).toBe('—');
    expect(formatDateShort('no-es-fecha')).toBe('no-es-fecha');
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatDateTime('xyz')).toBe('xyz');
  });

  it('formatDateTime incluye día, año y hora', () => {
    const out = formatDateTime('2026-11-25T10:12:00-05:00');
    expect(out).toMatch(/2026/);
    expect(out).toMatch(/\d{2}:\d{2}/);
  });

  it('todayISO devuelve la fecha local en formato AAAA-MM-DD', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 23, 30)); // 3 dic 2026, 23:30 hora local
    expect(todayISO()).toBe('2026-12-03');
  });
});

describe('etiquetas y colores', () => {
  it('traduce los roles', () => {
    expect(getRoleLabel('gerencia')).toBe('Gerencia General');
    expect(getRoleLabel('finanzas')).toBe('Finanzas');
    expect(getRoleLabel('campo')).toBe('Residente de Campo');
  });

  it('asigna colores según la salud del proyecto', () => {
    expect(healthClass('alerta')).toBe('text-red-700');
    expect(healthClass('pendiente_validacion')).toBe('text-amber-700');
    expect(healthClass('ok')).toBe('text-emerald-700');
  });

  it('asigna colores según la alerta de la partida', () => {
    expect(itemAlertClass('sobregiro')).toBe('text-red-700');
    expect(itemAlertClass('desviacion')).toBe('text-red-700');
    expect(itemAlertClass('preventiva')).toBe('text-amber-700');
    expect(itemAlertClass('ok')).toBe('text-emerald-700');
  });
});
