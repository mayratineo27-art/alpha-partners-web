# Backend Supabase — Alpha Partners (GP-TI-501)

## Cómo montarlo (10 min)
1. **Authentication → Users → Add user**: crea los 4 usuarios (con contraseña, "Auto confirm"):
   `gerencia@alphapartners.test`, `finanzas@alphapartners.test`, `residente1@alphapartners.test`, `residente2@alphapartners.test`
2. **SQL Editor**: ejecuta `01_schema.sql` completo.
3. **SQL Editor**: ejecuta `02_seed.sql` (toma los id de los usuarios por email; si falta alguno, se detiene con un aviso).
3b. **SQL Editor**: ejecuta `03_storage.sql` (bucket privado `fotos-obra` para las fotos de avance).
3c. **Si la base ya estaba montada** antes del 04/12/2026, ejecuta `04_gerencia_valida_avance.sql` (Gerencia también valida reportes de campo). En una base nueva no hace falta: ya está en `01_schema.sql`.
3d. **Si la base ya estaba montada**, ejecuta también, en este orden:
   - `05_avance_por_metrado.sql`: el residente reporta el **metrado ejecutado** (p. ej., 45 de 120 m3) y la base calcula el %; las partidas globales (`glb`) siguen en %.
   - `06_linea_tipologia.sql`: línea de servicio como **lista cerrada de las 8 líneas del brochure** y columna nueva `typology` (tipo de obra). Actualiza los 3 proyectos del escenario.
   - `07_recalculo_avance_metrado.sql`: la partida guarda su último metrado ejecutado validado y el % se recalcula solo cuando cambia el metrado (adicional o deductivo).
   Todos se pueden ejecutar más de una vez y no borran datos.
4. El advisor de Supabase marcará las vistas `v_*` como "security definer view": es **intencional**. Filtran por rol en su `WHERE` para que Campo vea avance sin montos.

## Qué consulta cada pantalla (supabase-js)
| Pantalla | Rol | Fuente |
|---|---|---|
| Tablero ejecutivo | gerencia | `from('v_project_finance')`, `from('v_project_margins')`, `from('v_delegation')`, `from('audit_logs')` |
| Control presupuestal | finanzas, gerencia | `from('v_project_finance')`, `from('v_item_finance')`, tablas `projects`, `budget_items`, `cost_expenses` |
| Bandeja de validación | finanzas, gerencia | `from('field_updates').eq('status','pendiente')` + `rpc('validate_field_update')` |
| App de campo | campo | `from('v_campo_projects')`, `from('v_campo_items')`, `insert` en `field_updates` y `cost_expenses` (requerimientos) |

## Acciones (RPC)
| RPC | Quién | Parámetros |
|---|---|---|
| `import_budget` | finanzas, gerencia | `p_project, p_file_name, p_items` (JSON leído del Excel con SheetJS: code, description, unit, quantity, unit_cost) |
| `validate_field_update` | finanzas, gerencia | `p_id, p_status` ('validado' \| 'observado'), `p_comment` (obligatorio si observa) |
| `resubmit_field_update` | campo (autor) | `p_id, p_progress, p_notes, p_photo_urls`, `p_executed_qty` (opcional: si viene, la base recalcula el %) |
| `review_expense` | finanzas, gerencia | `p_id, p_status` ('aprobado' \| 'rechazado'), `p_reason` (obligatorio si rechaza) |
| `annul_expense` | finanzas, gerencia | `p_id, p_reason` (los gastos nunca se borran) |
| `acknowledge_alert` | gerencia | `p_project, p_decision` (guarda la decisión + foto de KPIs en auditoría) |

## Reglas de negocio implementadas
- **Avance**: `budget_items.progress_pct` solo cambia cuando Finanzas o Gerencia **validan** un reporte de campo.
- **Avance por metrado**: si el reporte trae `executed_qty`, la base calcula `progress_pct_reported = 100 × executed_qty / quantity` (`progress_from_qty`) y rechaza un metrado mayor al de la partida. Las partidas globales se reportan en %.
- **Recálculo por cambio de metrado**: al validar, la partida guarda `budget_items.executed_qty`. El trigger `trg_budget_item_progress` mantiene `progress_pct = ejecutado / metrado vigente` (tope 100 %). Si un adicional lleva la partida de 120 a 150 m3 y había 60 m3 validados, el avance pasa de 50 % a 40 %.
- **Catálogos del brochure**: `projects.service_line` solo acepta las 8 líneas del brochure y `projects.typology` los tipos de obra (vivienda unifamiliar, edificio multifamiliar, retail, saneamiento, etc.). La lista está también en `web/src/utils/catalogs.ts`.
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
