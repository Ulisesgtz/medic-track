---
description: "Lista de tareas de la spec 110 — Un solo esqueleto de carga y espacio reservado"
---

# Tareas: Un solo esqueleto de carga y espacio reservado

**Entrada**: Documentos de diseño desde `specs/110-esqueletos-de-carga/`

**Prerrequisitos**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R10),
[contracts/revelado.md](contracts/revelado.md), [contracts/formas.md](contracts/formas.md) (formas de la ficha aprobadas el
2026-12-27), [referencia/inventario.md](referencia/inventario.md), [quickstart.md](quickstart.md)

**Pruebas**: obligatorias por el Principio VI (>90 %) y por ub-mode: primero la prueba que falla, después el código. Los E2E se
corren con `scripts/e2e-local.sh` antes de subir, nunca por primera vez en CI.

**Organización**: por historia. Cada historia termina en su propio PR a `develop`.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- **[US1]/[US2]/[US3]**: historia de spec.md.
- Rutas relativas a la raíz del repositorio. `UI` = `frontend/src/shared/ui`, `F` = `frontend/src/features`.
- En cada tarea que quita un «Cargando…» se cambia también la prueba que lo buscaba (lista al final del inventario).

---

## Fase 1: Configuración

- [X] T001 Crear `frontend/e2e/cargasHelpers.ts` con: `slowApi(page, { firstMs: 700, stepMs: 250, accountMs: 300, hold? })`, que retrasa cada GET a `http://localhost:8080` (la cuenta, 300 ms; `hold` retiene una ruta hasta que la prueba la suelte); `watchLoading(page)`, que con `addInitScript` registra en cada cuadro la posición vertical en el documento y la horizontal de cada `[data-reveal="content"]`, los avisos de carga visibles y los `layout-shift` con sus `sources`; y `loadingReport(page)`, que devuelve contenidos movidos, máximo de avisos a la vez y suma del desplazamiento. No tomar capturas durante la medición: la de página completa cambia el tamaño y suma saltos falsos

---

## Fase 2: Base (bloquea todas las historias)

**Propósito**: las piezas compartidas y el lugar de la barra lateral. Sin cambio visible en ninguna pantalla, salvo la barra.

- [X] T002 [P] Prueba y código de las formas en `UI/skeleton/SkeletonShapes.tsx` (`SkeletonShapes.test.tsx`): `Bar`, `SkeletonTitle` (renglón de 44 px), `SkeletonRow` y `SkeletonRows` (68 px teléfono, 64 px web; cuadro de 36 px y 2 barras), `SkeletonCard` (alto fijo) y `SkeletonButton`. `bg-skel` sobre `bg-surface`, borde `hint-edge` de 1.5 px, esquinas de 22 px. Todas `aria-hidden="true"`, sin texto y sin clases `animate-*` (la prueba lo comprueba)
- [X] T003 [P] Prueba y código de `revealState(slots, settled, released)` en `UI/skeleton/revealState.ts` (`revealState.test.ts`): función pura que devuelve `content`, `skeleton` o `nothing` por sección, con la tabla de `contracts/revelado.md`, las columnas (`main` y `side` esperan a `top`; `bottom` a las dos) y las opcionales (sin forma hasta que vence el reloj)
- [X] T004 Prueba y código de `UI/skeleton/RevealRegion.tsx` y `UI/skeleton/useReportSettled.ts` (`RevealRegion.test.tsx`), con T002 y T003. Todo el contenido se monta desde el principio; lo que espera va en un contenedor `hidden` y lo mostrado en uno con `display: contents`, para que una sección vacía no deje separación y el índice pegajoso siga funcionando. Una sección avisa con `useReportSettled` (`useLayoutEffect`) o, si la página ya lo sabe, con `settled` en su `slot`. Pruebas: con todo listo desde el inicio nunca se dibuja la forma; mostrar no vuelve a montar ni mueve el foco; lo mostrado no se oculta; `STALL_MS = 3000` se reinicia con cada respuesta y se limpia al desmontar; fuera de una región `useReportSettled` no hace nada
- [X] T005 Anuncio único en `UI/skeleton/RevealRegion.tsx`: un `role="status"` con texto oculto a la vista (`label`) fuera del contenedor con `aria-busy`, que se vacía al terminar. La prueba comprueba que hay uno solo y que no está dentro de `aria-busy`
- [X] T006 [P] `UI/PageHeader.tsx` y `PageHeader.test.tsx`: cargando, el bloque del título mide lo mismo que cargado (FR-005), con el círculo de 52 o 60 px si la pantalla lleva `avatar` (`avatarSpace`) y el lugar del botón en web (`actionSpace`); `announce={false}` quita su `role="status"` cuando la pantalla ya anuncia. Los valores por defecto no cambian las demás pantallas
- [X] T007 [P] Lugar de la barra lateral (R5): `F/home/useSidebarSession.ts` devuelve `sidebarPending` (web, ≥ 1024 px, cuenta pendiente y sin datos) y `F/home/AppShell.tsx` dibuja `F/home/SidebarPlaceholder.tsx` (280 px, `h-screen`, `bg-band`, formas `aria-hidden`). `AppShell.test.tsx`: la pantalla conserva lo escrito cuando llega la cuenta; sin cuenta o con error el lugar se quita; en teléfono y entre 900 y 1023 px no se dibuja

**Punto de control**: `npx vitest run` en verde. La app se ve igual, pero en web el contenido ya no se corre 280 px.

---

## Fase 3: Historia 1 — La ficha del niño carga sin saltos (P1) 🎯 MVP

**Objetivo**: un solo esqueleto que cede su lugar de arriba hacia abajo, en web y en teléfono.

**Prueba independiente**: `scripts/e2e-local.sh e2e/cargas.spec.ts --workers=1`, y el recorrido de quickstart.md.

### Pruebas

- [X] T008 [US1] `frontend/e2e/cargas.spec.ts`, con T001, a 390 y 1280 px. Escenarios: niño lleno (consulta, «en caso de», cita, suplemento, actividad, 3 documentos) y niño vacío: 0 contenidos movidos, 1 aviso como máximo, 0 «Cargando…» visibles, desplazamiento ≤ 0.1 y, vacío, ningún hueco. Con documentos retenidos: lo demás aparece y Documentos conserva su forma. Con la bitácora en error: las demás completas. Marcar una toma en cuanto aparece «Hoy». Tocar «Documentos» en el índice mientras carga. Axe durante la carga, en claro y oscuro. Debe fallar antes de T010

### Implementación

- [X] T009 [P] [US1] `F/childDetail/ChildDetailSkeleton.tsx` y su prueba: la forma de cada sección con las medidas de `contracts/formas.md`, una versión para teléfono y otra para web. «Hoy» de 240 y 230 px (en teléfono, después, alta con renglones grises: decisión del dueño, 2026-12-27, en `contracts/formas.md`); la columna derecha, una tarjeta de 100 px. La prueba comprueba que solo se dibuja una versión
- [X] T010 [US1] Avisar que respondió (datos, error o `needsConnection`) con `useReportSettled` en `F/childDetail/ChildTodayCard.tsx`, `F/asNeeded/AsNeededBlock.tsx`, `F/appointments/NextAppointmentCompact.tsx`, `F/supplements/RegistroCompacto.tsx`, `F/illnessLog/IllnessLogSection.tsx`, `F/documents/DocumentsSection.tsx`, `F/growth/GrowthSection.tsx`, `F/childRecord/ChildRecordSection.tsx`, y en `CartillaSection` (dosis y fotos), `DaySummaryCard` y `MoreRows` (accesos y familia) de `F/childDetail/ChildDetailParts.tsx`. El aviso va antes de cualquier `return null`. Una prueba por sección para cada uno de los tres casos
- [X] T011 [US1] Usar la región en `F/consultations/ChildDetailPage.tsx` con `key={childId}` y `label` «Cargando la ficha» (en `F/childDetail/childDetailText.ts`). Teléfono: todo en `main`, en su orden de hoy. Web: `top` (Hoy, «En caso de», `MergedLine`), `main` (índice y secciones), `side` (tratamiento, cita, «Resumen del día») y `bottom` («Lo demás»). Consultas, tratamiento y `MergedLine` pasan `settled` desde la página. Opcionales: «En caso de», `MergedLine`, tratamiento, cita y «Resumen del día». `ChildDetailPage.test.tsx`: orden en los dos diseños, error de una sección, cambio de hijo, Cuidador sin el lugar de «Nueva consulta»
- [X] T012 [US1] `UI/SectionIndex.tsx` y su prueba (R8): si la sección tocada aún está oculta, ir a su `[data-slot]` y ajustar una vez cuando aparezca, salvo que la persona ya haya movido la pantalla; respetar el movimiento reducido
- [X] T013 [P] [US1] Quitar `animate-pulse` de `F/childRecord/ChildRecordSection.tsx` y agregar `UI/skeleton/noLoadingAnimation.test.ts`, que rechaza `animate-pulse` sin `motion-safe:` en `frontend/src`
- [X] T014 [US1] Comprobar que «Mi día» y el perfil compartido no cambiaron (FR-019): `F/profile/ProfilePage.test.tsx`, `F/profile/SharedProfilePage.test.tsx` y `e2e/mi-dia.spec.ts` en verde sin tocar sus afirmaciones
- [X] T015 [US1] Medir con T008 y anotar el antes y el después en `specs/110-esqueletos-de-carga/referencia/inventario.md`. Si el niño vacío pasa de 0.1 solo por el esqueleto que se acomoda, ajustar el alto de «Hoy»; si no baja, decirlo al dueño. No cambiar la forma de medir
- [ ] T016 [US1] Cierre: `crapper` (< 10) y `dryer` (≥ 0.8) sobre lo tocado, cobertura > 90 %, `scripts/e2e-local.sh` completo, comparar en pantalla con los dibujos aprobados a 390 y 1280 px (claro y oscuro) y abrir el PR 1

**Punto de control**: la ficha se puede entregar sola. El dueño la prueba en su teléfono con mala señal.

---

## Fase 4: Historia 2 — Doctores y ligas para el médico (P2)

**Objetivo**: las dos listas aparecen en el lugar que anunciaba su esqueleto.

**Prueba independiente**: los casos de Doctores y Ligas en `e2e/cargas.spec.ts`.

- [ ] T017 [US2] Dibujar las formas de Doctores y «Liga para el médico» en web y teléfono, a partir de sus pantallas medidas, en `specs/110-esqueletos-de-carga/referencia/`, y agregar sus medidas a `contracts/formas.md`. **Parar hasta que el dueño las apruebe**
- [ ] T018 [US2] Casos en `frontend/e2e/cargas.spec.ts`, a 390 y 1280 px, listas llenas y vacías: 0 contenidos movidos con nombres sin agregar, desplazamiento ≤ 0.1, y ningún «sin ligas» antes de saberlo. Deben fallar antes de T020
- [ ] T019 [US2] `skeleton` en `RoutinePageFrame` (`F/supplements/RoutineFormPage.tsx`, R9): con `state="loading"` se dibuja en lugar de los hijos, dentro de un solo anuncio; sin `skeleton` todo sigue igual. Probar los tres estados
- [ ] T020 [P] [US2] `F/doctors/DoctorsPage.tsx` y `DoctorsPage.test.tsx`: `RevealRegion` con el enlace «Agregar desde tus consultas» (opcional) y la lista; las filas usan las formas compartidas; el esqueleto cubre también la espera de la cuenta. Conservar el texto de falta de conexión
- [ ] T021 [P] [US2] `F/doctorLink/manage/DoctorLinksPage.tsx`, `LinkList.tsx` y sus pruebas: esqueleto de la lista en su lugar y, en web, de la tarjeta «Crear liga» mientras llega la cuenta
- [ ] T022 [US2] Cierre como T016, con las medidas en el inventario, y PR 2

---

## Fase 5: Historia 3 — El resto de la app (P3)

**Objetivo**: ninguna pantalla del inventario muestra un texto de carga ni un cuerpo en blanco.

**Prueba independiente**: T024 y el recorrido de las pantallas «Historia 3» del inventario con la red lenta.

- [ ] T023 [US3] Dibujar las formas que no salgan tal cual de las piezas compartidas (detalle, formulario, lista, «Mi día», pantalla general de apertura) y agregarlas a `contracts/formas.md`. **Parar hasta que el dueño las apruebe**
- [ ] T024 [US3] `UI/skeleton/noLoadingText.test.ts`: rechaza textos de carga visibles en `frontend/src`, con una lista corta de excepciones escritas con su motivo (las de «Fuera de alcance»). Se activa al final de la fase. En `cargas.spec.ts`, casos de «Mi día», detalle de consulta, cartilla y apertura de la app
- [ ] T025 [US3] Apertura de la app: `F/auth/RequireSession.tsx` y su prueba dibujan el esqueleto del inicio en `/home`, el de la ficha en `/children/:id` y uno general en las demás, con el lugar de la barra lateral. No cambian `offline`, `gate` ni el envío a `/login`. **La parte de `/children/:id` ya se hizo en la Historia 1** (`ChildDetailLoading`, con el armado compartido `ChildDetailFrame` + `childDetailSlots`); faltan `/home` y las demás
- [ ] T026 [US3] Botiquín en el inicio: `F/medicineCabinet/CabinetEntry.tsx`, con prueba nueva `CabinetEntry.test.tsx`. Mientras carga no dice «Plan completo», no abre el aviso ni cuenta 0, y conserva sus 76 px (FR-010)
- [ ] T027 [US3] «Mi día» y perfil compartido: `F/profile/ProfilePage.tsx` y `SharedProfilePage.tsx` usan `RevealRegion`. Después, quitar el «Cargando…» de `ConsultationsSection` (`F/childDetail/ChildDetailParts.tsx`) y `F/supplements/RegistroCompacto.tsx`, y el `Skeleton` propio de `ChildTodayCard.tsx` si ya nadie lo usa
- [ ] T028 [P] [US3] Consultas: `F/consultations/ConsultationDetailPage.tsx`, `EditConsultationPage.tsx`, `HistoryPage.tsx` y `SymptomPicker.tsx` (reserva el alto de sus opciones); la cita del detalle en `F/appointments/AppointmentSections.tsx` no empuja lo de abajo
- [ ] T029 [P] [US3] Citas y rutinas: `F/appointments/AppointmentFormPage.tsx`, `AppointmentHistoryPage.tsx`, `F/supplements/RoutineFormPage.tsx`, `RoutineDetailPage.tsx` y `ActivityTypePicker.tsx`
- [ ] T030 [P] [US3] Cartilla, crecimiento y bitácora: `F/vaccinations/VaccinationCardPage.tsx`, `CardPhotos.tsx`, `F/growth/GrowthPage.tsx`, `GrowthFormPage.tsx`, `F/illnessLog/IllnessLogPage.tsx`, `IllnessLogEditPage.tsx` y `ChartParts.tsx`
- [ ] T031 [P] [US3] Documentos, datos del hijo y ficha: `F/documents/DocumentsPage.tsx` (sin «Documentos de» a medias), `DocumentDetailPage.tsx`, `F/childProfile/EditChildPage.tsx` y `F/childRecord/EditChildRecordPage.tsx`
- [ ] T032 [P] [US3] Doctores y botiquín: `F/doctors/DoctorPage.tsx`, `DoctorFormPage.tsx`, `ImportNamesPage.tsx`, `F/medicineCabinet/CabinetPage.tsx`, `CabinetItemPage.tsx` y `CabinetFormPage.tsx`
- [ ] T033 [P] [US3] Familia, planes y cuenta: `F/family/FamilyPage.tsx`, `InvitationPage.tsx`, `F/family/merge/HowToContinuePage.tsx`, `MergeFlow.tsx`, `F/plans/PaymentReturnPage.tsx`, `PlansPage.tsx` (lugar de los botones) y `F/account/DeleteAccountPage.tsx`
- [ ] T034 [P] [US3] Teléfono del hijo: `F/childDevice/phone/ChildTodayPage.tsx`, con el esqueleto de «Hoy»; conservar «Esta pantalla necesita conexión.»
- [ ] T035 [US3] Activar T024 y cerrar como T016. El PR 3 se abre al terminar la Fase 6

---

## Fase 6: Cierre

- [ ] T036 [P] `specs/005-identidad-visual-front-end/design-tokens.md`: sección «Esqueletos de carga» con las formas, medidas y reglas (FR-002)
- [ ] T037 [P] `frontend/CLAUDE.md` y `frontend/MAP.md`: `shared/ui/skeleton/`, `skeleton` del marco y la regla «una pantalla nueva trae su esqueleto»; `FEATURES.md`: entrada de la spec 110; quitar de `BACKLOG.md` el punto «Spec de cargas»
- [ ] T038 `mutator` una vez, sobre `UI/skeleton/revealState.ts`, `RevealRegion.tsx` y `useReportSettled.ts`; reforzar las pruebas que dejen pasar cambios
- [ ] T039 Recorrido completo de `quickstart.md`, con VoiceOver o TalkBack y letra al 200 %, y PR 3. **Lo de lector de pantalla y teléfono real lo hace el dueño**

---

## Dependencias

```text
T001 ─────────────┐
T002, T003 → T004 → T005 ┐
T006, T007 ──────────────┴→ Historia 1 (T008 → T009, T010 → T011 → T012–T016) → PR 1
                             → Historia 2 (T017 ⏸ → T018, T019 → T020, T021 → T022) → PR 2
                             → Historia 3 (T023 ⏸ → T024 → T025–T034 → T035) → Fase 6 → PR 3
```

- La Historia 2 usa la base, no la ficha: podría ir antes si hiciera falta.
- La Historia 3 necesita `skeleton` del marco (T019) y los avisos de las secciones (T010).
- ⏸ = se detiene hasta que el dueño apruebe las formas.

## Qué se puede hacer en paralelo

- **Base**: T002, T003, T006 y T007.
- **Historia 1**: T009 y T013, junto a T010.
- **Historia 2**: T020 y T021, después de T019.
- **Historia 3**: T028 a T034, después de T023. Tocan archivos distintos; por presupuesto conviene un solo `implementar` por tandas.

## Estrategia

1. **MVP**: Fases 1 a 3. La ficha es donde más se nota y donde se marcan las tomas.
2. Medir (T015) antes de seguir: si la forma de revelar no convence en un teléfono real, se cambia aquí y no en 35 pantallas.
3. Historias 2 y 3, cada una con sus formas aprobadas y su PR.

## Qué tarea cubre cada requisito

| Requisito | Tareas | Requisito | Tareas |
|---|---|---|---|
| FR-001 | T011, T020–T035 | FR-011 | T008, T010 |
| FR-002 | T002, T036 | FR-012 | T002 |
| FR-003 | T004 | FR-013 | T005, T006 |
| FR-004 | T004, T008 | FR-014 | T004 |
| FR-005 | T006 | FR-015 | T002, T013 |
| FR-006 | T003, T011 | FR-016 | T002, T008, T016 |
| FR-007 | T003, T004, T008 | FR-017 | T009 |
| FR-008 | T003, T004, T008 | FR-018 | Fases 3, 4 y 5 |
| FR-009 | T011 | FR-019 | T014, T027 |
| FR-010 | T008, T018, T026 | FR-020 | T007, T025 |
