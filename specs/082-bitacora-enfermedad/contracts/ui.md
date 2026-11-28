# Contrato de pantallas: Bitácora (spec 082)

Sin mock: sistema visual de `specs/005-identidad-visual-front-end/design-tokens.md`, encabezado `shared/ui/PageHeader`, selección en azul (spec 078), dos diseños con `useIsDesktop` (teléfono < 900 px, web ≥ 900 px), sin clases `lg:` que mezclen ambos. Si el dueño pide un diseño a Claude Design, ese manda.

## Rutas (frontend)

| Ruta | Pantalla |
|---|---|
| `/children/:childId/bitacora` | Bitácora del hijo |
| `/children/:childId/bitacora/nueva` | Anotar |
| `/children/:childId/bitacora/:entryId/editar` | Corregir |
| `/yo/bitacora`, `/yo/bitacora/nueva`, `/yo/bitacora/:entryId/editar` | Lo mismo, del titular |
| `/personas/:accountId/bitacora` | Bitácora compartida del titular, solo lectura |

Feature `frontend/src/features/illnessLog/`; las rutas del sujeto salen de `shared/subject.ts`.

## Entradas

- **Detalle del hijo** (`ChildDetailPage`): sección «Bitácora» en el índice (`SectionIndex`, después de «Actividades»), con las 3 anotaciones más recientes en filas compactas, «Ver toda la bitácora» y «Anotar» (botón secundario; «Nueva consulta» sigue siendo el único sólido).
- **`/yo`** (`ProfilePage`): la misma sección.
- **Detalle de la consulta**: si tiene anotaciones ligadas, bloque «Anotado en la bitácora» con sus filas y «Ver toda la bitácora».

## Pantalla «Bitácora»

1. Encabezado: «← <Nombre>», título «Bitácora», acción «Anotar».
2. **Gráfica** (plan completo): pestañas de periodo «3 días · 7 días · 30 días · Todo», ‹ › y el rango («1 – 3 dic»), puntos unidos por una línea en `--color-action`, eje vertical ajustado a lo anotado, lectura fija «3 dic · 03:10 · 38.5 °C · axilar» con ‹ › entre puntos; vacío: «No hay temperaturas anotadas en estos días.». **Plan gratuito**: tarjeta «Ver la gráfica» que abre el aviso único del plan (motivo nuevo `illness_chart`).
3. **Lista** «Anotaciones»: agrupada por día («Hoy», «Ayer», «Martes 1 dic»), cada fila con la hora, la temperatura y el lugar, las pastillas de síntomas (`SymptomChips`), la nota, «por Ana», «Corregida el … por Luis» y la consulta ligada como enlace; «Cargar más» al final. Vacío: «Todavía no hay anotaciones.» y «Anotar». Tocar una fila con `canEdit` abre «Corregir»; sin `canEdit` no hay acción.
4. Frase fija al pie: «Lo anotado es lo que la familia escribió y no sustituye la opinión de su médico.»

## Formulario «Anotar» / «Corregir»

- **Fecha y hora**: hoy y ahora por omisión; fecha nativa y hora con `shared/ui/TimeField`.
- **Temperatura**: campo numérico con sufijo «°C», teclado decimal, acepta coma o punto; «Dónde se tomó» como chips opcionales (Axilar · Oral · Rectal · Oído · Frente), solo activos con temperatura.
- **Síntomas**: `SymptomPicker` de la spec 012.
- **Nota**: texto de hasta 500 caracteres, con contador.
- **Consulta**: selector opcional «Ligar a una consulta» con las consultas de la persona (la del tratamiento activo primero), «Ninguna» por omisión.
- Botón «Guardar» (en el teléfono, en `StickyActionBar`); salir con datos pregunta con `useDiscardGuard`.
- «Corregir» agrega «Eliminar anotación» con `ConfirmDialog`: «Se eliminará esta anotación. No se puede deshacer.» · «Cancelar» (foco inicial) · «Eliminar».

## Textos de error

| Caso | Texto |
|---|---|
| nada anotado | «Anota la temperatura, un síntoma o una nota.» |
| hora futura | «La hora no puede ser posterior a ahora.» |
| antes del nacimiento | «La fecha no puede ser anterior al nacimiento de Mateo.» |
| temperatura fuera de rango | «Escribe la temperatura en °C con un decimal, entre 30.0 y 45.0.» |
| conflicto | «Otra persona cambió esta anotación.» · «Ver la versión nueva» (sin perder lo escrito) |
| tope | «Se llegó al máximo de 5000 anotaciones.» |
| sin conexión | «Anotar necesita conexión.» |

**Nunca**: colores de alerta (rojo, ámbar), iconos de advertencia, «fiebre» como juicio de la app, «alta», «normal», promedios, máximos destacados ni consejos. Lo vigila `illnessLogText.test.ts`.
