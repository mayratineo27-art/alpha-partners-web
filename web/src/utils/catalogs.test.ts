import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVICE_LINES, TYPOLOGIES, typologyLabel } from './catalogs';

const schema = readFileSync(resolve(__dirname, '../../../supabase/01_schema.sql'), 'utf-8');

describe('catálogos del brochure', () => {
  it('son las 8 líneas de servicio del brochure', () => {
    expect(SERVICE_LINES).toHaveLength(8);
  });

  it('coinciden con los CHECK de la base (01_schema.sql)', () => {
    for (const line of SERVICE_LINES) expect(schema).toContain(`'${line}'`);
    for (const t of TYPOLOGIES) expect(schema).toContain(`'${t}'`);
  });

  it('muestra la etiqueta de la tipología', () => {
    expect(typologyLabel('edificio_multifamiliar')).toBe('Edificio multifamiliar');
    expect(typologyLabel(null)).toBe('Sin tipología');
    expect(typologyLabel('desconocida')).toBe('Sin tipología');
  });
});
