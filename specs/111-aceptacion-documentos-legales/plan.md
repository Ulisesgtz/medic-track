# Plan de Implementación: Aceptar los Términos y el Aviso de privacidad

**Rama**: `feature/111-aceptacion-documentos-legales` | **Fecha**: 2026-12-28 | **Especificación**: [spec.md](spec.md)

**Estado**: plan, textos y cambio de privacidad (Principio II) **aprobados por el dueño el 2026-12-28**. Siguen abiertas para el
abogado la Pregunta 3 (FR-020) y la redacción final de las casillas; sin ellas no se abre producción.

**Entrada**: Especificación de la funcionalidad desde `/specs/111-aceptacion-documentos-legales/spec.md`

## Resumen

El servidor pasa a ser dueño de las **versiones** de los Términos, del Aviso y del texto de las casillas: lleva dentro el
texto exacto de cada una y lo sirve a la app. Así, lo que la persona lee, lo que acepta y lo que queda guardado son siempre
la misma versión, aunque la app y el API se publiquen en momentos distintos.

- **Al crear la cuenta** (correo, Google e invitación): tres casillas sin marcar. `POST /accounts` exige la aceptación de
  las versiones vigentes y guarda la cuenta y su evidencia en la misma transacción.
- **Leer**: `/terminos` y `/aviso-de-privacidad` dentro de la app, sin sesión; en los formularios se abren en una ventana
  encima, para no perder lo escrito. «Mi cuenta» muestra qué se aceptó y cuándo.
- **Volver a aceptar**: con la aceptación pendiente, el servidor responde 409 a todo lo que pide sesión, menos a una lista
  corta (leer la cuenta, aceptar, descargar, cancelar la suscripción, eliminar, cerrar sesión), y la app muestra la solicitud
  encima de la pantalla. Los recordatorios, el teléfono del hijo, la familia y la liga del médico no pasan por ahí, así que siguen igual.

Paquete nuevo `internal/legal`, migración `0048`, carpeta `features/legal/`. Detalle en [research.md](research.md),
[data-model.md](data-model.md) y [contracts/](contracts/).

## Pendiente del abogado: la evidencia al borrar la cuenta (FR-020)

**Este plan no lo decide.** El proyecto obliga a que toda tabla que cuelga de una cuenta diga qué le pasa al borrarla (una
prueba falla si no), así que hace falta una conducta mientras tanto:

- **Provisional**: la evidencia se borra con la cuenta. Es lo que hoy promete el Aviso §7 y lo que ya pasa con «Antes de
  empezar». Es un solo renglón, marcado en el código como provisional y con esta spec como referencia.
- **Si el abogado pide conservar algo**, se agrega sin rehacer nada: una tabla aparte, sin llave a la cuenta, que se llena
  justo antes de borrar (research, R9). También cambiarían el Aviso §7 y la pantalla «Eliminar mi cuenta».
- **Candado**: se agrega a `LANZAMIENTO.md` (Fase 11) como requisito para abrir producción. Hasta entonces solo hay cuentas
  de prueba, así que esperar no pierde evidencia real.

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27 (backend), TypeScript + React 19 + Vite (frontend y sitio)

**Dependencias Principales**: las existentes. **Una nueva en el frontend: `marked`** (la misma que ya usa `site/`), solo su
analizador, para convertir el Markdown en elementos de React sin insertar HTML; se carga aparte, solo al abrir un documento

**Almacenamiento**: PostgreSQL, migración `0048_legal_acceptances.sql` (una tabla y una columna; el número se confirma al
implementar). Los textos van dentro del binario del API

**Pruebas**: `go test` y Vitest (> 90 %), Playwright con `scripts/e2e-local.sh` (390 y 1280 px); `crapper` y `dryer` por
fase y `mutator` al final (ub-mode)

**Plataforma Objetivo**: API en Railway; PWA en Cloudflare Pages, teléfono y escritorio

**Tipo de Proyecto**: aplicación web (backend + frontend) y un ajuste menor en el sitio

**Objetivos de Rendimiento**: una consulta corta más por petición con sesión, resuelta por índice (como la que ya se hace
para las cuentas en pausa)

**Restricciones**: migración solo aditiva; ninguna versión publicada se edita; sin IP ni navegador; la ventana de solicitud
no desmonta la pantalla de abajo; con un documento en borrador el API de producción no arranca

**Escala/Alcance**: 1 tabla, 1 columna, 4 rutas nuevas, 1 cambiada, 1 guarda, ~10 componentes, 4 formularios tocados,
1 E2E nueva

## Verificación de la Constitución

| Principio | Estado |
|---|---|
| I. Registra, nunca interpreta | Cumple: textos de consentimiento, sin datos ni juicios de salud; prueba de redacción `legalText.test.ts` |
| II. Privacidad | Cumple y es el motivo de la spec. Se guarda lo mínimo (cuenta, versiones, fecha). Con la aceptación pendiente se puede descargar y eliminar: los datos no se secuestran. **Visto bueno explícito del dueño: 2026-12-28** |
| III. Stack fijo | Cumple: Go, PostgreSQL, React PWA |
| IV. Freemium | Cumple: igual en cualquier plan |
| V. Simplicidad | Cumple: sin pantalla de administración ni comando para publicar versiones; se agrega un archivo y su renglón |
| VI. Cobertura | Cumple: pruebas de repositorio, handler, permisos, componentes y E2E de los tres caminos |
| Idioma del código | Inglés en código y esquema; documentos y textos de pantalla en español |

**Resultado**: aprobada antes y después del diseño, sin violaciones. Queda el marcador de FR-020, que no es una incógnita
técnica: es del abogado y tiene conducta provisional.

## Defensas

| # | Riesgo | Defensa | Prueba |
|---|---|---|---|
| D1 | Crear una cuenta sin aceptar, sin pasar por la pantalla | `POST /accounts` la exige; cuenta y evidencia en la misma transacción | Handler: sin aceptación, con una casilla en `false`, versión vieja o inventada → 0 filas en `accounts` |
| D2 | Aceptar un texto distinto del que se leyó | El texto y su versión salen juntos del servidor; solo se acepta la vigente | Cambiar la versión entre leer y enviar → 409 y nada guardado |
| D3 | Que se altere el texto de una versión aceptada | Huella de cada archivo publicado en `versions.json` | La prueba falla si el archivo no coincide con su huella |
| D4 | Editar `legal/` sin decidir si el cambio es importante | Una prueba compara `legal/*.md` con la última versión del servidor | Falla en CI con el paso que falta |
| D5 | Pedir aceptar un borrador en producción | El API no arranca con un borrador vigente, salvo permiso explícito; una versión final no puede tener corchetes ni publicarse sin `reviewedByLawyer: true` | Configuración y contenido |
| D6 | Usar la app con la aceptación pendiente | Guarda en el servidor para todas las rutas con sesión, con lista cerrada | Router: cada ruta de la lista responde; las demás dan 409 |
| D7 | Que el bloqueo deje a alguien sin salida | Descargar, eliminar, cancelar la eliminación y cerrar sesión están en la lista | E2E de cada salida |
| D8 | Que cerrar sesión deje avisos activos en un teléfono ajeno | `POST …/reminder-devices/remove` también está en la lista | Router + E2E |
| D9 | Detener tratamientos | Recordatorios, `/toma`, teléfono del hijo y liga del médico no pasan por la guarda | Prueba con la cuenta del padre pendiente |
| D10 | Aceptar por otra cuenta | `ownsAccount` en las rutas nuevas | Router: 403 a otra sesión, 401 sin sesión |
| D11 | Perder lo escrito | Documentos en ventana; la solicitud va encima sin desmontar | Componentes + E2E |
| D12 | Que se le siga cobrando a quien no acepta | Leer y cancelar la suscripción están en la lista; contratar no | Router: leer y cancelar 200, contratar 409. Componentes: cada estado de la suscripción, carga, error y 404. E2E con el cobro simulado: paga, queda pendiente, cancela, y la solicitud sigue |

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/111-aceptacion-documentos-legales/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api.md
│   └── ui.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks, aún no existe
```

### Código Fuente

```text
backend/
├── migrations/0048_legal_acceptances.sql
├── cmd/api/main.go                      # carga las versiones; no arranca con un borrador sin permiso
├── internal/legal/                      # NUEVO
│   ├── texts/versions.json              # versiones de cada texto, en orden
│   ├── texts/{terms,privacy,consent}/   # un archivo por versión
│   ├── catalog.go                       # lee, valida y dice cuál es la vigente y cuáles bastan
│   ├── repository.go                    # guardar y leer aceptaciones
│   ├── handler.go                       # leer textos, aceptar, cerrar el aviso
│   └── middleware.go                    # RequireAccepted y AllowedWhilePending
├── internal/account/                    # POST /accounts exige la aceptación; `legal` en la respuesta
├── internal/accountdeletion/purge.go    # paso provisional (FR-020)
├── internal/dataexport/collect.go       # tabla «aceptaciones», solo en la descarga propia
└── internal/server/router.go            # rutas y guarda, después de RequireNotPending

frontend/src/
├── App.tsx                              # /terminos y /aviso-de-privacidad; la solicitud envuelve las rutas
├── features/legal/                      # NUEVO
│   ├── api.ts, useLegal.ts, legalText.ts
│   ├── LegalText.tsx                    # Markdown → elementos de React
│   ├── LegalDocumentPage.tsx, LegalDocumentDialog.tsx, LegalLinks.tsx
│   ├── AcceptanceFields.tsx             # las tres casillas, usadas en los 4 lugares
│   ├── AcceptanceGate.tsx, AcceptanceRequest.tsx
│   ├── UpdatedNotice.tsx                # cambio que no es importante
│   └── LegalCard.tsx                    # «Mi cuenta»
├── features/account-signup/             # SignupPhone, SignupWeb, useSignupForm, CompleteGoogleSignupPage
├── features/family/InvitationPage.tsx   # quien crea su cuenta al aceptar una invitación
├── features/auth/LoginPage.tsx          # frase y enlaces junto a Google
├── features/plans/CancelRenewal.tsx     # sale de PlanActions; lo usan «Planes» y la solicitud
├── features/plans/api.ts                # un 404 sin JSON cuenta como «no hay suscripción»
├── features/home/WelcomeDisclaimer.tsx  # espera a que no haya nada pendiente
└── shared/accountPause.ts               # reconoce también el 409 de aceptación pendiente

frontend/e2e/aceptar-documentos.spec.ts  # NUEVA; helpers.ts marca las casillas y manda la aceptación
site/src/content/legal.ts                # la fecha de Términos y Aviso sale de versions.json
```

**Decisión de Estructura**: un paquete en el backend y una carpeta en el frontend, como las demás funcionalidades.
`legal/*.md` sigue siendo donde el dueño edita; `internal/legal/texts/` es la copia publicada, que no cambia.

## Dónde se cumple cada requisito

| Requisitos | Dónde |
|---|---|
| FR-001 a FR-006, FR-008, FR-009 | [ui.md](contracts/ui.md) §1 y §2; R7 |
| FR-007, FR-014, FR-015, FR-017, FR-018 | [api.md](contracts/api.md); [data-model.md](data-model.md); D1, D2, D10 |
| FR-010 a FR-013 | ui.md §3 y §6; R1, R2, R8 |
| FR-016, FR-021, FR-022 | data-model, «Versiones»; R1 a R3; D3, D4 |
| FR-019 | data-model, «Borrado y descarga» |
| **FR-020** | **Abierto (abogado)**; conducta provisional y R9 |
| FR-023, FR-024, FR-029 | ui.md §4; R4 a R6, R13; D6 a D9, D12 |
| FR-025 | ui.md §5; R11 |
| FR-026 | data-model; orden de ventanas en ui.md §4 |
| FR-027 | R10; D5 |
| FR-028 | ui.md; revisión automática de accesibilidad en la E2E, claro y oscuro |

## Entrega por historias

| Entrega | Qué incluye | Se puede publicar sola |
|---|---|---|
| Base | Textos y versiones, tabla, rutas de lectura, pantallas de los documentos | Sí, sin efecto visible |
| Historia 1 | Casillas en los tres caminos, `POST /accounts`, enlaces en «Iniciar sesión», frase del registro web fuera | Sí: toda cuenta nueva queda con evidencia |
| Historia 2 | «Mi cuenta», descarga con aceptaciones | Sí |
| Historia 3 | Guarda del servidor, solicitud con cancelar la suscripción, aviso de cambio menor | Sí; desde aquí se les pide a las cuentas de prueba |

## Al publicar

- **DEV (dueño), antes de fusionar la Base**: poner `LEGAL_ALLOW_DRAFTS=true` en el API de Railway de DEV. Sin ella el API
  nuevo no arranca y sigue sirviendo el anterior. En producción nunca se pone.
- **Orden del despliegue**: el API y la app se publican por separado. Con el API nuevo y la app vieja, registrarse responde
  «Actualiza la app para crear tu cuenta» durante unos minutos; con la app nueva y el API viejo, las casillas dicen que no
  cargaron y dejan reintentar. En ningún caso se crea una cuenta sin evidencia. En la Historia 3, una app vieja aún abierta
  mostrará sus errores normales hasta que se actualice; solo hay cuentas de prueba.
- **Documentación**: `FEATURES.md`, los mapas de backend (`CLAUDE.md` y `MAP.md`) y frontend, `DEPLOY.md` (variable y cómo publicar una versión) y
  `LANZAMIENTO.md` (Fase 11).
- **Quitar los «Pendiente en la app» de `legal/`** es de la sesión de textos legales, cuando esto esté en `develop`.

## Decisiones del dueño (2026-12-28)

1. **Textos de las casillas y pantallas** ([contracts/ui.md](contracts/ui.md)): aprobados. La redacción final de las casillas la
   da el abogado.
2. **Cancelar la suscripción** desde la solicitud: agregado a petición suya. El botón se queda como «Cancelar renovación»,
   igual que en «Planes».
3. **Principio II**: visto bueno dado.
