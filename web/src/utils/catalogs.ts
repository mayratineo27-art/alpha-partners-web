/**
 * Catálogos del negocio tomados del Brochure Alpha Partners 2025.
 * Línea de servicio = qué vende la empresa (8 líneas, p. 3 del brochure).
 * Tipología = qué tipo de obra es (los proyectos del portafolio del brochure).
 * Deben coincidir con los CHECK de public.projects (01_schema.sql / 06_linea_tipologia.sql).
 */

export const SERVICE_LINES = [
  'Diseño arquitectónico',
  'Construcción de viviendas y edificios',
  'Desarrollo de proyectos emblemáticos',
  'Renovación y remodelación',
  'Consultoría y gestión de proyectos',
  'Construcción de espacios comerciales',
  'Soluciones sostenibles',
  'Servicios postventa',
] as const;

export type ServiceLine = (typeof SERVICE_LINES)[number];

export const TYPOLOGY_LABEL = {
  vivienda_unifamiliar: 'Vivienda unifamiliar',
  edificio_multifamiliar: 'Edificio multifamiliar',
  edificio_mixto: 'Edificio de uso mixto',
  casa_campo: 'Casa de campo / playa',
  comercial_retail: 'Local comercial (retail)',
  oficinas: 'Oficinas',
  educacion: 'Educación',
  salud: 'Salud',
  hotel: 'Hotel',
  remodelacion_interiores: 'Remodelación de interiores',
  infraestructura_saneamiento: 'Infraestructura y saneamiento',
  urbanizacion: 'Urbanización / habilitación urbana',
  otra: 'Otra',
} as const;

export type Typology = keyof typeof TYPOLOGY_LABEL;

export const TYPOLOGIES = Object.keys(TYPOLOGY_LABEL) as Typology[];

export function typologyLabel(value: string | null | undefined): string {
  return value && value in TYPOLOGY_LABEL ? TYPOLOGY_LABEL[value as Typology] : 'Sin tipología';
}
