# Investigación: «Tomada» al tocar el aviso

Mapa del código leído el 2026-11-30 (rama `feature/085-tomada-desde-el-aviso`).

## R1. Cómo llega hoy el aviso y qué trae

- El backend arma el aviso en `backend/internal/reminder/service.go` (`buildPayload`, ~363-409; struct `Payload` en `model.go:78-96`):
  `doseId`, `kind` (`detailed`/`generic`), `scheduledAt`, `medication`, `child`, `consultationId` o `routineId` + `source`
  (`supplement`/`activity`/`appointment`), `scope: "child"` para el teléfono del hijo y `actionToken`. Las citas no llevan
  `doseId` ni token.
- El token (`internal/reminder/actiontoken.go`) firma `doseID.deviceID.expires` con HMAC, dura 24 h, y al canjearlo la cuenta (o
  el teléfono del hijo) sale de `reminder_devices` (`repository.go` `MarkTakenByAction`, 201-252: teléfono del hijo, dosis con
  nivel Mark, consulta propia, suplemento del hijo, rutina personal). Ya marcada → 204 sin cambios; sin acceso → 403.
- `POST /reminders/actions/taken` es público con el límite estricto (`router.go:170`, 20/min por dirección).
- El service worker (`frontend/src/sw.ts:78-95`) tiene el payload completo en `event.notification.data`; con la acción «taken»
  llama `markTaken`; con un toque al cuerpo llama `focusOrOpen(targetUrl(payload))`. No hay postMessage, BroadcastChannel ni
  IndexedDB en ese camino. No hay prueba de `sw.ts`.
- No existe un GET de una dosis por id; la página no tiene forma de saber el estado de una toma sin sesión.

## R2. Pasar el aviso a la página sin ponerlo en la dirección

**Decisión**: al tocar el cuerpo, el service worker guarda el payload en un caché propio (`Cache Storage`, nombre
`peditrack-notice`, llave `/__aviso/<id aleatorio>`) y abre `/toma#<id>`. La página lee esa entrada con la API de cachés
(mismo origen), la **borra** y trabaja con ella.

**Por qué**: el fragmento `#` no viaja al servidor y el id aleatorio no dice nada (FR-007); no hay carrera entre abrir la ventana
y mandarle un mensaje (postMessage a una ventana que todavía carga se pierde); la API de cachés existe en el SW y en la página en
iOS 16.4+, que es el mínimo de Web Push en iPhone.

**Alternativas descartadas**: el payload en la dirección (datos de salud y el token en el historial); `postMessage` (se pierde si
la ventana es nueva); IndexedDB (funciona, pero es más código que un caché para guardar un solo JSON).

Las entradas viejas se limpian: la página borra la suya al leerla y el SW borra las de más de 24 h cada vez que guarda una.

## R3. Leer el estado de la toma

**Decisión**: endpoint nuevo `POST /reminders/actions/status` (público, límite estricto, el token en el cuerpo) que valida el
token igual que `taken` y devuelve solo el estado: `status` (los cinco de la spec 013/016), `kind`, `scheduledAt` y, si está
marcada, `takenBy {name, at}` con el nombre de pila (spec 032). Nunca el medicamento ni el hijo (spec, Supuestos).

**Por qué**: con o sin sesión (teléfono del hijo, sesión cerrada) la página necesita saber si ofrecer «Tomada» (FR-004). Reusar
el token evita un permiso nuevo y no abre nada que el aviso no abriera ya: solo dice el estado de esa toma a quien recibió su
aviso. POST porque el token no va en la dirección.

**Alternativas descartadas**: pedir el detalle de la consulta o la rutina con la sesión (no sirve al teléfono del hijo ni sin
sesión, y trae todo el detalle para una sola toma); un GET con el token en la dirección (queda en registros).

## R4. Marcar desde la pantalla

**Decisión**: la pantalla usa el mismo `POST /reminders/actions/taken` con el token. Se cambia su respuesta de `204` a `200` con
el mismo cuerpo que `status` (el estado ya marcado), para confirmar «Marcada a las 08:02» o «Ya está marcada · por Luis, 08:01»
sin otra petición. El service worker solo mira `ok`, así que no le afecta (FR-006).

El autor es el del aviso: la cuenta del dispositivo o el teléfono del hijo, como hoy. Después de marcar, la página invalida las
consultas de TanStack (`consultation`, `overview`, `routines`, `routine`, `child-device`) para que el resto de las pantallas lo
muestre al volver (FR-003).

## R5. Tomas canceladas y otros estados

La lectura no confirmó que `MarkTakenByAction` rechace una toma **cancelada** (tratamiento finalizado, spec 016) ni una cubierta
por un recorrido (spec 020). **Decisión**: el canje revisa el estado derivado igual que el PATCH del detalle y responde
`409 dose_not_markable` si la toma está cancelada; la pantalla muestra «Esta toma ya no está disponible.». Una toma «sin
registrar» sí se puede marcar (spec 013), así que se ofrece «Tomada».

## R6. Aviso vencido y sin conexión

- Token vencido o inválido → `403 invalid_action_token` (como hoy, sin registrar en `error_logs`). La pantalla dice «Este aviso ya
  venció.» y ofrece «Abrir PediTrack». **Simplificación** respecto al caso límite de la spec («si hay sesión, marca con la sesión»):
  no se marca con la sesión desde esta pantalla, porque no se sabe a qué pantalla pertenece la toma sin pedir todo el detalle; el
  padre usa «Ver detalle». Se ajusta la spec.
- Sin conexión: la página va por el `fetch` instalado (`installConnectivity`), que rechaza con `OfflineError`; se muestra
  `MARK_NEEDS_CONNECTION` (spec 067) y no se pinta la marca.

## R7. Datos con sesión

**Decisión**: la pantalla muestra solo lo que trae el aviso (con detalle: medicamento e hijo; genérico: solo la hora), aunque haya
sesión. **Simplificación** respecto a FR-002 («o la persona tiene sesión»): pedir el nombre con la sesión obliga a un endpoint más
y no cambia la acción. Se ajusta la spec.

## R8. Pruebas

- Go: token válido/vencido/ajeno en `status`; `taken` devuelve el estado; cancelada → 409; teléfono del hijo; límite estricto.
- Vitest: la página con cada estado y sin conexión; la función pura del SW que decide qué guardar y qué abrir (`openNotice`), con
  cachés y clientes inyectados.
- E2E (`toma-desde-el-aviso.spec.ts`, 390 y 1280 px): no se puede simular un push en Playwright; la prueba siembra una toma y un
  dispositivo con SQL, firma el token con `REMINDER_ACTION_SECRET` del entorno de E2E, escribe la entrada en `peditrack-notice`
  desde la página y abre `/toma#<id>`. Cubre marcar, «ya marcada por otra persona», cancelada y axe.
- Prueba del dueño en un iPhone real (SC-004).
