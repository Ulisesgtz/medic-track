---
description: "Tareas de la spec 104: inicio y fin visibles en el calendario del tratamiento"
---

# Tareas: Inicio y fin visibles en el calendario del tratamiento

**Entrada**: `specs/104-calendario-inicio-fin/`. Son spec.md, plan.md, research.md (R1–R9), data-model.md,
contracts/ui-calendario.md, quickstart.md y referencia/ (mock del Turno 2: `README.md` con las medidas,
`referencia-telefono.html`, `referencia-web.html`, `referencia-casos.html`, `reglas-marcas.js`, `tokens.json`).

**Pruebas**: son obligatorias (constitución, Principio VI). Se exige cobertura unitaria mayor de 90 % y E2E a 390 y 1280 px.
Cada tarea de código escribe primero su prueba (TDD, ub-mode) en el `.test.ts(x)` que nombra. Al cerrar cada fase se corren
`crapper` (CRAP < 10) y `dryer`; `mutator` una vez al final, sobre los archivos nuevos. Commits pequeños y push de la rama a
medida que se avanza. Solo frontend: no hay backend, migraciones ni endpoints.

**Desviaciones aprobadas por el dueño (2026-12-08)**: nombre accesible con el estado de las tomas al final (R3); título del
día «Lunes 19 oct» / «Hoy · lunes 19 oct» (R4); fin de un finalizado = día en que se finalizó, también en «Terminado el …»
(R2); área táctil de 41.1 px a 360 px (sin cambio).

**Organización**: por historia de usuario (US1–US4 de spec.md).

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- Las rutas son relativas a la raíz del repositorio.

---

## Fase 1: Configuración

- [X] T001 Agregar a `@theme` de `frontend/src/index.css` el alias `--color-calendar-note: #475569;` (R5: texto «finalizado el …»
  de la leyenda del teléfono, 7.58:1 sobre blanco), con un comentario que cite la spec 104. Sin otros tokens: los colores del mock
  ya existen (`hint`, `hint-edge`, `hint-border` = `#a5f3fc`, `body` = `#1f3d44`, `calendar-muted`, `calendar-name`, `med-1..6`).

---

## Fase 2: Fundamental — reglas puras (bloquea todas las historias)

Todo en `frontend/src/features/consultations/treatmentDays.ts` con sus pruebas en `treatmentDays.test.ts`.

- [X] T002 Fin de un medicamento finalizado (R2, data-model «Rango»). En `medicationRange` y en el `range` de `numbered`: sin
  `endedAt` sin cambio; con `endedAt`, `end` = `dayKey(endedAt)` acotado a `[start, último día con cualquier toma (también
  canceladas)]`; `null` si no hay tomas no canceladas. Extraer una función compartida para no duplicar el cálculo entre las dos.
  Pruebas: finalizado tras la toma del día (sin cambio), finalizado antes de la primera toma del día (fin = ese día, hoy daba el
  anterior), «finalizado» después de la última toma prevista (no se alarga), finalizado antes de su primera toma (null), recorrido
  (spec 020, sin cambio).
- [X] T003 Día dentro del tratamiento con el fin sin tomas (data-model «Día dentro del tratamiento»). Ajustar `marksOn` para que
  el día `end` de un medicamento cuente aunque no tenga tomas ese día (rol `end` o `both`, `taken: false`, y una bandera
  `noDoses: true` para no dibujar su punto), y `slotsOn` en consecuencia. Pruebas: el día del fin sin tomas tiene marca sin punto;
  los demás días sin cambio.
- [X] T004 [P] `labelsOn(day, meds): DayLabel[]` con `DayLabel = { kind: 'start' | 'end' | 'one'; numbers: number[] }` (R1,
  data-model «Etiqueta del día»): `start` = `day == start && day != end`, `end` = `day == end && day != start`, `one` =
  `day == start == end`; en ese orden, sin tipos vacíos, números en orden 1..N. Pruebas: los casos 1 a 7 de
  `referencia/referencia-casos.html` y tres tipos el mismo día.
- [X] T005 [P] `rowLabelCount(days: string[], meds): number` (máximo de `labelsOn(...).length` de la fila) y
  `pillHeight(k: number, desktop: boolean): number` — k = 0 → 56 (teléfono) / 60 (web); k ≥ 1 → `55 + 18·k` / `55 + 21·k`
  (56/73/91/109 y 60/76/97/118). Pruebas con los ocho valores.
- [X] T006 [P] `labelText(kind, numbers, desktop): string` — teléfono «Inicio» / «Fin» / «Un día»; web el mismo más
  `' ' + numbers.join('·')` («Inicio 1·2·3»). Pruebas.
- [X] T007 [P] `labelBackground(numbers): string` — un número → la clase/valor de su color `--color-med-((n-1) % 6 + 1)`; varios →
  `linear-gradient(90deg, …)` con tiras iguales en orden, como `fondoEtiqueta` de `referencia/reglas-marcas.js`, usando
  `var(--color-med-N)`. Pruebas: 1, 2, 3 y 7 medicamentos (el 7.º repite el color 1).
- [X] T008 `dayName(day, meds, { today, selected }): string` (R3, data-model «Nombre accesible del día»):
  `<longDay>[, hoy][, elegido][, inicio de A, B y C][, fin de D (finalizado)][, inicio y fin de E][ · 1 A (dada), 2 B (sin dar)…]`.
  «hoy» solo si el día está en el tratamiento; «(finalizado)» si el medicamento tiene `endedAt`; nombres unidos con comas e «y»
  (sin números, como `ariaDia`); la parte tras « · » es la de hoy (`markLabel` sin prefijo de rol), solo los que tienen tomas ese
  día. Reemplaza el armado del nombre en `TreatmentCalendar.tsx:148-150`; `markLabel` queda o se quita según lo use otro archivo.
  Pruebas: el ejemplo del mock «19 de octubre, elegido, inicio de Amoxicilina, Paracetamol y Ambroxol · …», hoy, finalizado,
  un día.
- [X] T009 [P] `weekdayShortDay(day: string, today: boolean): string` (R4) — «Lunes 19 oct»; si es hoy, «Hoy · lunes 19 oct»
  (reusa `shortDay`). Y `selectedDayRows(day, meds): { kind; text }[]` — en orden start, end, one, `text`
  «1 Amoxicilina, 2 Paracetamol y 3 Ambroxol» (número + nombre, comas e «y», «(finalizado)» tras el nombre del finalizado).
  Pruebas.
- [X] T010 Correr `crapper` y `dryer` sobre `treatmentDays.ts`; commit «feat(calendario): reglas de inicio y fin (spec 104)» y push.

**Punto de control**: las reglas están probadas; las historias pueden empezar.

---

## Fase 3: Historia 1 - Ver qué día empieza y qué día termina cada medicamento (P1) 🎯 MVP

**Objetivo**: las etiquetas en el calendario, con alto por fila, aro en el elegido y las medidas del mock.

**Prueba independiente**: la consulta del `quickstart.md` a 390 y 1280 px, comparada con `referencia/`.

- [X] T011 [P] [US1] Crear `frontend/src/features/consultations/CalendarDayLabels.tsx` (+ `CalendarDayLabels.test.tsx`): la pila
  de etiquetas de una píldora con `aria-hidden="true"`, posición absoluta a 3 px de izquierda, derecha y abajo, separación 3;
  cada etiqueta: teléfono alto 15, radio 8, texto 11/15 800; web alto 18, radio 9, texto 12/18 800; blanco, centrado,
  `white-space: nowrap`, `overflow: hidden`; fondo de `labelBackground`; si `selected`, `box-shadow: 0 0 0 1.5px` `hint-border`
  (`#a5f3fc`). Texto de `labelText`. Pruebas: orden, texto por diseño, aro solo en elegido, tiras con varios números.
- [X] T012 [US1] En `frontend/src/features/consultations/TreatmentCalendar.tsx` (+ `TreatmentCalendar.test.tsx`): la píldora pasa
  a `position: relative` y monta `CalendarDayLabels`; el alto de cada día sale de `pillHeight(rowLabelCount(fila))` **por fila**
  (vista de semana: 1 fila; mes: cada fila de `monthGrid`; los huecos fuera del mes toman el alto de su fila), en lugar de
  `h-14` / `h-[60px]` fijos. Un día es «dentro del tratamiento» si tiene marcas (T003 incluye el fin sin tomas). Pruebas: alto de
  una semana sin etiquetas (56/60), con 1, 2 y 3; mes con filas de altos distintos; día elegido con aro en la etiqueta; hoy.
- [X] T013 [US1] En `TreatmentCalendar.tsx` (+ prueba), aplicar las medidas del mock (research R6 #1–#11):
  tarjeta con sombra `0 10px 28px rgba(4,37,43,.10)` y relleno 12 (teléfono) / 20 (web); flechas radio 12 en los dos, glifo
  22/800 (teléfono) y 20/800 (web); **encabezado web con las dos flechas juntas a la izquierda** (gap 10), título 22/900 sin
  saltos con relleno izquierdo 4, separador flexible y la leyenda a la derecha (`justify-end`, gap 6 × 16, `max-width: 430px`,
  círculo 24 con número 13/900, alto mínimo 28); puntos de 9 px (rejilla de 3 columnas de 9, separación 3, 5 px bajo el número);
  número 15/18 (teléfono) y 16/18 (web); relleno superior de la píldora 7 en los dos; día fuera del tratamiento 800 con relleno 7;
  «Ver mes» / «Ver semana» 15/800 con relleno 0 × 14. Un solo mes en la web sigue sin flechas.
- [X] T014 [US1] Usar `dayName` (T008) como `aria-label` del día en `TreatmentCalendar.tsx` y actualizar las expectativas de
  `TreatmentCalendar.test.tsx` y `ConsultationDetailPage.test.tsx` que leen el nombre del día («inicio de 1 Amoxicilina (sin dar)…»
  pasa a «…, inicio de Amoxicilina · 1 Amoxicilina (sin dar)»).
- [X] T015 [US1] Correr `crapper`/`dryer` sobre los archivos de la fase; commit y push.

**Punto de control**: US1 y US2 (nombre accesible) se ven y se prueban solas.

---

## Fase 4: Historia 2 - Inicio y fin dichos con palabras (P1)

**Objetivo**: el nombre accesible y el contraste, comprobados de punta a punta.

**Prueba independiente**: leer con el lector de pantalla (o `getByRole('button', { name })`) cada día de los casos 1 a 7.

- [X] T016 [US2] En `frontend/src/features/consultations/TreatmentCalendar.test.tsx`, pruebas de accesibilidad: las etiquetas no
  son botones ni se anuncian aparte (`aria-hidden`), el día sigue siendo un solo botón con `aria-pressed`/`aria-current`, y el
  nombre del 20 dice «fin de Loratadina (finalizado)».
- [X] T017 [P] [US2] Documentar en `specs/005-identidad-visual-front-end/design-tokens.md` (sección de colores de medicamento) la
  etiqueta de inicio/fin: contraste del blanco sobre cada color (5.36 · 5.70 · 4.60 · 5.17 · 7.58 · 9.07), etiqueta sobre
  `#ecfeff` (≥ 4.42) y el aro `#a5f3fc` sobre `#04252b` (12.9:1), y el alias `--color-calendar-note`. Si existe una prueba de
  contraste de tokens en `frontend/src`, sumarle estos pares.

---

## Fase 5: Historia 3 - Cómo leer el calendario y la leyenda (P2)

**Objetivo**: la leyenda del teléfono con «finalizado el …» y la tarjeta web con las filas nuevas.

**Prueba independiente**: comparar la tarjeta web y la leyenda del teléfono con `referencia/`.

- [X] T018 [P] [US3] Crear `frontend/src/features/consultations/PhoneMedLegend.tsx` (+ `PhoneMedLegend.test.tsx`): tarjeta blanca,
  radio 22, relleno 14 × 16, sombra `0 8px 20px rgba(4,37,43,.07)`; `ul` con `aria-label="Medicamentos del calendario"`, rejilla de
  2 columnas, separación 6 × 12; cada `li`: círculo 24 px (color del medicamento, número 13/900 blanco) + nombre 14/800
  `calendar-name`, gap 8, alto mínimo 28; si el medicamento tiene `endedAt` y rango, debajo «finalizado el <shortDay(end)>»
  (12/700 `calendar-note`, margen `-2px 0 0 32px`). Pruebas: dos columnas, «finalizado el 20 oct», nombres largos truncados.
- [X] T019 [P] [US3] En `frontend/src/features/consultations/CalendarLegendCard.tsx` (+ `CalendarLegendCard.test.tsx`), construir
  el mock (R6 #12–#14): tarjeta radio 22, relleno 18, sombra `0 8px 20px rgba(4,37,43,.07)`, gap 8; título `h2` «Cómo leer el
  calendario» 18/900 tinta (sin mayúsculas); filas de alto mínimo 34, gap 12, columna de muestra de 84 px centrada; punto 12 px
  con aro 2.5 `action` (relleno / vacío); píldora 44 × 26 radio 9; textos 14/1.4 600 `body`. Luego una línea de 1 px `hint-edge`
  (margen 2 0) y tres filas con muestra 84 × 18, radio 9, 12/800 blanco: «Inicio» (`med-1`) «Inicio: el primer día del
  medicamento», «Fin» (`med-2`) «Fin: el último día del medicamento», «Un día» (`med-6`) «Un día: empieza y termina el mismo
  día»; y el párrafo (14/1.5 600 `body`, margen superior 4): «El color de la etiqueta es el del medicamento. Si hay varios el
  mismo día, la etiqueta lleva sus números, como en la leyenda. Si finalizas un tratamiento antes, el fin queda en el día en que
  lo finalizaste.»
- [X] T020 [US3] En `frontend/src/features/consultations/ConsultationDetailPage.tsx` (+ prueba), montar `PhoneMedLegend` **solo en
  el teléfono**, justo debajo del calendario (si hay calendario). Commit y push.

---

## Fase 6: Historia 4 - El día elegido dice qué empieza y qué termina (P3)

**Objetivo**: la tarjeta del día elegido, siempre, en lugar del título «Tomas de…».

**Prueba independiente**: elegir el 19 (con inicios) y el 23 (sin inicio ni fin) y comparar con `referencia/`.

- [X] T021 [P] [US4] Crear `frontend/src/features/consultations/SelectedDayCard.tsx` (+ `SelectedDayCard.test.tsx`): `section`
  con `aria-labelledby` a su título; tarjeta blanca, radio 22, relleno 14 × 16, gap 6, sombra `0 8px 20px rgba(4,37,43,.07)`;
  en la web `max-width: 420px`; título `h3` 16/900 tinta con `weekdayShortDay`; por cada fila de `selectedDayRows`: flex gap 10,
  15/1.4 `body`, término de 52 px 800 tinta («Inicio» / «Fin» / «Un día») y texto 600. Sin filas, solo el título. Pruebas: hoy,
  otro día, con 1–3 filas, sin filas.
- [X] T022 [US4] En `frontend/src/features/consultations/ConsultationDetailPage.tsx` (+ `ConsultationDetailPage.test.tsx`),
  reemplazar el `<h3>` de `dayTitle` (línea ~293) por `SelectedDayCard` (misma condición `!recordOnly && selectedDay`). Orden: en
  el teléfono calendario → `PhoneMedLegend` → `SelectedDayCard` → tarjetas de medicamentos; en la web calendario →
  `SelectedDayCard` → tarjetas. Actualizar las pruebas que esperan «Tomas de hoy» / «Tomas del 17 de enero». Quitar `dayTitle` de
  `consultationDetailText.ts` (+ su prueba) si ya nadie lo usa.
- [X] T023 [US4] Comprobar que «Terminado el …» / «En curso · termina el …» (`ConsultationDetailPage.tsx:226`) dan el día de R2
  para un finalizado, con una prueba en `ConsultationDetailPage.test.tsx`. Commit y push.

---

## Fase 7: Pulido y aspectos transversales

- [X] T024 Actualizar las E2E en `frontend/e2e/calendario-tratamiento.spec.ts` (nombres del día con el formato de R3, encabezados
  «Tomas del …» → título de la tarjeta del día, nuevas aserciones: etiquetas «Inicio»/«Fin»/«Un día» visibles en el teléfono y
  «Inicio 1·2» en la web, «Fin» del finalizado), `frontend/e2e/detalle-consulta-web.spec.ts` (las seis filas de «Cómo leer el
  calendario») y `frontend/e2e/detalle-consulta-movil.spec.ts` (leyenda del teléfono). Revisar `detalle-consulta-hijo.spec.ts`,
  `consulta-solo-registro.spec.ts` y `en-caso-de.spec.ts` por si leen el título del día. Correr con
  `scripts/e2e-local.sh e2e/calendario-tratamiento.spec.ts e2e/detalle-consulta-web.spec.ts e2e/detalle-consulta-movil.spec.ts`
  (y `E2E_PROJECT=webkit`) antes de empujar.
- [ ] T025 Comparar con el mock (regla del proyecto): app a 390 px y 1280 px lado a lado con `referencia/referencia-telefono.html`
  y `referencia-web.html` (misma consulta del `quickstart.md`), sección por sección: encabezado, letras, píldoras y altos por fila,
  etiquetas, día elegido, hoy, leyenda, tarjeta del día, «Cómo leer el calendario». También a 360 px (SC-004: nada se corta ni
  hay desplazamiento horizontal). Anotar cada diferencia que quede con su motivo en `specs/104-calendario-inicio-fin/research.md`
  (nueva sección «Desviaciones restantes»).
- [X] T026 [P] Correr la suite completa: `cd frontend && npx vitest run --coverage` (> 90 %) y `npx tsc -b` / lint del proyecto.
- [X] T027 Correr `mutator` una vez sobre los archivos nuevos/cambiados de la spec (`treatmentDays.ts`, `CalendarDayLabels.tsx`,
  `PhoneMedLegend.tsx`, `SelectedDayCard.tsx`, `CalendarLegendCard.tsx`) y matar los mutantes que sobrevivan con pruebas.
- [ ] T028 [P] Documentación: entrada de la spec 104 en `FEATURES.md`; `frontend/CLAUDE.md` (mapa: los tres componentes nuevos y
  las reglas de `treatmentDays.ts`); en `BACKLOG.md`, marcar «Calendario: inicio y fin visibles» como hecho en la spec 104 (y,
  si algo se decide dejar fuera, anotarlo ahí).
- [ ] T029 Abrir el PR de `feature/104-calendario-inicio-fin` a `develop` con el resumen y las desviaciones aprobadas.

---

## Dependencias

- La fase 1 (T001) va antes que T018.
- La fase 2 bloquea las historias. T004, T005, T006, T007 y T009 son paralelas entre sí; T002 va antes de T003 y de T008
  (usan el rango nuevo); T008 depende de T003.
- US1 (fase 3) va primero: T011 antes de T012; T013 y T014 tocan el mismo archivo que T012 y van después, en orden.
- US2 (fase 4) depende de T014. T017 es paralela.
- US3 (fase 5) y US4 (fase 6) dependen solo de la fase 2 y pueden ir en paralelo, salvo T020 y T022, que tocan
  `ConsultationDetailPage.tsx`: T020 antes de T022.
- La fase 7 va al final; T024 y T025 después de las fases 3 a 6.

## Paralelismo de ejemplo

- **Fase 2**: T004, T005, T006, T007 y T009 (funciones independientes del mismo módulo: un agente, en secuencia rápida, o
  varios commits pequeños).
- **Historias**: T011 (US1), T018 y T019 (US3) y T021 (US4) son componentes en archivos distintos.

## Estrategia

1. **MVP** = fases 1 a 3: las etiquetas en el calendario, que es lo pedido.
2. Luego US2 (accesibilidad comprobada) y US3 (leyenda del teléfono y «Cómo leer…»).
3. Después la tarjeta del día (US4).
4. Al final E2E, comparación con el mock, `mutator`, documentación y PR.
