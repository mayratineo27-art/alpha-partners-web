# Alpha Partners Perú — Control Físico-Financiero (frontend)

React 19 + Vite + TypeScript + Tailwind CSS 4, conectado a Supabase. MVP del curso GP-TI-501.

## Puesta en marcha

1. Requisitos: Node.js 20+.
2. `npm install`
3. Copia `.env.example` como `.env.local` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`
   (Supabase → Project Settings → API). **Nunca** uses la `service_role` key aquí.
4. `npm run dev` → http://localhost:3000
5. Ingresa con una de las cuentas del piloto (en `npm run dev` la pantalla de inicio las lista; en producción no se muestran) (`gerencia@`, `finanzas@`, `residente1@`, `residente2@alphapartners.test`)
   y la contraseña con la que se crearon en Supabase Auth.

El backend debe estar montado antes (`../supabase/01_schema.sql`, `02_seed.sql` y, para fotos, `03_storage.sql`).

## Reglas de alineación con el backend

- Los nombres de campos son los de la base (`deviation_pct`, `progress_pct`, `health`…). Ver `src/types/database.ts`.
- **El frontend no calcula indicadores.** Desviación, valor ganado, márgenes y salud vienen de las vistas
  `v_project_finance`, `v_item_finance`, `v_project_margins` y `v_delegation`.
- **Los cambios de estado van siempre por RPC:** `validate_field_update`, `resubmit_field_update`,
  `review_expense`, `annul_expense`, `acknowledge_alert`, `import_budget`.
- Toda la comunicación con Supabase está en `src/services/api.ts`.

## Pantallas por rol

| Ruta | Gerencia | Finanzas | Campo |
|---|---|---|---|
| `/dashboard` | Tablero ejecutivo con filtros por proyecto y estado, márgenes, actividades delegadas, decisión ante alertas | Tablero operativo con filtros | — |
| `/proyectos` | Proyectos y partidas: alta, edición y cambio de estado, importación (.xlsx o CSV) y exportación a Excel | Igual | Mis obras (sin montos) |
| `/seguimiento` | Validar u observar reportes | Validar u observar reportes | Reportar avance, incidencia y foto; corregir observados |
| `/gastos` | Registrar, aprobar (incluye sobregiros), rechazar, anular, exportar a Excel | Registrar, aprobar, rechazar, anular, exportar a Excel | Requerimientos (quedan pendientes) |
| `/auditoria` | Auditoría y exportación CSV | — | — |

## Estructura

```
src/
├── lib/supabase.ts        cliente (anon key) y bucket de fotos
├── lib/routes.ts          rutas permitidas por rol
├── services/api.ts        única capa de acceso a datos (tablas, vistas, RPC, Storage)
├── types/database.ts      tipos 1:1 con 01_schema.sql
├── types/app.ts           estado de la app y props comunes
├── utils/formatters.ts    formato S/, fechas y etiquetas (sin cálculos de negocio)
├── utils/budgetImport.ts  lectura de presupuesto CSV / pegado desde Excel
├── utils/excel.ts         exportación a .xlsx e importación de .xlsx
├── utils/progress.ts      avance por metrado ejecutado (% calculado, validación contra el metrado)
├── utils/catalogs.ts      líneas de servicio y tipologías de obra del brochure
├── utils/image.ts         compresión de fotos en el navegador (≤ 1280 px, < 450 KB)
└── components/            pantallas
```

## Pruebas

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas unitarias y de componentes (Vitest + Testing Library) |
| `npm run test:watch` | Igual, y se repiten al guardar cambios |
| `npm run test:e2e` | Pruebas E2E en Chromium (Playwright) |
| `npm run test:e2e:ui` | E2E con la interfaz de Playwright, para ver cada paso |
| `npm run test:all` | Todas |

La primera vez, instala el navegador de Playwright: `npx playwright install chromium`.

**Unitarias** (`src/**/*.test.ts(x)`): lectura de presupuestos CSV/Excel (`budgetImport`), formatos de soles,
porcentajes y fechas (`formatters`), rutas por rol (`routes`), la capa `api.ts` (traducción de errores de la base,
limpieza de datos antes de enviarlos, RPC) y la pantalla de inicio de sesión. Supabase se simula con `vi.mock`.

**E2E** (`e2e/`): abren la app real en el navegador en el puerto 3100 (no choca con `npm run dev`). Supabase se
simula en `e2e/support/mockSupabase.ts`, con datos de `e2e/support/fixtures.ts` y una versión simplificada de RLS
(cada rol recibe solo lo que la base le dejaría leer). **No usan la base real ni contraseñas reales**, y cualquier
llamada a `*.supabase.co` se bloquea. El simulador guarda lo que la app envía y aplica las reglas principales de la
base (Campo siempre registra como pendiente, nadie aprueba lo que registró, el sobregiro solo lo aprueba Gerencia,
motivos obligatorios, auditoría de cada cambio).

| Archivo | Qué prueba |
|---|---|
| `auth.spec.ts` | Inicio y cierre de sesión, contraseña incorrecta, sesión al recargar |
| `roles.spec.ts` | Menú y pantallas de cada rol, rutas no permitidas, Campo sin montos ni tablero |
| `gerencia.spec.ts` | Decisión ante alerta (y su registro en auditoría), aprobar sobregiro, registrar gasto en partida con sobregiro, anular con motivo, buscar en auditoría |
| `finanzas.spec.ts` | Crear proyecto (todos los campos, obligatorios, código repetido), importar presupuesto pegado de Excel, registrar gasto aprobado o pendiente, validar RUC y monto, sobregiro → enviar a Gerencia, aprobar / rechazar / anular, no aprobar lo propio, buscar gastos, validar u observar reportes de campo |
| `mejoras.spec.ts` | Importar un .xlsx, rechazar .xls, exportar gastos y partidas a Excel (montos como números), editar un proyecto (línea y tipología), recálculo del avance cuando un adicional cambia el metrado, filtrar la cartera y el tablero por línea de servicio y tipología, Gerencia valida un reporte |
| `campo.spec.ts` | Reportar avance por metrado ejecutado (el % lo calcula el sistema) con cuadrilla, incidencia, notas y foto comprimida con miniatura; rechazar metrado mayor al de la partida; partida global por hitos en %; quitar foto y rechazar archivos que no son imagen; corregir un reporte observado; enviar requerimiento de compra (siempre pendiente, sin botones de aprobación) |

Lo que estas pruebas **no** cubren: las reglas de la base (RLS, triggers, RPC de `01_schema.sql`). Esas se prueban
contra Supabase.

## Importar presupuesto

Sube el archivo .xlsx directamente (se lee la primera hoja), un CSV, o copia las filas de Excel y pégalas en el modal.
El botón “Plantilla .xlsx” descarga una plantilla con las columnas esperadas. El formato antiguo .xls no es compatible. Columnas: código, descripción, unidad,
metrado y precio unitario (o parcial). Montos sin IGV. Si un código ya existe en el proyecto, se actualiza.
