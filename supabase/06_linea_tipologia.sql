-- =============================================================================
-- 06_linea_tipologia.sql  (04/12/2026)
-- Línea de servicio = lista cerrada de las 8 líneas del Brochure Alpha Partners 2025.
-- Tipología de obra = columna nueva (vivienda, multifamiliar, retail, saneamiento…) para filtrar la cartera.
-- Solo hace falta en una base montada antes de esta fecha: 01_schema.sql ya lo incluye.
-- No borra datos. Los proyectos con una línea antigua que no esté en la lista conservan su valor
-- (la restricción es NOT VALID: se exige al crear o editar, no a lo ya registrado).
-- =============================================================================

alter table public.projects add column if not exists typology text not null default 'otra';

-- Proyectos del escenario de prueba (02_seed.sql): pasan a las líneas exactas del brochure
update public.projects set service_line = 'Construcción de viviendas y edificios', typology = 'edificio_multifamiliar' where service_line = 'Construcción de viviendas y edificios – multifamiliar';
update public.projects set service_line = 'Renovación y remodelación', typology = 'comercial_retail' where service_line = 'Renovación y remodelación / Espacios comerciales – retail';
update public.projects set service_line = 'Soluciones sostenibles', typology = 'infraestructura_saneamiento' where service_line = 'Infraestructura y saneamiento / Soluciones sostenibles';

alter table public.projects drop constraint if exists projects_service_line_check;
alter table public.projects add constraint projects_service_line_check check (service_line in (
    'Diseño arquitectónico',
    'Construcción de viviendas y edificios',
    'Desarrollo de proyectos emblemáticos',
    'Renovación y remodelación',
    'Consultoría y gestión de proyectos',
    'Construcción de espacios comerciales',
    'Soluciones sostenibles',
    'Servicios postventa')) not valid;

alter table public.projects drop constraint if exists projects_typology_check;
alter table public.projects add constraint projects_typology_check check (typology in (
    'vivienda_unifamiliar', 'edificio_multifamiliar', 'edificio_mixto', 'casa_campo',
    'comercial_retail', 'oficinas', 'educacion', 'salud',
    'hotel', 'remodelacion_interiores', 'infraestructura_saneamiento', 'urbanizacion',
    'otra'));
