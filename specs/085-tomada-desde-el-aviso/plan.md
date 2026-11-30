# Plan de Implementación: «Tomada» al tocar el aviso

**Rama**: `feature/085-tomada-desde-el-aviso` | **Fecha**: 2026-11-30 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `specs/085-tomada-desde-el-aviso/spec.md`

## Resumen

Tocar el cuerpo del aviso de una toma abre `/toma#<id>`: una pantalla de **esa** toma con «Tomada»/«Realizado» y «Ver detalle».
El service worker guarda el aviso en un caché propio bajo un id aleatorio (nada de salud ni el permiso en la dirección); la
página lo lee, pregunta el estado con el permiso del propio aviso (`POST /reminders/actions/status`, nuevo) y marca con el mismo
canje de hoy (`POST /reminders/actions/taken`, que ahora devuelve el estado y rechaza una toma cancelada). Sin migración. Los
botones dentro del aviso no cambian.

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27.4 (backend), TypeScript + React 19 (frontend PWA, service worker con Workbox)

**Dependencias Principales**: chi, pgx; TanStack Query, React Router, Tailwind v4. Sin dependencias nuevas.

**Almacenamiento**: sin cambios ([data-model.md](data-model.md)); en el teléfono, una entrada de `Cache Storage` por aviso abierto.

**Pruebas**: `go test` con Postgres real; Vitest; Playwright (Chromium y WebKit, 390 y 1280 px) con `scripts/e2e-local.sh`

**Plataforma Objetivo**: PWA instalada (iPhone iOS 16.4+, Android) y navegador de escritorio

**Tipo de Proyecto**: aplicación web (backend + frontend)

**Objetivos de Rendimiento**: la pantalla muestra el estado en < 1 s con buena conexión; dos toques en total (SC-001)

**Restricciones**: el token y los datos de salud nunca en la dirección ni en `error_logs`; Principio I (sin reproches); dos
diseños sin mezclar; el límite estricto de peticiones también cubre `status`

**Escala/Alcance**: 1 pantalla nueva en dos diseños, 1 endpoint nuevo, 1 respuesta cambiada, el `notificationclick` del SW

## Verificación de la Constitución

| Principio | Revisión | Estado |
|---|---|---|
| I. Registra, nunca interpreta | Solo marca lo que el padre dice que dio; estados con texto neutral, sin rojo ni «olvidaste» | ✅ |
| II. Privacidad | El estado no trae medicamento ni hijo; token en el cuerpo; dirección con id aleatorio; `403` sin registro; el aviso guardado vive solo en el teléfono y se borra al leerse o a las 24 h | ✅ |
| III. Stack fijo | Go, React PWA, PostgreSQL; sin librerías | ✅ |
| IV. Freemium | Marcar nunca depende del plan (como hoy) | ✅ |
| V. Simplicidad | Reusa el permiso del aviso y el canje; sin migración; sin datos extra con sesión (R7) | ✅ |
| VI. Cobertura | Go y Vitest > 90 % de lo tocado; E2E del flujo en los dos anchos y en WebKit | ✅ |

**Re-verificación tras el diseño**: sin violaciones. Dos simplificaciones respecto a la spec, que se ajusta en este paso:
la pantalla no pide datos con la sesión (R7) y un aviso vencido no marca con la sesión (R6).

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/085-tomada-desde-el-aviso/
├── spec.md
├── plan.md              # este archivo
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api.md
│   └── ui.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Código Fuente

```text
backend/internal/reminder/
├── actiontoken.go          # sin cambios (firma doseID.deviceID.expires, 24 h)
├── handler.go              # ActionStatus (nuevo) y ActionTaken (200 + estado, 409 dose_not_markable)
├── service.go              # ActionStatus / MarkTakenByAction devuelven DoseState
├── repository.go           # DoseStateByAction (nuevo); MarkTakenByAction rechaza canceladas
├── child_device.go         # lo mismo para el teléfono del hijo
└── model.go                # DoseState
backend/internal/server/router.go   # POST /reminders/actions/status con el límite estricto

frontend/src/
├── sw.ts                                   # notificationclick: cuerpo → openNotice
├── features/reminders/notification.ts      # openNotice (pura, cachés y clientes inyectados)
├── features/doseNotice/                    # nueva
│   ├── DoseNoticePage.tsx                  # /toma, dos diseños
│   ├── noticeStore.ts                      # leer/borrar la entrada de peditrack-notice
│   ├── api.ts                              # status / taken
│   └── doseNoticeText.ts                   # textos (Principio I, prueba de redacción)
└── App.tsx                                 # ruta pública /toma

frontend/e2e/toma-desde-el-aviso.spec.ts    # nuevo
```

**Decisión de estructura**: aplicación web existente; el backend se queda en `internal/reminder` (es el dueño del permiso del
aviso) y la pantalla es una carpeta nueva del frontend.

## Al terminar

- Actualizar `CLAUDE.md`, `backend/CLAUDE.md` y `frontend/CLAUDE.md` (la ruta pública `/toma`, el endpoint `status`, el cambio de
  respuesta de `taken`).
- **Prueba del dueño** en un iPhone real (SC-004).

## Seguimiento de Complejidad

Sin violaciones de la constitución que justificar.

## Desviaciones aprobadas por el dueño (2026-11-30)

1. La pantalla `/toma` usa un encabezado propio sin «←» (`PageHeader` siempre la lleva).
2. «Ir al inicio» y «Abrir PediTrack» llevan a `/home` (`/` manda a `/signup`; `/home` lleva al teléfono del hijo a `/hijo/hoy`).
3. Textos nuevos: «No pudimos revisar esta toma.» y «No pudimos marcar la toma. Inténtalo otra vez.».
