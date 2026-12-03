# Backend Supabase — Alpha Partners (GP-TI-501)

## Cómo montarlo (10 min)
1. **Authentication → Users → Add user**: crea los 4 usuarios (con contraseña, "Auto confirm"):
   `gerencia@alphapartners.test`, `finanzas@alphapartners.test`, `residente1@alphapartners.test`, `residente2@alphapartners.test`
2. **SQL Editor**: ejecuta `01_schema.sql` completo.
3. **SQL Editor**: ejecuta `02_seed.sql` (toma los id de los usuarios por email; si falta alguno, se detiene con un aviso).
3b. **SQL Editor**: ejecuta `03_storage.sql` (bucket privado `fotos-obra` para las fotos de avance).
4. El advisor de Supabase marcará las vistas `v_*` como "security definer view": es **intencional**. Filtran por rol en su `WHERE` para que Campo vea avance sin montos.

## Qué consulta cada pantalla (supabase-js)
| Pantalla | Rol | Fuente |
|---|---|---|
| Tablero ejecutivo | gerencia | `from('v_project_finance')`, `from('v_project_margins')`, `from('v_delegation')`, `from('audit_logs')` |
| Control presupuestal | finanzas, gerencia | `from('v_project_finance')`, `from('v_item_finance')`, tablas `projects`, `budget_items`, `cost_expenses` |
| Bandeja de validación | finanzas | `from('field_updates').eq('status','pendiente')` + `rpc('validate_field_update')` |
| App de campo | campo | `from('v_campo_projects')`, `from('v_campo_items')`, `insert` en `field_updates` y `cost_expenses` (requerimientos) |

## Acciones (RPC)
| RPC | Quién | Parámetros |
|---|---|---|
| `import_budget` | finanzas, gerencia | `p_project, p_file_name, p_items` (JSON leído del Excel con SheetJS: code, description, unit, quantity, unit_cost) |
| `validate_field_update` | finanzas | `p_id, p_status` ('validado' \| 'observado'), `p_comment` (obligatorio si observa) |
| `resubmit_field_update` | campo (autor) | `p_id, p_progress, p_notes, p_photo_urls` |
| `review_expense` | finanzas, gerencia | `p_id, p_status` ('aprobado' \| 'rechazado'), `p_reason` (obligatorio si rechaza) |
| `annul_expense` | finanzas, gerencia | `p_id, p_reason` (los gastos nunca se borran) |
| `acknowledge_alert` | gerencia | `p_project, p_decision` (guarda la decisión + foto de KPIs en auditoría) |

## Reglas de negocio implementadas
- **Avance**: `budget_items.progress_pct` solo cambia cuando Finanzas **valida** un reporte de campo.
- **Desviación** = (gasto aprobado − valor ganado) / valor ganado. **Alerta** si es ≥ `projects.alert_threshold_pct` (5 % por defecto).
- **Salud** del proyecto: `pendiente_validacion` si hay reportes pendientes por más de 48 h (no alerta con datos atrasados); si no, `alerta` u `ok`.
- **Alertas por partida**: `sobregiro` (gasto > presupuesto), `desviacion` (≥ umbral), `preventiva` (consumo ≥ 85 % sin terminar).
- **Sobregiro**: Finanzas no puede aprobar un gasto que deje la partida sobre su presupuesto; solo Gerencia.
- **Separación de funciones**: nadie aprueba un gasto que registró. Lo que registra Campo entra siempre como `pendiente`.
- **Confidencialidad**: Campo no lee `projects`, `budget_items` ni montos ajenos; los márgenes (`v_project_margins`) y la auditoría son solo de Gerencia. Finanzas ve `contract_amount` (lo necesita para facturar); si Gerencia lo quiere ocultar, se mueve a una tabla aparte.
- **Auditoría**: los triggers registran todo insert/update en las 4 tablas operativas, con actor.
- Montos **sin IGV**, en PEN.

## Datos del seed (corte 27/11/2026)
| Proyecto | Avance físico | Ejecución financiera | Desviación | Salud | Margen contratado → proyectado |
|---|---|---|---|---|---|
| AP-2026-014 Multifamiliar San Borja | 43,4 % | 43,6 % | +0,5 % | ok | 17,8 % → 17,4 % |
| AP-2026-021 Remodelación Miraflores | 44,8 % | 49,9 % | +11,4 % | alerta | 17,9 % → 8,5 % |
| AP-2026-009 Agua Limpia Pucusana | 34,2 % | 41,1 % | +20,2 % | pendiente_validacion | (al validar: desviación +2,5 %) |

`overdue_incidents` y `pending_updates` se calculan contra la hora actual (`now()`), así que crecen con los días.
