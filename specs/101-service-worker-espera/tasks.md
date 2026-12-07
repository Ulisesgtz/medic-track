# Tareas: La versión nueva de la app espera a que la anterior se cierre

**Entrada**: documentos de diseño en `/specs/101-service-worker-espera/` (spec.md, plan.md, research.md, contracts/service-worker.md, quickstart.md)

**Pruebas**: obligatorias (Principio VI, cobertura > 90 %; ub-mode: TDD, prueba primero). Unitarias con Vitest desde `frontend/`;
E2E con `scripts/e2e-local.sh` contra el build (nunca probadas por primera vez en CI).

**Organización**: por historia de usuario. Todas las rutas son relativas a la raíz del repositorio.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: puede correr en paralelo (archivos distintos, sin dependencias pendientes)
- **[Historia]**: US1–US5 de spec.md

---

## Fase 1: Configuración

- [X] T001 Confirmar la línea base: desde `frontend/`, `npx vitest run src/shared/appVersion src/shared/offline/swRoutes` y `scripts/e2e-local.sh e2e/sin-conexion.spec.ts` pasan en `feature/101-service-worker-espera` antes de tocar código (anotar el resultado en el registro de ub-mode)

---

## Fase 2: Fundamental (bloquea las historias)

**Objetivo**: el SW entiende `SKIP_WAITING` y la app puede marcar una versión nueva como detectada desde fuera del hook.

- [X] T002 [P] Prueba primero en `frontend/src/shared/offline/swRoutes.test.ts`: `isSkipWaitingMessage(data)` es `true` solo para un objeto con `type === 'SKIP_WAITING'`; `false` para `null`, `undefined`, una cadena `'SKIP_WAITING'`, `{ type: 'OTHER' }` y `{}`
- [X] T003 Implementar `export function isSkipWaitingMessage(data: unknown): boolean` y `export const SKIP_WAITING = 'SKIP_WAITING'` en `frontend/src/shared/offline/swRoutes.ts` (depende de T002)
- [X] T004 [P] Prueba primero en `frontend/src/shared/appVersion/useNewVersion.test.tsx`: tras `markNewVersionDetected()` un `useNewVersion()` **ya montado** pasa a `true` sin consultar `/version.json`, y uno que se monta después empieza en `true`; `resetNewVersion()` lo vuelve a `false`
- [X] T005 Implementar `markNewVersionDetected()` en `frontend/src/shared/appVersion/useNewVersion.ts`: pone `detected = true` y avisa a los hooks montados (un conjunto de suscriptores en el módulo que cada `useNewVersion` agrega en su `useEffect` y quita al desmontar); sin cambiar `VERSION_CHECK_MS` ni la consulta a `/version.json` (depende de T004)

**Punto de control**: `npx vitest run src/shared/offline/swRoutes src/shared/appVersion/useNewVersion` en verde.

---

## Fase 3: Historia de Usuario 1 - Seguir usando la versión abierta sin que se rompa (P1) 🎯 MVP

**Objetivo**: una versión nueva queda esperando y no borra los archivos de la abierta.

**Prueba independiente**: E2E: con la página controlada, simular un `sw.js` nuevo → queda en `waiting`, el controlador no cambia y un `/assets/*.js` del build sigue en `caches.match`.

- [X] T006 [US1] Prueba primero: crear `frontend/e2e/actualizar-version.spec.ts` (solo contra el build, `test.use({ serviceWorkers: 'allow' })`, mismo arranque que `frontend/e2e/sin-conexion.spec.ts`: sesión sembrada, esperar `navigator.serviceWorker.controller`). Ayudante `publishNewVersion(page)`: `page.route('**/sw.js')` que devuelve el `sw.js` real con `\n// v2 <timestamp>` al final y `page.route('**/version.json')` con `{ "version": "e2e-nueva" }`, luego `registration.update()` en la página y esperar `registration.waiting !== null`. Caso US1: tras publicar, `registration.active.scriptURL` es el mismo controlador de antes, `registration.waiting` existe, `caches.match('<un /assets/*.js leído de performance.getEntriesByType("resource")>')` da respuesta y `sessionStorage.getItem('peditrack.bootRecovery')` es `null`; correr con `scripts/e2e-local.sh e2e/actualizar-version.spec.ts` y verlo **fallar** (hoy el SW nuevo se activa solo)
- [X] T007 [US1] En `frontend/src/sw.ts`: quitar `self.skipWaiting()` del listener `install` (quitar el listener entero), conservar `activate` → `event.waitUntil(self.clients.claim())`, y agregar `self.addEventListener('message', (event) => { if (isSkipWaitingMessage(event.data)) void self.skipWaiting() })` importando de `./shared/offline/swRoutes`; actualizar el comentario de cabecera (spec 101) (depende de T003, T006)
- [X] T008 [US1] Correr `scripts/e2e-local.sh e2e/actualizar-version.spec.ts e2e/sin-conexion.spec.ts e2e/recordatorios.spec.ts e2e/primer-uso.spec.ts`: el caso US1 pasa y las otras siguen verdes (primera instalación controlada al instante) (depende de T007)

**Punto de control**: US1 funciona; «Actualizar» todavía solo recarga (la versión nueva entra al cerrar la app).

---

## Fase 4: Historia de Usuario 2 - «Actualizar» cambia a la versión nueva (P1)

**Objetivo**: «Actualizar» activa la versión que espera y recarga una vez.

**Prueba independiente**: con un SW en `waiting`, tocar «Actualizar» → una sola navegación y `registration.active` es el nuevo.

- [X] T009 [P] [US2] Prueba primero en `frontend/src/shared/appVersion/activateUpdate.test.ts` con dependencias falsas (`getRegistration`, `reload`, `markRequestedUpdate`, `onControllerChange`, reloj falso de Vitest): (a) sin soporte de SW → `reload` una vez; (b) sin registro → `reload`; (c) con `waiting`: llama `markRequestedUpdate`, manda `{ type: 'SKIP_WAITING' }` al `waiting` y **no** recarga por su cuenta si llega `controllerchange` antes de `ACTIVATE_TIMEOUT_MS` (la recarga es de la escucha); (d) con `waiting` y sin `controllerchange` en 3000 ms → `reload` una vez; (e) sin `waiting`: llama `registration.update()` y, si un SW `installing` pasa a `installed` antes de 3000 ms, sigue como (c); si no, `reload`; (f) `getRegistration` o `update` lanzan → `reload`; (g) nunca más de una llamada a `reload` por invocación
- [X] T010 [US2] Implementar `frontend/src/shared/appVersion/activateUpdate.ts` según `contracts/service-worker.md` §2: `export const ACTIVATE_TIMEOUT_MS = 3000`, `export async function activateUpdate(deps?: Partial<ActivateDeps>): Promise<void>` que nunca lanza; dependencias por omisión: `navigator.serviceWorker?.getRegistration()`, `reloadApp` de `./reload`, `markRequestedUpdate` de `./controllerChange` (crear su firma vacía si T012 no está aún) (depende de T009)
- [X] T011 [US2] En `frontend/src/shared/appVersion/UpdateNotice.tsx`: «Actualizar» llama `guard.guardAction(() => void activateUpdate(), event)` en lugar de `reloadApp`; la confirmación «¿Actualizar ahora?» y el diseño no cambian. Ajustar `frontend/src/shared/appVersion/UpdateNotice.test.tsx` simulando `activateUpdate` (`vi.mock('./activateUpdate')`): sin datos se llama una vez; con datos primero el diálogo, «Seguir editando» no lo llama y «Actualizar» sí (depende de T010)
- [X] T012 [P] [US2] Prueba primero en `frontend/src/shared/appVersion/controllerChange.test.ts` con un `serviceWorker` falso (un `EventTarget` con `controller`), `reload` y `hasUnsavedWork` inyectados: (a) página sin controlador al arrancar + `controllerchange` → nada; (b) con controlador y `markRequestedUpdate()` → `reload` aunque `hasUnsavedWork()` sea `true`; (c) con controlador, sin datos → `reload` una vez; (d) dos `controllerchange` seguidos → una sola recarga; (e) la función devuelta quita la escucha; (f) sin `navigator.serviceWorker` → no lanza y devuelve una función
- [X] T013 [US2] Implementar `frontend/src/shared/appVersion/controllerChange.ts` según `contracts/service-worker.md` §3: `watchControllerChange(deps?)` (lee `controller` al instalarse) y `markRequestedUpdate()`; dependencias por omisión `navigator.serviceWorker`, `reloadApp`, `hasUnsavedWork` de `./unsavedWork`, `markNewVersionDetected` de `./useNewVersion` (depende de T005, T012)
- [X] T014 [US2] En `frontend/src/main.tsx`: llamar `watchControllerChange()` una vez antes de montar React (vale para la app y para `/hijo/hoy`), con un comentario que cite la spec 101 (depende de T013)
- [X] T015 [US2] Ampliar `frontend/e2e/actualizar-version.spec.ts`: (a) tras `publishNewVersion`, tocar «Actualizar» (390 y 1280 px) → contar `page.on('framenavigated')` del marco principal: exactamente 1; tras la recarga el aviso ya no está, `registration.waiting` es `null` y el nuevo SW es el activo; (b) primera visita en un contexto nuevo: la página queda controlada **sin** navegación extra (0 recargas tras `navigator.serviceWorker.ready`); correr con `scripts/e2e-local.sh` en Chromium y `E2E_PROJECT=webkit` (depende de T011, T014)

**Punto de control**: US1 y US2 pasan; la app ya no depende de `skipWaiting` al instalarse.

---

## Fase 5: Historia de Usuario 3 - Cerrar y volver a abrir trae la versión nueva (P2)

**Prueba independiente**: con un SW en `waiting`, cerrar todas las páginas y abrir una nueva → el `waiting` pasó a `active`.

- [X] T016 [US3] Caso en `frontend/e2e/actualizar-version.spec.ts`: tras `publishNewVersion`, cerrar la página (única del contexto), abrir otra en el mismo contexto a `/` y comprobar que `registration.waiting` es `null` y la app abre (texto del inicio visible) con `sessionStorage` sin `peditrack.bootRecovery`. Si el navegador de la prueba no activa al cerrar (comportamiento propio de Playwright/WebKit), documentarlo en el caso con `test.skip` por proyecto y anotarlo en `quickstart.md` como comprobación manual en DEV (depende de T015)

---

## Fase 6: Historia de Usuario 4 - Otras pestañas abiertas cuando una se actualiza (P2)

**Prueba independiente**: dos páginas en la versión anterior; actualizar desde una: la otra recarga sola si no tiene datos o conserva lo escrito y muestra el aviso si los tiene.

- [X] T017 [US4] Caso en `frontend/e2e/actualizar-version.spec.ts`: tres páginas del mismo contexto controladas; página B en «Nueva consulta» con el doctor escrito (formulario con datos), página C en el inicio; publicar desde A y tocar «Actualizar» en A: C hace exactamente una navegación; B no navega, conserva el texto del doctor y muestra «Hay una versión nueva»; en B, «Actualizar» pide «¿Actualizar ahora?» (390 y 1280 px; Chromium y WebKit) (depende de T015)

---

## Fase 7: Historia de Usuario 5 - Un archivo de la app que no existe da «no encontrado» (P3)

**Prueba independiente**: en DEV, `/assets/no-existe.js` → 404; `/familia` → la app.

- [X] T018 [P] [US5] Prueba primero en `frontend/src/shared/appVersion/notFoundPage.test.ts` (lee archivos con `node:fs`): `frontend/public/assets/404.html` existe, tiene `<meta name="robots" content="noindex">`, no contiene `<script` ni `http` (sin recursos externos), y `frontend/vite.config.ts` incluye `'assets/404.html'` en `globIgnores`
- [X] T019 [US5] Crear `frontend/public/assets/404.html` (HTML mínimo en español: título «No encontrado — PediTrack», un párrafo «Este archivo no existe.», estilos en línea mínimos o ninguno) y agregar `'assets/404.html'` a `injectManifest.globIgnores` en `frontend/vite.config.ts` con un comentario (spec 101: el 404 de Cloudflare Pages para `/assets/*`, research R5) (depende de T018)
- [X] T020 [US5] Comprobar el build: `cd frontend && npm run build` deja `dist/assets/404.html` y el `dist/sw.js` no lo lista en su manifiesto (`grep -c "assets/404.html" dist/sw.js` = 0); el caso del 404 en Cloudflare se comprueba en DEV (quickstart, paso 1–2) (depende de T019)

---

## Fase Final: Pulido y documentación

- [X] T021 [P] Cobertura: `cd frontend && npx vitest run --coverage` sobre todo el frontend ≥ 90 % y `activateUpdate.ts`, `controllerChange.ts`, `swRoutes.ts` y `useNewVersion.ts` al 100 % de líneas; ub-mode: `crapper` (CRAP < 10 por función), `dryer` y `mutator` sobre `src/shared/appVersion` y `src/shared/offline/swRoutes.ts` desde la raíz del repo (`C:\Users\spink\tools\ub\.venv\Scripts\`)
- [X] T022 [P] `frontend/CLAUDE.md`: en el mapa de `shared/appVersion` y del service worker, la espera, `activateUpdate`, `watchControllerChange`, `markNewVersionDetected`, el mensaje `SKIP_WAITING` y `public/assets/404.html`
- [X] T023 [P] `CLAUDE.md` (raíz): entrada de `specs/101-service-worker-espera/` en «Current features», con el resumen del plan y el límite del PDF
- [X] T024 [P] `BACKLOG.md`: quitar «Service worker sin `skipWaiting`» de «Operación y calidad» (hecho en la spec 101) y agregar «PDF tras un despliegue» (research R7: mostrar «Hay una versión nueva» en el panel de exportar en lugar de que la guardia recargue)
- [X] T025 [P] `DEPLOY.md`: tras desplegar el frontend, comprobar que `https://dev.pedi-track.com/assets/no-existe.js` responde 404 y `/familia` abre la app (quickstart, DEV pasos 1–2)
- [X] T026 Suite completa antes del push final: `cd frontend && npx vitest run --coverage` y `scripts/e2e-local.sh` (todas las E2E, Chromium) más `E2E_PROJECT=webkit scripts/e2e-local.sh e2e/actualizar-version.spec.ts e2e/sin-conexion.spec.ts`; marcar las tareas `[X]` en este archivo

---

## Dependencias y Orden de Ejecución

- **Fase 1 → Fase 2 → US1 (Fase 3)**: US1 cambia el SW y es la base de todo.
- **US2 (Fase 4)** depende de US1 (necesita un SW en `waiting`) y de T005.
- **US3 y US4** dependen de US2 (usan el ayudante y la escucha de `controllerchange`); pueden ir en cualquier orden.
- **US5 (Fase 7)** es independiente de US1–US4: puede hacerse en cualquier momento después de la Fase 1.
- **Pulido** al final.

### Dentro de cada historia

Prueba primero (debe fallar) → implementación → la prueba pasa → commit pequeño y push de la rama.

## Ejemplos de Paralelización

```text
Fase 2: T002 (swRoutes.test) y T004 (useNewVersion.test) a la vez.
Fase 4: T009 (activateUpdate.test) y T012 (controllerChange.test) a la vez.
En cualquier momento: T018–T019 (404 de assets).
Pulido: T022, T023, T024, T025 a la vez.
```

## Estrategia de Implementación

1. **MVP**: Fases 1–4 (US1 + US2): sin `skipWaiting` al instalarse y «Actualizar» que activa la nueva. Esto ya quita la causa del blanco.
2. US3 y US4: comprobar cerrar y abrir y las otras pestañas.
3. US5: el 404 de `/assets/*` (independiente).
4. Pulido, documentación y PR a `develop`.

Total: 26 tareas — Configuración 1, Fundamental 4, US1 3, US2 7, US3 1, US4 1, US5 3, Pulido 6.
