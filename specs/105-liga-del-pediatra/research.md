# Investigación: Liga de solo lectura para el pediatra

Fase 0 de `/speckit-plan`. Cada decisión cita el código que reutiliza (mapa de `Explore`, 2026-12-09).

## R1. El identificador de la liga

- **Decisión**: 32 bytes de `crypto/rand` en base64url; en la base solo su SHA-256. Se reutilizan `NewToken`, `Hash` y
  `ParseToken` de `backend/internal/childdevice/token.go`, **movidos** a un paquete pequeño `internal/securetoken`
  (`childdevice` pasa a llamarlo; mismo comportamiento, sus pruebas siguen pasando). `ParseToken` rechaza la forma
  inválida sin tocar la base.
- **Por qué**: es el mismo problema que la liga del hijo (spec 047), ya probado; moverlo evita el duplicado que marcaría
  `dryer` y el acoplamiento de `doctorlink` con `childdevice`.
- **Alternativas**: importar `childdevice` desde el paquete nuevo (acopla dos funciones sin relación); un JWT firmado (no
  se puede cortar al instante sin consultar la base, y la spec exige que el corte surta efecto en la siguiente petición).

## R2. Forma de la liga y cómo viaja el identificador

- **Decisión**: la liga es `https://<app>/medico#<token>`. El identificador va en el **fragmento**: el navegador no lo
  manda a Cloudflare Pages, no queda en sus registros ni en el `Referer`. La página lee `location.hash` y llama
  `POST /doctor-links/view` con `{ "token": "…" }` **en el cuerpo**. El fragmento se conserva para que recargar funcione.
- **Por qué**: es el patrón de `/hijo#<token>` (spec 047, `parentApi.ts:100`); cumple «nada en direcciones» de punta a
  punta, incluido el API (la ruta no lleva el token).
- **Alternativas**: `/medico/<token>` (el token quedaría en registros de Pages y del API); `GET` con el token en la
  consulta (mismo problema, y cachéable).

## R3. Una sola respuesta con la vista completa

- **Decisión**: `POST /doctor-links/view` devuelve en una respuesta el hijo (nombre, apellido, fecha de nacimiento), la
  vigencia de la liga, la hora de la consulta y **solo** las secciones elegidas. Cabeceras `Cache-Control: no-store` y
  `Referrer-Policy: no-referrer`. Nada se guarda en el servidor como copia: cada petición lee los datos al día.
- **Lectores reutilizados** (sin cambiar su comportamiento):
  - Consultas: `consultation.SearchAfterPlan` (todas las del hijo, la más reciente primero) + `ListWithoutPhoto(ids)` en
    lote (`export_batch.go`), igual que el PDF (`historyexport/service.go:160`). La vista **no** manda tomas ni quién
    marcó (FR-012): el DTO del médico se arma aparte y solo toma fecha, doctor, síntomas, notas, medicamentos con su
    indicación y si se finalizó.
  - Ficha: `childrecord.Repository.Get`.
  - Cartilla: `vaccination.Repository.List` **sin** `WithPhotos`.
  - Crecimiento: `growth.Repository.List` (las medidas; no `Service.Chart`).
- **Por qué**: un viaje, sin estado en el cliente; el DTO propio asegura que ninguna sección no elegida ni campo extra
  viaje (SC-004), y la prueba lo compara campo por campo.
- **Alternativas**: un endpoint por sección (más superficie pública y más peticiones contra el límite).

## R4. Crecimiento: lista, sin gráfica

- **Decisión**: la sección «Crecimiento» muestra la **lista** de medidas (fecha, peso, talla y lo demás registrado). La
  gráfica con curvas de referencia queda en el BACKLOG.
- **Por qué**: FR-015 la deja como opcional; la gráfica arrastra el permiso de la OMS (`WHO_GROWTH_REFERENCE_ENABLED`) y
  un componente que hoy vive dentro de la sesión. Principio V.
- **Alternativas**: reutilizar la gráfica de la spec 065 en la vista pública (más código público y un caso más del
  permiso de la OMS).

## R5. Plan y estado de la cuenta en cada apertura

- **Decisión**: crear una liga llama `consultation.RequirePaid(ctx, childID, "doctor_link")` → 422
  `freemium_consultation_limit_exceeded` con `reason: "doctor_link"` (nuevo motivo junto a `pdf_export`). Abrir la liga
  revisa, en la misma consulta que busca la liga, que no esté cortada ni vencida, que el hijo no esté oculto
  (`childhidden.NotHiddenChildSQL`), que la cuenta dueña no esté en eliminación (spec 070) y que el plan de la familia
  sea de pago; si cualquiera falla, la respuesta es la misma.
- **Por qué**: «el servidor decide el plan»; FR-024/025 salen solos: al volver a pago la liga abre de nuevo porque no se
  marcó nada, solo se revisa al abrir.
- **Alternativas**: cortar las ligas al bajar a gratis (rompe FR-025 y obliga a tocar el flujo de cobros de la spec 045).

## R6. Respuesta neutra y registros

- **Decisión**: toda falla de `view` (forma inválida, no existe, cortada, vencida, hijo oculto, cuenta en eliminación,
  sin plan) responde **404** `{"error":"link_unavailable"}` con `WriteJSONErrorUnlogged` (como la 401 de
  `RequireChildDevice`): no llena `error_logs` con intentos y nunca registra el cuerpo. Errores 5xx sí se registran por el
  `Responder`, pero el `endpoint` es el patrón de chi (`httpx/json.go:149`) y el cuerpo no se guarda.
- **Por qué**: FR-018 (no revelar la causa) y FR-022.
- **Alternativas**: 410 para vencidas y 404 para inexistentes (revela que la liga existió).

## R7. Límite de peticiones

- **Decisión**: `POST /doctor-links/view` detrás del limitador **estricto** existente (`RATE_LIMIT_STRICT_PER_MINUTE`,
  20 por minuto por IP, `ratelimit.Middleware`), como `/child-device/redeem`. Las rutas de administración usan el
  general, como el resto.
- **Por qué**: SC-006 (frenar antes de 100 intentos); 32 bytes aleatorios hacen inútil adivinar. Un médico que recarga
  no llega a 20 por minuto.
- **Alternativas**: un limitador por liga (no frena a quien prueba identificadores distintos).

## R8. Última apertura sin identificar al médico

- **Decisión**: cada apertura válida hace `UPDATE … SET last_opened_at = now()` en la misma transacción de lectura. No se
  guarda IP, navegador ni conteo de aperturas.
- **Por qué**: FR-021; lo que la familia necesita es «¿ya la abrió?».
- **Alternativas**: una tabla de aperturas (datos de un tercero sin necesidad).

## R9. Hijo unido, oculto o cuenta purgada

- **Decisión**: `doctor_links.child_id` con `ON DELETE CASCADE`. Al unir hijos (spec 074), el hijo de origen se borra
  (`childmerge/repository.go:491`) y sus ligas con él: **no** se mueven al destino como las del teléfono del hijo (la
  familia dio la liga para un hijo; tras la unión crea otra). La purga de la spec 070 borra los hijos y por cascada las
  ligas; se agrega `doctor_links` a la lista explícita de `accountdeletion/purge.go` si esa lista exige nombrar cada tabla.
  Un hijo oculto (`hidden_at`) no abre (R5).
- **Por qué**: casos límite de la spec; borrar es más simple y seguro que mover.
- **Alternativas**: moverlas al hijo destino (la familia no esperaría que una liga de «Mateo duplicado» mostrara otro
  historial).

## R10. Quién puede crear, ver y cortar

- **Decisión**: las tres rutas de administración van anidadas en el hijo con `fullChild`
  (`authmw.RequireAccess(…, access.Full, d.Access.OnChild)`): solo Tutores. El Cuidador (`Mark`) recibe 403 y el teléfono
  del hijo no tiene credencial para estas rutas (su grupo `/child-device/*` es aparte).
- **Por qué**: supuesto confirmado por el dueño (2026-12-09); guardas existentes, ninguna nueva.

## R11. Tope de 5 y vigencias

- **Decisión**: crear corre en una transacción con `SELECT … FOR UPDATE` sobre la fila del hijo; cuenta ligas no
  cortadas y no vencidas; si hay 5 → 409 `doctor_link_limit`. Vigencias cerradas `24h|7d|30d` → `expires_at` calculado en
  el servidor. Secciones de una lista cerrada `consultations|record|vaccinations|growth`, al menos una, sin repetidas
  (CHECK en la base y validación en el handler → 400).
- **Por qué**: igual que `MaxLinksPerChild` de la spec 047.

## R12. La página del médico en el frontend

- **Decisión**: ruta pública `/medico` en `frontend/src/App.tsx`, fuera de `RequireSession` (como `/hijo`). Feature
  `frontend/src/features/doctorLink/` con dos partes: `manage/` (dentro de la sesión, fila «Liga para el médico» en
  `MoreRows` de `ChildDetailParts.tsx`, pantalla `/children/:childId/liga-medico`) y `viewer/` (pública). Diseños de
  teléfono y web separados con `useIsDesktop`. El viewer:
  - agrega `<meta name="robots" content="noindex, nofollow">` y `<meta name="referrer" content="no-referrer">` al montar;
  - `frontend/public/_headers` suma para `/medico`: `X-Robots-Tag: noindex, nofollow` y `Referrer-Policy: no-referrer`;
  - su clave de consulta (`doctor-link-view`) **no** entra en `PERSISTED_ROOTS` y la petición usa `cache: "no-store"`;
  - no carga recursos de terceros (las fuentes ya son propias de la app);
  - hoja de impresión: oculta controles y muestra la fecha y hora de la consulta.
- **Por qué**: FR-019 y FR-026; reutiliza el patrón de `/hijo`.

## R13. Textos y Principio I

- **Decisión**: textos en `features/doctorLink/doctorLinkText.ts` y una prueba `doctorLinkText.test.ts` con la lista de
  palabras prohibidas (como `recordText.test.ts`). La vista no usa colores de estado: todo en `ink` y neutros del sistema
  visual.

## R14. Aviso de privacidad

- **Decisión**: un párrafo nuevo en `legal/aviso-de-privacidad.md` y en los términos (FR-023): la familia puede compartir
  datos de salud del menor con un tercero mediante una liga temporal; decide qué y por cuánto tiempo; puede cortarla. La
  revisión del abogado sigue pendiente del dueño (ya listada en `LANZAMIENTO.md`).
