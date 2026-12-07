# Investigación: la versión nueva de la app espera (spec 101)

## R1 — Por qué la app queda en blanco hoy

- **Decisión**: la causa es `self.skipWaiting()` en el `install` de `frontend/src/sw.ts`. El service worker (SW) nuevo se activa
  al instante y, al activarse, `workbox-precaching` borra del precache las entradas que ya no están en su lista (los
  `/assets/*-<hash>.js` del build anterior). La página vieja sigue corriendo el JavaScript anterior; cuando importa un chunk
  a demanda (`React.lazy`, el PDF de la spec 050) el SW nuevo ya no lo tiene, lo pide a la red, Cloudflare Pages no lo tiene y,
  en modo SPA, responde `index.html` con 200: el `import()` falla con un error de tipo MIME y React no monta → blanco.
- **Justificación**: es el ciclo de vida documentado de Workbox (limpieza de entradas obsoletas en `activate`) y coincide con lo
  visto en bugfix/090.
- **Alternativas**: conservar los archivos viejos en Cloudflare (Pages no guarda builds anteriores en el mismo dominio) o
  precachear a mano sin limpiar (crecería sin fin): descartadas.

## R2 — Esperar y activar a petición

- **Decisión**:
  1. Quitar `skipWaiting()` del `install`. El SW nuevo queda en `waiting` mientras haya páginas controladas por el anterior.
  2. El SW escucha `message` con `{ type: 'SKIP_WAITING' }` y solo entonces llama `self.skipWaiting()`.
  3. Se conserva `clients.claim()` en `activate`: en la **primera instalación** no hay SW anterior, no hay espera y la página
     queda controlada de inmediato (spec 067 y la E2E `sin-conexion.spec.ts`, que espera `navigator.serviceWorker.controller`).
- **Justificación**: es el patrón estándar «prompt for update» de Workbox/vite-plugin-pwa, sin dependencias nuevas.
- **Alternativas**: `registerType: 'prompt'` con `virtual:pwa-register` y `workbox-window`: trae su propio aviso y su propio
  `onNeedRefresh`, que duplicaría la detección por `/version.json` de la spec 017 (que sigue siendo la fuente del aviso). Se
  usa `navigator.serviceWorker` directo, en un módulo pequeño y probado: descartada.

## R3 — Qué hace «Actualizar»

- **Decisión** (`frontend/src/shared/appVersion/activateUpdate.ts`, función pura con dependencias inyectables):
  1. Si no hay soporte de SW o no hay registro → recargar.
  2. Si no hay `registration.waiting`, pedir `registration.update()` y esperar a que aparezca uno instalado
     (`updatefound` → `installed`) como máximo **3 s** (`ACTIVATE_TIMEOUT_MS`).
  3. Con uno esperando: marcar «esta pestaña pidió actualizar», mandarle `SKIP_WAITING` y esperar `controllerchange` como
     máximo 3 s; al llegar (o al vencer el plazo) recargar **una vez**.
  4. Cualquier error → recargar.
- **Justificación**: FR-003/FR-004; nunca se queda colgado más de ~6 s en el peor caso y siempre termina en una recarga, como
  hoy. Recargar sin que el nuevo tome el control no es peligroso: el SW anterior responde las páginas **primero desde la red**
  (spec 067), así que la recarga trae el `index.html` nuevo y sus archivos de la red; el anterior no borra nada.
- **Alternativas**: recargar sin esperar `controllerchange` (podría recargar todavía bajo el SW viejo y repetir la espera en la
  siguiente apertura): descartada como camino normal, se queda solo como respaldo del plazo.

## R4 — Las otras pestañas (FR-006) y la primera instalación

- **Decisión**: al arrancar, la app guarda si la página **ya estaba controlada** (`navigator.serviceWorker.controller !== null`)
  y escucha `controllerchange` una sola vez por cambio:
  - si la página **no** estaba controlada (primera instalación + `clients.claim()`): no hace nada;
  - si esta pestaña pidió actualizar: recarga (ya confirmó perder lo escrito);
  - si no hay trabajo sin guardar (`hasUnsavedWork()` de la spec 017): recarga una vez;
  - si lo hay: no recarga y marca la versión nueva como detectada (`useNewVersion` muestra «Hay una versión nueva ·
    Actualizar» aunque `/version.json` todavía no se haya consultado).
  Un indicador en memoria evita una segunda recarga por el mismo cambio (sin ciclos).
- **Justificación**: sin la condición de «ya estaba controlada», la primera visita recargaría sola al reclamarla el SW.
- **Teléfono del hijo** (`/hijo/hoy`, sin `AppShell` ni aviso): la misma escucha, montada en el arranque común (`main.tsx`), así
  que recarga sola al cambiar de versión (no tiene formularios).
- **Alternativas**: `BroadcastChannel` entre pestañas: `controllerchange` ya llega a todas las páginas controladas; descartada.

## R5 — «No encontrado» para un archivo de la app que no existe (FR-008)

- **Decisión**: agregar `frontend/public/assets/404.html` (copiado tal cual a `dist/assets/404.html`). Según la documentación de
  Cloudflare Pages («Serving Pages»), un `404.html` en un subdirectorio aplica a todas las rutas sin archivo bajo ese
  subdirectorio, y la regla SPA (servir `index.html`) solo se apaga con un `404.html` **en la raíz**. Resultado: `/assets/x.js`
  inexistente → 404; `/familia`, `/hijo/hoy`, etc. → `index.html` con 200, como hoy.
- El archivo se excluye del precache (`globIgnores`) y de la lista de páginas del service worker; es HTML mínimo, sin scripts
  ni estilos externos (no choca con el CSP de `_headers`), con `noindex`.
- **Sitio público** (`site/`): es otro proyecto de Pages; no se toca.
- **Comprobación**: `vite preview` no imita a Pages; se comprueba con una prueba unitaria de que el archivo existe y se excluye
  del precache, y en DEV después del despliegue (`quickstart.md`).
- **Alternativas**: una regla en `_redirects` (Pages no documenta el estado 404 en `_redirects`); un Pages Function solo para
  `/assets/*` (cobra invocaciones y agrega código de servidor): descartadas.

## R6 — Cómo probar dos versiones

- **Decisión**: E2E nueva `frontend/e2e/actualizar-version.spec.ts`, solo contra el build (como `sin-conexion.spec.ts`):
  1. Abrir la app, esperar a que el SW controle la página.
  2. Interceptar con Playwright `/sw.js` para devolverlo con un comentario extra (bytes distintos = versión nueva) y
     `/version.json` con otra versión; pedir `registration.update()`.
  3. Comprobar: hay un SW en `waiting`, el controlador no cambió y los archivos del build abierto siguen en el precache
     (`caches.match` de un `/assets/*.js` del build da respuesta; la guardia de arranque no actuó: `sessionStorage` sin
     `peditrack.bootRecovery`).
  4. Tocar «Actualizar»: exactamente una navegación y el SW nuevo es el activo.
  5. Dos páginas en el mismo contexto: una con un formulario con datos y otra vacía; actualizar desde una tercera: la vacía
     recarga, la del formulario conserva lo escrito y muestra el aviso.
- Pruebas unitarias de `activateUpdate.ts` y de la escucha de `controllerchange` con un `navigator.serviceWorker` falso.
- **Alternativas**: dos builds reales servidos uno tras otro (lento y frágil en CI): descartada.

## R7 — Lo que se carga a demanda y el PDF

- **Hallazgo**: la app no tiene rutas con `React.lazy`. Solo hay dos `import()`: el lector de recetas (`tesseract.js`, en el
  precache: con esta spec sigue disponible para la página vieja) y la librería del PDF (`render-*.js`, `react-pdf*.js`), que la
  spec 050 dejó **fuera del precache** a propósito (~1.2 MB; exportar ya pide conexión).
- **Decisión**: el PDF no se agrega al precache. Desde una página abierta antes de un despliegue, «Generar PDF» puede pedir un
  archivo que ya no existe; con R5 la respuesta es un 404 limpio, el `import()` falla y la guardia de arranque (bugfix/090)
  recarga una vez la app con la versión nueva (el panel de exportar se cierra; no hay datos capturados que perder). Queda como
  límite conocido en `BACKLOG.md` («PDF tras un despliegue»), con la idea de mostrar en el panel «Hay una versión nueva» en lugar de recargar.
- **Alternativas**: precachear el PDF (1.2 MB más en cada instalación y cada versión, para todos, por un caso raro): descartada.
