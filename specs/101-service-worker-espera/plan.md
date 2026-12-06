# Plan de Implementación: La versión nueva de la app espera a que la anterior se cierre

**Rama**: `feature/101-service-worker-espera` | **Fecha**: 2026-12-06 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `/specs/101-service-worker-espera/spec.md`

## Resumen

El service worker deja de llamar `skipWaiting()` al instalarse: una versión nueva queda **esperando** y no borra los archivos de
la que está abierta. «Actualizar» (spec 017) le manda `SKIP_WAITING` y recarga una vez cuando toma el control (o tras 3 s, o si no
hay ninguna esperando). Una escucha de `controllerchange` instalada al arrancar recarga sola las otras pestañas sin datos
capturados y, en las que tienen un formulario con datos, solo muestra el aviso; la primera instalación (página sin controlador al
arrancar) no recarga. El hospedaje responde 404 a un `/assets/*` inexistente con `frontend/public/assets/404.html` (regla de
Cloudflare Pages: un `404.html` en un subdirectorio aplica a ese subdirectorio y no apaga la regla SPA). La guardia de arranque
de bugfix/090 se queda. Solo frontend; sin API, migración ni dependencias. Detalle en [research.md](research.md) y
[contracts/service-worker.md](contracts/service-worker.md).

## Contexto Técnico

**Lenguaje/Versión**: TypeScript 5 (React 19 + Vite), service worker compilado por `vite-plugin-pwa` (`injectManifest`)

**Dependencias Principales**: `workbox-precaching`/`-routing`/`-strategies`/`-expiration` 7.4.1 (ya instaladas); ninguna nueva

**Almacenamiento**: N/A (Cache Storage del SW sin cambios de nombres; IndexedDB de la spec 067 intacta)

**Pruebas**: Vitest + Testing Library (unitarias, cobertura > 90 %); Playwright contra el build (`scripts/e2e-local.sh`),
Chromium y WebKit, 390 y 1280 px

**Plataforma Objetivo**: PWA en iPhone (Safari / instalada), Android (Chrome) y navegadores de escritorio; hospedaje Cloudflare Pages

**Tipo de Proyecto**: aplicación web (frontend + backend); esta spec solo toca `frontend/`

**Objetivos de Rendimiento**: «Actualizar» termina en una recarga en ≤ 3 s con un SW esperando (≤ ~6 s en el peor caso:
buscar + activar)

**Restricciones**: nunca recargar en ciclo; nunca perder un formulario con datos sin la confirmación de la spec 017; la primera
instalación sigue controlando la página al instante (specs 011, 067, 085)

**Escala/Alcance**: 1 archivo del SW, 2 módulos nuevos + 2 tocados en `shared/appVersion`, 1 predicado en `swRoutes.ts`,
1 archivo estático, 1 E2E nueva

## Verificación de la Constitución

| Principio | Estado |
|---|---|
| I. Registra, nunca interpreta | No aplica: sin datos médicos ni textos nuevos |
| II. Privacidad | Cumple: el mensaje al SW no lleva datos; `404.html` sin scripts ni terceros; nada nuevo a `error_logs` |
| III. Stack fijo | Cumple: React PWA + Workbox existentes, sin dependencias nuevas |
| IV. Freemium | No aplica |
| V. Simplicidad | Cumple: `navigator.serviceWorker` directo en vez de `workbox-window`/`virtual:pwa-register` (que duplicarían la detección de la spec 017) |
| VI. Cobertura | Cumple: módulos nuevos con inyección de dependencias y pruebas unitarias; E2E del flujo crítico (actualizar) en Chromium y WebKit |
| Idioma del código | Inglés en código; docs en español |

**Resultado**: aprobada antes y después del diseño; sin violaciones.

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/101-service-worker-espera/
├── spec.md
├── plan.md               # este archivo
├── research.md           # R1–R7
├── quickstart.md
├── contracts/
│   └── service-worker.md # SW ↔ página, activateUpdate, controllerChange, 404 del hospedaje
├── checklists/requirements.md
└── tasks.md              # /speckit-tasks
```

Sin `data-model.md`: no hay entidades ni datos nuevos.

### Código Fuente (raíz del repositorio)

```text
frontend/
├── public/
│   └── assets/404.html                         # NUEVO: 404 de /assets/* en Cloudflare Pages
├── src/
│   ├── sw.ts                                   # sin skipWaiting en install; message SKIP_WAITING
│   ├── main.tsx                                # watchControllerChange() antes de montar
│   └── shared/
│       ├── offline/swRoutes.ts (+ .test.ts)    # isSkipWaitingMessage()
│       └── appVersion/
│           ├── activateUpdate.ts (+ .test.ts)  # NUEVO
│           ├── controllerChange.ts (+ .test.ts)# NUEVO
│           ├── useNewVersion.ts (+ .test.tsx)  # markNewVersionDetected()
│           └── UpdateNotice.tsx (+ .test.tsx)  # «Actualizar» → activateUpdate
├── vite.config.ts                              # globIgnores += 'assets/404.html'
└── e2e/actualizar-version.spec.ts              # NUEVO
```

**Decisión de Estructura**: todo en `frontend/src/shared/appVersion` (dueño de «Actualizar» desde la spec 017); el predicado del
mensaje va en `shared/offline/swRoutes.ts` porque `sw.ts` es solo cableado y está fuera de la cobertura.

## Documentos a actualizar al terminar

- `CLAUDE.md` (lista de features), `frontend/CLAUDE.md` (mapa de `shared/appVersion` y del SW).
- `BACKLOG.md`: cerrar «Service worker sin `skipWaiting`» y anotar «PDF tras un despliegue» (research R7).
- `DEPLOY.md`: la comprobación del 404 de `/assets/*` después de desplegar.

## Seguimiento de Complejidad

Sin violaciones que justificar.
