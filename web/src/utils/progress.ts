/**
 * Avance físico por metrado: el residente mide en obra lo ejecutado (p. ej., 45 m3 de 120 m3)
 * y el sistema calcula el porcentaje. Las partidas globales se siguen reportando en %.
 * La base recalcula el % con progress_from_qty(); aquí solo se muestra y se valida antes de enviar.
 */

const GLOBAL_UNITS = new Set(['glb', 'global', 'gl', 'est', 'estimado']);

/** true si la partida se puede medir en su unidad (no es global y tiene metrado mayor a 1). */
export function isMeasurable(unit: string | null | undefined, quantity: number | null | undefined): boolean {
  const u = (unit ?? '').trim().toLowerCase().replace(/\.$/, '');
  return !GLOBAL_UNITS.has(u) && Number(quantity) > 1;
}

/** % de avance a partir del metrado ejecutado, con 2 decimales (igual que la base). */
export function pctFromQty(executed: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.round((10000 * executed) / total) / 100;
}

/** Metrado equivalente a un % (para precargar el último avance validado). */
export function qtyFromPct(pct: number, total: number): number {
  return Math.round(Number(pct) * Number(total)) / 100;
}

/** Mensaje de error si el metrado no es válido; null si está bien. */
export function qtyError(executed: number, total: number, unit: string): string | null {
  if (!Number.isFinite(executed) || executed < 0) return 'Ingresa el metrado ejecutado acumulado (0 o más).';
  if (executed > total) {
    return `El metrado ejecutado (${executed}) no puede superar el metrado de la partida (${total} ${unit}).`;
  }
  return null;
}
