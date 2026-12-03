# Alpha Partners Perú — Control Físico-Financiero (frontend)

React 19 + Vite + TypeScript + Tailwind CSS 4, conectado a Supabase. MVP del curso GP-TI-501.

## Puesta en marcha

1. Requisitos: Node.js 20+.
2. `npm install`
3. Copia `.env.example` como `.env.local` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`
   (Supabase → Project Settings → API). **Nunca** uses la `service_role` key aquí.
4. `npm run dev` → http://localhost:3000
5. Ingresa con una de las cuentas del piloto (`gerencia@`, `finanzas@`, `residente1@`, `residente2@alphapartners.test`)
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
| `/dashboard` | Tablero ejecutivo, márgenes, actividades delegadas, decisión ante alertas | Tablero operativo | — |
| `/proyectos` | Proyectos, partidas, alta e importación | Igual | Mis obras (sin montos) |
| `/seguimiento` | Consulta | Validar u observar reportes | Reportar avance, incidencia y foto; corregir observados |
| `/gastos` | Registrar, aprobar (incluye sobregiros), rechazar, anular | Registrar, aprobar, rechazar, anular | Requerimientos (quedan pendientes) |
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
└── components/            pantallas
```

## Importar presupuesto

En Excel: “Guardar como → CSV”, o copia las filas y pégalas en el modal. Columnas: código, descripción, unidad,
metrado y precio unitario (o parcial). Montos sin IGV. Si un código ya existe en el proyecto, se actualiza.
