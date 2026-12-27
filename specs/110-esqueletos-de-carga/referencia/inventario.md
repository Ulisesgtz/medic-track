# Inventario de estados de carga (2026-12-27, `develop` en `3fe0079`)

Rutas relativas a `frontend/src/features/`. Salió de leer el código; una muestra se comprobó aparte. Las líneas pueden moverse.

## Medición de la ficha

Prueba desechable de Playwright (no está en el repo): app compilada con `scripts/e2e-local.sh`, Chromium, cada GET retrasado
700 ms + 250 ms por petición (la cuenta, 300 ms). Desplazamiento acumulado = suma de `layout-shift` del navegador, sin
capturas de pantalla de por medio.

| Pantalla | Teléfono | Web | Qué se vio |
|---|---|---|---|
| Ficha con datos | 0.087 | 0.271 | ver abajo |
| Ficha vacía | 0.245 | 0.286 | «Hoy» reserva de más y luego encoge; llegan los bloques vacíos |
| Doctores (3) | 0.058 | 0.198 | cuerpo en blanco → esqueleto → lista → el enlace la empuja 68 px |
| Liga para el médico (1 liga) | 0 | 0.184 | encabezado gris con cuerpo en blanco → aparece todo |

En web, 0.22 de la ficha (y casi todo lo de las otras dos) es la barra lateral: llega con la cuenta y corre el contenido de
`x = 0` a `x = 280`. Las cifras de la ficha ya descuentan un salto falso (0.119 en teléfono, 0.063 en web): el navegador ubica el
bloque con `animate-pulse` de «Ficha» en la esquina (0, 0), así que su llegada cuenta como movimiento aunque nada se mueve.

«Hoy» mide 126 px sin nada y unos 523 px con 4 tomas y actividades en teléfono; 150 y 305 px en web. Hoy reserva 340 y 300.

### Antes y después de la Historia 1 (`e2e/cargas.spec.ts`, 2026-12-27)

Desplazamiento acumulado con la misma E2E, antes (ya con el lugar de la barra lateral) y después. Las cifras de arriba son de
otra prueba y no se comparan una a una.

| Ficha | Antes | Después | Con «Hoy» de 240 px en teléfono |
|---|---|---|---|
| Teléfono, niño lleno | 0.274 | **0.247** | 0.213 |
| Teléfono, niño vacío | 0.364 | 0.092 | 0.119 |
| Web, niño lleno | 0.123 | 0.066 | igual |
| Web, niño vacío | 0.141 | 0.025 | igual |

Contenidos ya mostrados que se movieron: 0 en los cuatro. Avisos a la vez: 3 → 1. «Cargando…» visibles: 3 → 1; el que queda es
el de `features/auth/RequireSession.tsx` al abrir la app (T025, Historia 3).

**Sin cumplir: teléfono con niño lleno (> 0.1).** Todo lo que se mueve es esqueleto: «Hoy» pasa de 200 a unos 523 px y empuja
las formas de «índice», «Consultas» y «Suplementos» (0.19 en un salto y 0.06 cuando salen de la pantalla). Ningún alto fijo de
«Hoy» cumple a la vez con el niño vacío (126 px) y el lleno; se dejó en 200 (antes 240) para que cumpla el vacío.

Alto de cada sección de la ficha, cargando → lista (px):

| Sección | Teléfono | Web |
|---|---|---|
| En caso de | 0 → 189 | 0 → 199 |
| Próxima cita | 0 → 90 | 0 → 101 |
| Resumen del día | no existe | 0 → 178 |
| Consultas (2) | 72 → 296 | 74 → 184 |
| Suplementos (1) | 72 → 180 | 74 → 172 |
| Actividades (1) | 72 → 180 | 74 → 172 |
| Bitácora (vacía) | 146 → 206 | 100 → 162 |
| Documentos (3) | 24 → 385 | 24 → 385 |
| Cartilla | 168 → 168 | 157 → 157 |
| Crecimiento | 122 → 122 | 128 → 128 |
| Ficha (vacía) | 166 → 255 | 166 → 241 |

«Cargando…» en texto solo sale en Consultas, Suplementos y Actividades. «En caso de», próxima cita, tratamiento, documentos y
«Resumen del día» no muestran ningún aviso: no dibujan nada (o solo el título) y aparecen de golpe.

## Historia 1: ficha del niño (`consultations/ChildDetailPage.tsx`)

| Sección | Archivo | Mientras carga |
|---|---|---|
| Encabezado | `shared/ui/PageHeader.tsx:82` | 3 barras, sin lugar para la inicial |
| Hoy | `childDetail/ChildTodayCard.tsx:168` | esqueleto de alto fijo (340 / 300 px) |
| En caso de | `asNeeded/AsNeededBlock.tsx:31` | nada |
| Tratamiento | `childDetail/ChildDetailParts.tsx` (`TreatmentCard`) | nada |
| Próxima cita | `appointments/NextAppointmentCompact.tsx:47` | nada |
| Consultas | `childDetail/ChildDetailParts.tsx:136` | «Cargando…» |
| Suplementos, Actividades | `supplements/RegistroCompacto.tsx:111` | «Cargando…» |
| Bitácora | `illnessLog/IllnessLogSection.tsx:63` | título y botones, sin lista |
| Documentos | `documents/DocumentsSection.tsx:136` | solo el título |
| Cartilla | `childDetail/ChildDetailParts.tsx:206` | fila con texto neutro, mismo alto |
| Crecimiento | `growth/GrowthSection.tsx:28` | fila con texto neutro, mismo alto |
| Ficha | `childRecord/ChildRecordSection.tsx:48` | bloque que parpadea, sin respetar movimiento reducido |
| Resumen del día (web) | `childDetail/ChildDetailParts.tsx:235` | nada |
| Lo demás | `childDetail/ChildDetailParts.tsx:287` | filas sin su valor, mismo alto |

`ConsultationsSection`, `RegistroCompacto`, `DocumentsSection`, `AsNeededBlock`, `TodayCardView` y `DaySummaryView` también se
usan en «Mi día» (`profile/ProfilePage.tsx`) o en el perfil compartido.

## Historia 2

| Pantalla | Archivo | Mientras carga |
|---|---|---|
| Doctores | `doctors/DoctorsPage.tsx:37`, `:27` | esqueleto de 4 filas; el enlace «Agregar desde tus consultas» llega después |
| Liga para el médico | `doctorLink/manage/DoctorLinksPage.tsx:137`, `LinkList.tsx:27` | encabezado gris sin cuerpo; luego la lista en blanco |

## Historia 3

**Con texto visible**: `auth/RequireSession.tsx:25` (al abrir la app), `appointments/AppointmentFormPage.tsx:113`,
`appointments/AppointmentHistoryPage.tsx:109`, `consultations/EditConsultationPage.tsx:72`, `consultations/HistoryPage.tsx:103`,
`consultations/SymptomPicker.tsx:61`, `supplements/RoutineFormPage.tsx:158`, `supplements/ActivityTypePicker.tsx:43`,
`vaccinations/VaccinationCardPage.tsx:55`, `family/FamilyPage.tsx:285`, `family/InvitationPage.tsx:84`,
`family/merge/HowToContinuePage.tsx:134`, `family/merge/MergeFlow.tsx:164`, `plans/PaymentReturnPage.tsx:40`,
`profile/ProfilePage.tsx` (consultas), `illnessLog/ChartParts.tsx:10`, `childDevice/phone/ChildTodayPage.tsx:179`.

**Encabezado gris y cuerpo en blanco**: `account/DeleteAccountPage`, `childProfile/EditChildPage`,
`childRecord/EditChildRecordPage`, `consultations/ConsultationDetailPage`, `doctors/DoctorPage`, `doctors/DoctorFormPage`,
`doctors/ImportNamesPage`, `documents/DocumentsPage`, `documents/DocumentDetailPage`, `growth/GrowthPage`,
`growth/GrowthFormPage`, `illnessLog/IllnessLogPage`, `illnessLog/IllnessLogEditPage`, `medicineCabinet/CabinetItemPage`,
`medicineCabinet/CabinetFormPage`, `profile/SharedProfilePage`, `supplements/RoutineDetailPage`.

**Aparecen de golpe**: cita en el detalle de consulta (`appointments/AppointmentSections.tsx:39`), fotos de la cartilla
(`vaccinations/CardPhotos.tsx:159`), hijos en la barra lateral (`home/ChildrenSidebar.tsx:85`), botones de
`plans/PlansPage.tsx:84`.

**Texto falso**: `medicineCabinet/CabinetEntry.tsx:24` (inicio): cuenta 0 medicinas mientras carga, y en el plan gratis dibuja
«Plan completo» y abre el aviso de planes aunque ya haya medicinas guardadas.

## Esqueletos que ya existen

| Pieza | Aviso a lectores de pantalla | Color |
|---|---|---|
| `home/HomeSkeleton.tsx` (modelo) | `role="status"`, `aria-busy`, etiqueta | `skel` |
| `home/ChildDayCard.tsx:129`, `home/TuDia.tsx:66` | ocultos | `skel` |
| `shared/ui/PageHeader.tsx:82` | `role="status"`, «Cargando» | `skel` |
| `childDetail/ChildTodayCard.tsx:168` | `role="status"`, «Cargando» | `skel` |
| `doctors/DoctorsPage.tsx:37`, `medicineCabinet/CabinetPage.tsx:52`, `growth/GrowthPage.tsx:76` | `aria-busy` y etiqueta, sin `role` de estado | `skel` |
| `family/FamilyPage.tsx:33` | texto visible con `role="status"` | `disabled` |
| `childRecord/ChildRecordSection.tsx:48` | `role="status"`, etiqueta | `skel`, parpadea |

`skel` ya tiene valor claro (`#e2eef0`) y oscuro (`#14424b`).

## Pruebas que buscan «Cargando»

12 archivos unitarios: `AppointmentPages`, `RequireSession`, `ChildRecordSection`, `SymptomPicker`, `DoctorViewPage`,
`DocumentsPage`, `InvitationPage`, `HomePage`, `IllnessChartBlock`, `CabinetPage`, `RoutineDetailPage`, `RoutineFormPage`. Ningún
E2E lo afirma.
