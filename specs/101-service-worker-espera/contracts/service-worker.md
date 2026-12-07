# Contrato: página ↔ service worker y hospedaje (spec 101)

Sin cambios en el API. Tres interfaces internas del frontend y una del hospedaje.

## 1. Ciclo de vida del service worker (`frontend/src/sw.ts`)

| Evento | Antes | Después |
|---|---|---|
| `install` | `self.skipWaiting()` | **nada**: el SW nuevo queda en `waiting` si hay un SW anterior controlando páginas |
| `activate` | `clients.claim()` | igual (`clients.claim()`): la primera instalación controla la página al instante |
| `message` `{ type: 'SKIP_WAITING' }` | — | `self.skipWaiting()` si `isSkipWaitingMessage(event.data)` (`shared/offline/swRoutes.ts`, probado: `sw.ts` está fuera de la cobertura por ser solo cableado); cualquier otro mensaje se ignora |
| `push`, `notificationclick` | sin cambios | sin cambios |

El mensaje solo viene de páginas del mismo origen (lo garantiza el navegador); no lleva datos.

## 2. Activar la versión nueva (`frontend/src/shared/appVersion/activateUpdate.ts`)

```ts
export const ACTIVATE_TIMEOUT_MS = 3000
/** «Actualizar» (spec 017): hace que la versión que espera tome el control y recarga UNA vez. Nunca lanza. */
export async function activateUpdate(deps?: Partial<ActivateDeps>): Promise<void>
```

- Sin `navigator.serviceWorker` o sin registro → `reloadApp()`.
- Sin `waiting`: `registration.update()` y espera a un SW `installed` ≤ `ACTIVATE_TIMEOUT_MS`; si no llega → `reloadApp()`.
- Con `waiting`: `markRequestedUpdate()`, `waiting.postMessage({ type: 'SKIP_WAITING' })`, espera `controllerchange`
  ≤ `ACTIVATE_TIMEOUT_MS`; luego `reloadApp()` exactamente una vez (la llama la escucha de §3 o el plazo, lo que ocurra
  primero).
- Cualquier excepción → `reloadApp()`.

`UpdateNotice` pasa de `guard.guardAction(reloadApp, …)` a `guard.guardAction(() => void activateUpdate(), …)`; la confirmación
de la spec 017 no cambia.

## 3. Escucha de cambio de versión (`frontend/src/shared/appVersion/controllerChange.ts`)

```ts
/** Se instala una vez al arrancar (main.tsx), antes de montar React. Devuelve la función para quitarla (pruebas). */
export function watchControllerChange(deps?: Partial<WatchDeps>): () => void
export function markRequestedUpdate(): void
```

Al llegar `controllerchange`:

| Situación | Acción |
|---|---|
| la página no tenía controlador al arrancar (primera instalación) | nada |
| ya se recargó por este cambio | nada (sin ciclos) |
| esta pestaña pidió actualizar (`markRequestedUpdate`) | `reloadApp()` |
| `hasUnsavedWork()` es falso | `reloadApp()` |
| `hasUnsavedWork()` es verdadero | no recarga; `markNewVersionDetected()` → `useNewVersion()` devuelve `true` y se ve el aviso |

`useNewVersion.ts` gana `markNewVersionDetected()` (pone `detected = true` y avisa a los hooks montados).

## 4. Hospedaje: archivo de la app que no existe

| Petición (Cloudflare Pages, proyecto de la app) | Antes | Después |
|---|---|---|
| `GET /assets/<no existe>.js` | 200 `index.html` | **404** con `assets/404.html` |
| `GET /familia`, `/hijo/hoy`, `/toma`, cualquier ruta de la app | 200 `index.html` | igual |
| `GET /assets/<existe>.js` | 200 | igual |

`frontend/public/assets/404.html`: HTML estático mínimo, sin scripts ni recursos externos, `<meta name="robots" content="noindex">`;
excluido del precache (`globIgnores: [..., 'assets/404.html']`).
