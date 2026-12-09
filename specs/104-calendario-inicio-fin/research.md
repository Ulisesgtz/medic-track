# Research — Spec 104: inicio y fin visibles en el calendario del tratamiento

Fecha: 2026-12-08. Fuentes: `referencia/` (mock del Turno 2, medido sobre su HTML), `TreatmentCalendar.tsx`,
`treatmentDays.ts`, `CalendarLegendCard.tsx`, `ConsultationDetailPage.tsx`, `consultationDetailText.ts`, `index.css`,
`design-tokens.md` y las E2E del calendario (mapa de `Explore`).

## R1. Dónde vive la regla de las etiquetas

- **Decisión**: funciones puras nuevas en `treatmentDays.ts`, junto a `marksOn`/`slotsOn`, que ya calculan el `role`
  (`start` / `end` / `both` / `mid`) de cada medicamento por día desde la spec 020:
  - `labelsOn(day, meds)` → `[{ kind: 'start' | 'end' | 'one', numbers: number[] }]` en el orden Inicio, Fin, Un día, con los
    números en el orden de los medicamentos (equivale a `etiquetasDelDia` de `reglas-marcas.js`; `both` → «Un día»).
  - `rowLabelCount(days, meds)` → máximo de etiquetas de una semana (`etiquetasPorFila`).
  - `pillHeight(k, desktop)` → 56/73/91/109 o 60/76/97/118 (`alturaFila`).
  - `labelText(kind, numbers, desktop)` → «Inicio» / «Inicio 1·2·3» (`textoEtiqueta`).
- **Justificación**: el `role` ya existe y está probado; la etiqueta solo agrupa por tipo. Funciones puras = pruebas
  unitarias simples y CRAP bajo.
- **Alternativas**: copiar `reglas-marcas.js` tal cual (trabaja con días del mes como números y su propio modelo `s`/`e`):
  descartado, duplicaría el cálculo del rango.

## R2. El fin de un tratamiento finalizado antes de tiempo

- **Hallazgo**: hoy el fin es el **último día con una toma no cancelada** (`medicationRange`, `numbered`). Al finalizar
  (spec 016) el servidor cancela las tomas que no habían llegado. Si el padre finaliza el 20 **antes** de la primera toma del
  20, el fin calculado es el 19, pero el mock (caso 7: «Fin (finalizado)» el 20, el 21 ya fuera) y FR-002 lo ponen en el
  día en que se finalizó, y la leyenda dice «finalizado el 20 oct».
- **Decisión**: para un medicamento con `endedAt`, el fin es el **día de `endedAt`**, acotado entre su primer día con toma
  no cancelada y su último día con cualquier toma (también canceladas). Así:
  - finalizado a media mañana tras dar la toma del 20 → fin 20 (igual que hoy);
  - finalizado el 20 antes de su primera toma → fin 20 (hoy daría 19); el 20 es día del tratamiento (píldora y etiqueta)
    aunque no lleve punto;
  - «finalizado» después de su última toma prevista → fin = última toma prevista (no se alarga);
  - finalizado antes de su primera toma → sin rango (como hoy).
  - **Ajuste al implementar (T002)**: el límite inferior es el **último día con toma no cancelada**, no el inicio. Si el
    padre marcó una toma después del día en que se finalizó (prueba existente «a dose the parent marked after the end still
    counts»), el fin no la deja fuera del rango. En el caso normal (las tomas posteriores se cancelan) da lo mismo.
- **Consecuencia**: el resumen «Terminado el …» (`span.end`) también pasa al día en que se finalizó, que es lo que dice la
  palabra; se ajustan sus pruebas. Recorrer (spec 020) no cambia: las tomas agregadas cuentan como cualquier otra.
- **Alternativas**: dejar el cálculo de hoy (el «Fin» podría quedar un día antes de «finalizado el …»: incoherente con el
  mock y con FR-002).

## R3. El nombre accesible del día

- **Hoy**: «19 de octubre · inicio de 1 Amoxicilina (sin dar), 2 Paracetamol (dada)» (incluye el estado de cada punto).
- **Mock** (`ariaDia`): «19 de octubre, elegido, inicio de Amoxicilina, Paracetamol y Ambroxol» (sin números ni estado).
- **Decisión**: el orden y la agrupación del mock (fecha, «hoy», «elegido», «inicio de …», «fin de … (finalizado)»,
  «inicio y fin de …», unidos con comas e «y»), **y después** el estado de los puntos como hoy, sin prefijo:
  «… · 1 Amoxicilina (sin dar), 2 Paracetamol (dada)». Se conservan `aria-pressed` y `aria-current`.
- **Justificación**: quitar «(dada)/(sin dar)» dejaría el relleno de los puntos solo en lo visual (regresión de
  accesibilidad). **Desviación 1** (aprobada el 2026-12-08).
- **Alternativas**: solo el texto del mock (pierde el estado de las tomas).

## R4. La tarjeta del día elegido (Historia 4, decidida: siempre)

- **Decisión**: un componente nuevo `SelectedDayCard` reemplaza al `<h3>` de `ConsultationDetailPage.tsx:293`. Tarjeta
  blanca, radio 22, relleno 14 × 16, separación 6, sombra `0 8px 20px rgba(4,37,43,.07)`; título 16/900 tinta; filas
  (gap 10, 15/1.4) con la columna de 52 px («Inicio» / «Fin» / «Un día», 800 tinta) y los medicamentos 600 `body`
  («1 Amoxicilina, 2 Paracetamol y 3 Ambroxol»). En la web, `max-width: 420px`.
- **Título**: el mock dice «Lunes 19 oct» y hoy dice «Tomas del 20 de octubre» / «Tomas de hoy». Se sigue el mock
  («Lunes 19 oct»: día de la semana con mayúscula + `shortDay`) y, si es hoy, «Hoy · lunes 19 oct» (el mock no lo dibuja;
  supuesto de la spec). **Desviación 2** (aprobada el 2026-12-08): se pierde la palabra «Tomas» del título; las tarjetas de los
  medicamentos siguen diciendo sus tomas.
- Helper nuevo `weekdayShortDay(day)` en `treatmentDays.ts` («Lunes 19 oct»); no hay uno en `shared/date.ts`.

## R5. La leyenda del teléfono

- **Decisión**: tarjeta propia **bajo** la tarjeta del calendario (mock: blanca, radio 22, relleno 14 × 16, sombra
  `0 8px 20px …07`), rejilla de 2 columnas, separación 6 × 12; cada fila: círculo 24 px (número 13/900 blanco) + nombre
  14/800 `calendar-name`, alto mínimo 28; bajo el medicamento finalizado, «finalizado el 20 oct» (12/700 `#475569`,
  sangría 32 px). Orden en el teléfono: calendario → leyenda → tarjeta del día → tarjetas de medicamentos.
- `#475569` es `--color-med-5`; se agrega un alias semántico `--color-calendar-note` con el mismo valor para no atar el
  texto a un color de medicamento (7.58:1 sobre blanco).
- La web conserva la leyenda en el encabezado del calendario (sin «finalizado el …»: el mock no lo pone ahí).

## R6. Diferencias del mock con el calendario de hoy (el mock manda, FR-011)

El README del handoff dice «no cambia» puntos, flechas y leyenda, pero el HTML medido sí difiere. Se construye el mock:

| # | Elemento | Hoy | Mock |
|---|---|---|---|
| 1 | Sombra de la tarjeta del calendario | `0 8px 20px …07` | `0 10px 28px rgba(4,37,43,.10)` |
| 2 | Relleno de la tarjeta (teléfono / web) | 14·12·12 / 20·22 | 12 / 20 |
| 3 | Flechas: radio y glifo (teléfono / web) | 12, 20 px / 10, 18 px | 12, 22/800 / 12, 20/800 |
| 4 | Encabezado web | ‹ título › … leyenda | ‹ › título … leyenda (las dos flechas a la izquierda, gap 10) |
| 5 | Título del mes web | 19/900 | 22/900, sin saltos |
| 6 | Leyenda web | gap 6 × 14, círculo 24 con 12/900 | gap 6 × 16, máx. 430 px, alineada a la derecha, círculo 24 con 13/900, alto mín. 28 |
| 7 | Puntos (teléfono / web) | 7 / 8 px | 9 px, separación 3, 5 px bajo el número |
| 8 | Relleno superior de la píldora (web) | 8 | 7 |
| 9 | Número del día | 15 / 16, sin alto de línea | 15/18 / 16/18 |
| 10 | Día fuera del tratamiento | 700, relleno 8–9 | 800, relleno 7 |
| 11 | «Ver mes» / «Ver semana» | 14/800 | 15/800, relleno 0 × 14 |
| 12 | «Cómo leer el calendario»: tarjeta | radio 24, relleno 22, sombra `0 8px 24px …06`, gap 12 | radio 22, relleno 18, sombra `0 8px 20px …07`, gap 8 |
| 13 | «Cómo leer…»: título | 12 px mayúsculas espaciadas | 18/900, como se escribe |
| 14 | «Cómo leer…»: filas | texto 14/600 `#334155`, muestras 10 px y 18 × 14 | filas de 34 px mín., columna de muestra de 84 px, punto 12 px con aro 2.5, píldora 44 × 26 radio 9, texto 14/1.4 600 `#1f3d44` (`body`) |

Las alturas de la tabla de la fila de letras (16 px, 12/800 `#64748b`) y de la cuadrícula (4 / 6) ya coinciden.

## R7. Contraste (verificado en el handoff, se repite en pruebas)

Blanco sobre cada color: 5.36 · 5.70 · 4.60 · 5.17 · 7.58 · 9.07 (≥ 4.5). Etiqueta sobre `#ecfeff`: ≥ 4.42 (≥ 3).
Sobre `#04252b` el color solo no llega a 3:1 en tres casos; el aro `#a5f3fc` (`hint-border`) da 12.9:1. Se agrega al
test de contraste de tokens si existe (`design-tokens.md` documenta los valores).

## R8. Alto de las filas y área táctil

- La altura se calcula **por semana** (7 días de `weekDays` o una fila de `monthGrid`): en la vista de semana del teléfono
  hay una sola fila; en el mes, cada fila tiene la suya (mock web: `16 60 60 76 97 76`).
- Los días vacíos del mes (fuera del mes) toman el alto de su fila.
- A 360 px la celda mide 41.1 × 56 (ya es así hoy): se señala, no se cambia (supuesto de la spec).

## R9. Pruebas

- Unit: `treatmentDays.test.ts` (etiquetas, fila, altura, texto, fin finalizado, título del día), `TreatmentCalendar.test.tsx`
  (etiquetas, aro en elegido, alto por fila, nombre accesible, encabezado web), `CalendarLegendCard.test.tsx` (filas
  nuevas), `SelectedDayCard.test.tsx`, `PhoneMedLegend` (o como se llame), `ConsultationDetailPage.test.tsx` (los títulos
  «Tomas de hoy» / «Tomas del …» pasan a la tarjeta).
- E2E: `calendario-tratamiento.spec.ts` (nombres del día y encabezados «Tomas del …» cambian; casos del mock en 390 y
  1280), `detalle-consulta-web.spec.ts` («Cómo leer el calendario» con las filas nuevas), `detalle-consulta-movil.spec.ts`
  (leyenda del teléfono). Se corren con `scripts/e2e-local.sh` antes de empujar.

## Desviaciones restantes (T025, comparación lado a lado, 2026-12-08)

Se comparó la app con `referencia-telefono.html` (390 px), `referencia-web.html` (1280 px) y a 360 px, sección por sección:
encabezado, letras, píldoras y altos por fila, etiquetas, día elegido, hoy, leyenda, tarjeta del día y «Cómo leer el
calendario». La consulta sembrada fue la del `quickstart.md`, con sus días movidos a la semana en curso (diciembre en vez de
octubre). Medidas tomadas con Playwright:

- **Teléfono**:
  - tarjeta de 366 px a 390 y de 336 px a 360, a 12 px del borde;
  - celda de 45.4 / 41.1 px;
  - filas de 91 (semana) y 73/91/56/56/56 (mes);
  - sin etiquetas cortadas y sin desplazamiento horizontal.
- **Web**: filas de 76/97/60/60/60; flechas juntas a la izquierda, con 10 px de separación visible.

Lo que se corrigió al comparar:

- el margen de 12 px del teléfono;
- el texto «Píldora pálida: día dentro del tratamiento»;
- la separación de 8 px entre las filas de «Cómo leer…»;
- el mes con mayúscula («Octubre 2026»).

Lo que queda distinto, con su motivo:

1. **Margen del teléfono — resuelto.** El mock dibuja la pantalla con 12 px de margen y la página del detalle usaba 20 px
   (`px-5`, del diseño anterior). Con 20 px, a 360 px «Un día» se cortaba (SC-004). **Decisión del dueño (2026-12-08)**: toda
   la página del detalle de la consulta en el teléfono pasa a 12 px: el encabezado (`PageHeader gutter="narrow"`), las
   tarjetas de medicamentos y el resto. Las demás páginas no cambian. A 360 px el chip «sin registrar» ya no se encima a la
   hora de la toma.
2. **Ancho del calendario en la web.** A 1280 px la tarjeta mide unos 575 px y la celda 71.4 px (mock: 672 y 85.1). La
   rejilla de la página web viene del diseño web del detalle y no es de esta spec: barra lateral, columna central y columna
   derecha con «Próxima cita», «Doctor» y «Datos de la consulta» sobre «Cómo leer el calendario». Las etiquetas con números
   caben sin cortarse («Fin 1·3·6», «Inicio 1·2·3»).
3. **«Terminado el 08 dic»** (tarjeta del medicamento) lleva el día con cero y «finalizado el 8 dic» (leyenda) no. El
   formato de la tarjeta es anterior a esta spec y el mock no dibuja la tarjeta. El día es el mismo (R2).
4. Desviaciones ya aprobadas por el dueño (plan.md): el nombre accesible con el estado de las tomas, el título
   «Hoy · lunes 19 oct» y el área táctil de 41.1 px a 360 px.

El encimado de «sin registrar» con la hora a 360 px, que se había señalado fuera de esta spec, desapareció con el margen de 12 px.

**Accesibilidad (CI del PR #131)**: axe (`label-content-name-mismatch`) pide que el texto visible de un botón esté dentro de su
nombre accesible, y cuenta el texto de las etiquetas aunque tengan `aria-hidden`. Por eso las etiquetas son hermanas del
botón del día, dentro de una celda `relative`, con `pointer-events-none`, y no hijas del botón.
