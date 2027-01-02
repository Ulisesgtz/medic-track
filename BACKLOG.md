# PediTrack — Backlog

Ideas y tareas futuras ya decididas conceptualmente pero explícitamente fuera de alcance de la
funcionalidad donde se originaron. No es un roadmap priorizado — es una lista de "no olvidar esto"
para no perder decisiones que ya se tomaron en conversación pero que aún no tienen su propia
`specs/NNN-.../spec.md`.

Cuando se decida trabajar en un ítem, se le corre `/speckit-specify` como a cualquier feature nueva
y se elimina (o se marca) aquí.

## Pendientes de decisión (preguntas abiertas al usuario)

Decisiones que solo el dueño puede tomar. No se construye nada de esto hasta que se responda. Reunidas aquí el 2026-11-27
desde el resto del BACKLOG (antes estaban repartidas en sus secciones). El primer punto que hubo aquí, editar consultas, se
hizo en la spec 051.

La excepción de `cmd/api` en el gate de cobertura de CI se resolvió el 2026-12-08: **queda fuera siempre** (decisión del
dueño; es solo el armado del API y no se le escribe prueba de wiring).

### Diseño

- **Calendario: inicio y fin visibles** — **hecho en `specs/104-calendario-inicio-fin/`** con el Turno 2 del diseño (2026-12-08). Texto original: (anotado 2026-09-30, a pedido del usuario: la fecha de inicio y la de fin marcadas con el color de cada medicamento) — la spec 022 (rebranding con el diseño de Claude Design) los quitó de la vista porque el «Turno 1» del diseño no los trae; siguen en el nombre accesible del día. **Decidido el 2026-12-08: sí se hace.** Falta un segundo turno del diseño en Claude Design (móvil y web) que los dibuje (p. ej. pastilla del día con el color del medicamento y la etiqueta «Inicio»/«Fin»); con el mock, su propia spec.

### Aprobar desviaciones de los mocks — aprobadas el 2026-12-08

El dueño probó en DEV y aprobó todas las desviaciones que quedaban: suplementos, próxima cita y rutinas personales
(spec 033), suplementos y actividades (035), Familia (032), unir hijos (074) y directorio de doctores (099; su desviación 1
se decidió aparte: errores en rojo, ver «Spec 103»).

## Lanzamiento a producción (pendiente, anotado 2026-11-29)

Lo que falta para salir a producción, reunido el 2026-11-29. La revisión final (seguridad, `govulncheck` y `axe` en las E2E)
se hace aparte en `bugfix/083-revision-antes-de-lanzar`; todo lo de aquí queda pendiente.

**Código**
- ~~**Migraciones automáticas**~~ — **hecho** el 2026-12-02 en `feature/091-migraciones-automaticas` (`specs/091-migraciones-automaticas/`):
  el API aplica sus migraciones al arrancar (candado, una transacción por migración, registro con huella, línea base de DEV
  reconocida sin ejecutarla, se niega a arrancar si una falla) y el job «Migraciones» del CI avisa en el PR que agrega una.
  **Pendiente del dueño**: correr `go run ./cmd/migrate status` contra DEV antes del primer merge (`DEPLOY.md`, «Antes de pasar a producción»).
- **Rotar las llaves de DEV** que se mostraron en un chat (Postgres, `CLERK_SECRET_KEY`, `VAPID_*`, `REMINDER_ACTION_SECRET`,
  `OPS_API_KEY`); las de producción se generan nuevas. **También (2026-12-02)**: el token de R2 de `peditrack-photos-dev`
  (`PHOTOS_R2_*`) y la llave de las fotos (`PHOTO_AGE_IDENTITIES`): token nuevo y borrar el viejo; llave nueva al inicio,
  `go run ./cmd/photos rekey --apply` y retirar la vieja (`RESPALDOS.md`, «Rotar la llave de las fotos»).
- ~~**`LANZAMIENTO.md`**~~ — **hecho** el 2026-12-04 (`feature/098-lista-lanzamiento`): la lista ordenada con casillas, del DEV a producción, con las 8 decisiones abiertas al inicio y los documentos que quedaron desactualizados al final. Desde ahora lo que falta para lanzar se marca ahí.
- **De la revisión de seguridad (bugfix/083), pendientes**: confirmar en Railway de producción `TRUSTED_PROXY_HOPS` según si el
  API pasa por Cloudflare (con un salto de más o de menos, `X-Forwarded-For` deja evadir el límite de peticiones),
  `CLERK_AUTHORIZED_PARTIES`, `MERCADOPAGO_WEBHOOK_SECRET` y que `SWAGGER_ENABLED` no esté en `true`; y decidir
  si el permiso de «Tomada» del aviso (24 h) debe servir una sola vez.

**Configuración del dueño** (pasos en `DEPLOY.md`, «Qué falta para producción» y «Sitio público y producción»)
- Railway de producción: proyecto aparte con su Postgres, `FRONTEND_ORIGIN`, `CLERK_AUTHORIZED_PARTIES`,
  `PAYMENTS_WEBHOOK_URL` y claves VAPID nuevas.
- Clerk de producción (`pk_live_`/`sk_live_`) con Google OAuth propio para `app.pedi-track.com`.
- Mercado Pago: el webhook de producción.
- Respaldos: en DEV la comprobación semanal, la restauración de prueba (`RESTAURAR-PRUEBA.local.md`, solo en el equipo del
  dueño), `BACKUPS_ENABLED=true` y borrar la base `peditrack-backups`; luego producción con `BACKUP_ENV=prod` (`RESPALDOS.md`).
- Fotos en R2 (spec 084), en DEV: «Run now» de `backup` con «fotos: N copiadas» y una restauración de prueba
  (`restore-photos`). **Las fotos viejas de DEV no se mudan** (decisión del dueño, 2026-12-02: nadie las usaba; siguen en la
  base y se sirven igual); antes de quitar las columnas `photo` habrá que mudarlas o vaciarlas en DEV. En producción: bucket
  `peditrack-photos`, dos tokens, una llave propia y las variables del API y de `backup` (pasos 1 a 4 de `RESPALDOS.md`).
- Probar en el iPhone, en DEV: el #114 (los campos ya no hacen zoom ni la página queda cortada tras guardar una consulta).
- Sitio y dominio: Pages `peditrack-site`, `app.pedi-track.com`, DNS y la regla de `www`, Better Stack y Search Console.
- Merge `develop → master` (es lo que despliega).

**Legal**
- ~~Actualizar el aviso de privacidad con lo que dejaron pendiente las specs 046, 047, 058, 067, 069 (R2), 070, 072 y 082~~
  **hecho en el borrador** (2026-12-28, junto con términos y «Privacidad y seguridad»: specs 001–107).
- La app debe enlazar y pedir aceptar los términos y el aviso, con consentimiento expreso para datos de salud (spec propia).
- Completar los corchetes `[ ]` de `legal/*.md` y la revisión del abogado (`legal/estado.json`).
- Verificación de exención de COFEPRIS y registro de marca en el IMPI (ver «Producto / Legal»).
- ~~Aprobar las desviaciones de los mocks~~ — **hecho** el 2026-12-08.

## Próximo a trabajar (decidido 2026-09-28)

El usuario va a empezar con estos. Propuesta de agrupación en specs: **A** (síntomas y notas, independiente — hecho) y **B**
(seguimiento del tratamiento: B1–B6, que comparten el estado de cada toma y la pantalla de la consulta). Ninguno tiene
mock todavía: cada pantalla necesita su diseño móvil y web antes de construirse (regla de `CLAUDE.md`). Todo respeta el
Principio I: la app registra lo que el padre hace y lo que el médico indicó; nunca sugiere, diagnostica ni decide dosis.

### A. Síntomas seleccionables y "Notas previas a la consulta" — hecho

Entregado en `specs/012-sintomas-notas-consulta/` (PR #10, mergeado a `develop` el 2026-09-29), con el catálogo de 23
síntomas, la relación usuario / hijo / síntoma y el cambio de "Desde" a "Primera toma". Pendiente de decidir, sin
cambio: si se agrega "Otro" con texto libre (hoy: para eso están las notas).

### B. Seguimiento del tratamiento (detalle de la consulta)

- **B1. Tomas por momento del día** — hecho en `specs/015-tomas-por-momento-del-dia/`.
- **B2. Toma "sin registrar" automática** — hecho en `specs/013-tomas-sin-registrar/` (cambia a la siguiente toma de su
  medicamento; la última, a su hora + la frecuencia).
- **B3. Barra de progreso por medicamento** — hecho en `specs/014-progreso-tomas/`.
- **B4. Calendario del tratamiento** — hecho en `specs/019-calendario-tratamiento/` (texto original: **un solo calendario** por consulta (no uno por medicamento) con el rango de
  cada medicamento de inicio a fin, **un color por medicamento** con su leyenda. Colores nuevos en `design-tokens.md`:
  distinguibles entre sí, contraste ≥ 3:1 contra el fondo, sin rojo (no hay alerta médica) y sin el ámbar, que ya
  significa "pendiente de marcar". Al tocar un día se ven las tomas de ese día.
- **B5. Fecha de fin cuando hay tomas sin registrar** — hecho en `specs/020-recorrer-tratamiento/` con la opción (b): botón «Recorrer tratamiento», el número de tomas se propone y el padre puede cambiarlo (queda registrado como manual). Texto original: el pedido es que la fecha de fin se recorra sola. **Choca con el
  Principio I**: recorrer el tratamiento es decidir reponer las tomas perdidas, y eso lo indica el médico (en algunos
  medicamentos se reponen y en otros no). Opciones a decidir: (a) la fecha de fin no se mueve y el calendario marca los
  días con tomas sin registrar; (b) un botón "Recorrer tratamiento" que el padre usa si su médico se lo indicó, que
  agrega las tomas al final y queda registrado quién lo decidió. Recomendación: (b), nunca automático.
- **Quitar «Tomas de hoy» del detalle de la consulta** — hecho en `specs/023-calendario-selector-de-dia/` (opción b: el calendario elige el día y cada tarjeta de medicamento muestra sus tomas).
- **Convertir una consulta «solo registro» en una con tomas** (anotado 2026-10-01) — la spec 024 la deja fija al crearla (consultas inmutables, spec 004); si hace falta, sería una acción explícita del padre que pida la hora de inicio y genere las tomas desde ahí.
- **Subir literales a `@theme`** — hecho en `feature/028-colores-a-theme` (refactor sin cambio visual; ver `design-tokens.md`, «Colores de apoyo»). Queda aparte, si se quiere: unificar los **radios** de campo (16/12/14 px según el mock), que sí es una decisión visual.
- **Decisiones de diseño del calendario** — decididas el 2026-10-02 y hechas en `feature/027-marca-de-hoy`: (1) hoy lleva un aro fino de tinta mientras se elige otro día; (2) `med-1` = `action` se deja igual; (3) desviación 12: «sin registrar» se queda punteado. Si los probadores piden otra cosa (p. ej. números dentro de los puntos por el daltonismo, ΔE ≈ 8 entre los tres primeros), se abre una revisión del diseño.
- **B6. "Finalizar tratamiento"** — hecho en `specs/016-finalizar-tratamiento/`.
- Depende de: B2 define el estado de las tomas que usan B3, B4, B5 y B6; B6 afecta a los recordatorios (spec 011: una
  toma cancelada no se avisa).

## La app instalada: actualizar datos y versión — hecho en `specs/017-actualizar-datos-y-version/` (anotado 2026-09-29)

- **Jalar hacia abajo para actualizar** — la PWA instalada en la pantalla de inicio se abre sin la barra del navegador y
  pierde su gesto de "jalar para actualizar" (en iPhone no hay forma de activarlo; Android Chrome también lo quita en apps
  instaladas). Hoy los datos se vuelven a pedir solos al regresar a la app (TanStack Query, al recuperar el foco), pero no
  hay forma de pedirlos a mano. Propuesta: gesto propio **solo en el diseño móvil**, una vez en `AppShell` para todas las
  pantallas con sesión (home, detalle del hijo, detalle de consulta): al jalar estando hasta arriba aparece un indicador y
  al soltar se vuelven a pedir los datos (invalidar las consultas de TanStack), **sin recargar la página** — así no se
  pierde lo capturado (p. ej. la foto ya elegida en "Nueva consulta"). Sin librería (unas 60 líneas con eventos táctiles);
  respetar `prefers-reduced-motion` y no interferir con el rebote de iOS.
- **Aviso de versión nueva** — al publicar una versión, quien tiene la app instalada sigue con la anterior hasta cerrarla
  y abrirla de nuevo, y "jalar para actualizar" no lo resolvería (trae datos, no código). Propuesta: detectar que hay una
  versión nueva (el service worker de la spec 011 se actualiza, o un archivo de versión que se compara al volver a la
  app) y mostrar un aviso discreto "Hay una versión nueva · Actualizar" que recarga; nunca recargar solo si hay un
  formulario con datos. Relacionado: la compatibilidad de la API entre versiones (spec 012 aceptó el campo viejo
  `symptoms` por esto).

## Prioridad alta

- **Selector de lugar integrado en la cita (Google Places)** (anotado 2026-10-13, spec 044): hoy la cita lleva un campo «Lugar», un enlace «Buscar en Google Maps» (sin llave, solo manda el texto si el padre lo toca) y un campo para pegar la liga de «Compartir». Elegir el lugar dentro de la app con autocompletado y mapa requiere la API de Google Places (llave de Google Cloud con cobro por uso, scripts de Google en la PWA, ajustar la CSP de `frontend/public/_headers` y avisar en el aviso de privacidad que lo que se teclea va a Google). Spec aparte si el dueño lo quiere. (El traslape de fecha y hora de «Próxima cita» en el móvil quedó **resuelto en la spec 044**: apilados.)

- **Homologar todas las pantallas a los mocks** — hecho en `specs/007-homologar-pantallas-a-mocks/`
  (rama `feature/007-homologar-pantallas-a-mocks`); las desviaciones que quedan están listadas en su spec.
  Pendiente de esa spec: las pantallas que aún no tienen mock (planes `/planes`, estados vacíos y de error).

## Backend

- **Resumen del día de todos los hijos en una sola respuesta** (spec 055, anotado 2026-11-01) — el inicio rediseñado pide, por
  hijo, su resumen (`/children/{id}/overview`) y sus actividades (`/children/{id}/routines?kind=activity`): las mismas dos
  peticiones por hijo que ya hacía. Si el E2E con 10 hijos (SC-003) o el uso real muestran que tarda, hacer
  `GET /accounts/me/today` que arme el día de todos los hijos y el personal, con las reglas de acceso de cada hijo
  (`seesChild`, familias, Cuidador) y su tabla de pruebas de acceso.
- **Consultas anteriores sin hora de inicio** — desde 2026-09-20 "Primera toma" (antes "Desde") es obligatoria, pero las consultas guardadas
  antes (p. ej. la del Dr. Erick Rojas) tienen medicamentos sin `start_time`, sin tomas y sin tratamiento activo, y como
  las consultas son inmutables no se pueden completar. Si hace falta, permitir agregar la hora solo cuando falte (excepción
  a la inmutabilidad, endpoint nuevo, spec propia y un diseño que los mocks no tienen).


- **Errores de procesos en segundo plano en `error_logs`** — hecho en `specs/018-errores-procesos-segundo-plano/` (anotado 2026-09-29) — hoy `error_logs` solo guarda las
  respuestas HTTP 4xx/5xx (spec 002, vía `httpx.Responder`). Lo que falla en el proceso de recordatorios (spec 011: el
  ticker de 30 s, una toma que no se pudo preparar, un aviso que no se pudo entregar) solo se imprime en la consola del
  servidor (`log.Printf` en `internal/reminder/scheduler.go` y `service.go`). Propuesta: registrarlo también en
  `error_logs` con su propio "endpoint" (p. ej. `job:reminders`), cuenta cuando se conozca y sin el `endpoint` del
  dispositivo, las claves ni el token (nunca en logs, spec 011). Decidir si un 404/410 del servicio de avisos (dispositivo
  dado de baja, algo normal) cuenta como error o no.
- **Revisión automática de Swagger en CI** — **ya estaba hecho** (verificado 2026-09-30): el paso «Verify Swagger docs are up to date» del job de backend de `.github/workflows/ci.yml` (desde la spec 011) regenera la documentación y falla si hay diferencias, con el comando para regenerarla. Lo que sigue describe la propuesta original (anotado 2026-09-29) — nada verifica que `backend/internal/docs/` esté al día
  con los handlers; depende de correr `swag init` a mano después de cada cambio. Propuesta: un paso en el job de backend
  de `.github/workflows/ci.yml` que regenere la documentación y falle si hay diferencias (`swag init … && git diff
  --exit-code backend/internal/docs`), con un mensaje que diga el comando para regenerarla.
- **Consulta/listado del log de errores** — hecho en `specs/021-consulta-y-retencion-error-logs/` (`GET /ops/error-logs` y `/summary` con una clave de operación). Texto original: endpoint o interfaz para leer las entradas de
  `error_logs` (creado por `specs/002-registro-log-errores/`). Esa funcionalidad excluyó
  explícitamente la lectura (FR-007) — solo implementa el registro (escritura).
- **Digest semanal de errores por correo** — **hecho en `specs/039-digest-semanal-errores/`** (Resend, `soporte@pedi-track.com`, lunes 08:00 hora de Ciudad de México). Texto original: job programado que junte las entradas de `error_logs`
  de los últimos 7 días y las envíe por email. Depende de: la consulta/listado de arriba, elegir un
  proveedor de envío de correo (aún no decidido/configurado en el proyecto), y decidir quién lo
  recibe. Ver `specs/002-registro-log-errores/` (FR-008) y memoria de sesión
  `peditrack-error-logging-plan.md`.
- **Política de retención/purga de `error_logs`** — hecho en `specs/021-consulta-y-retencion-error-logs/` (depuración diaria, 90 días por omisión, mínimo 7). Texto original: hoy la tabla crece indefinidamente
  (`specs/002-registro-log-errores/spec.md`, Aclaraciones sesión 2026-09-16). Revisar cuando haya
  visibilidad real de volumen.
- **Almacenamiento de fotos de recetas en object storage** — `specs/004-detalle-consulta-hijo/`
  guarda la foto de la receta como `bytea` directamente en Postgres (ver research.md), por
  simplicidad y porque no hay infraestructura de archivos decidida todavía. Revisar migrar a un
  object storage (S3/GCS) si el volumen de fotos crece lo suficiente para justificarlo.
  **Hecho en la spec 084** (bucket de R2 cifrado; quedan por quitar las columnas `photo`, ver «Quitar las columnas `photo`»).

## Producto / Feature futura

- **Conexión MCP (un asistente de IA consulta PediTrack)** (pregunta del dueño, 2026-12-03; **después del lanzamiento**, por SDD) — un servidor MCP de PediTrack para que el padre conecte su cuenta desde Claude u otro asistente y pregunte «¿qué tomas le faltan hoy a Mateo?» o «¿cuándo es su próxima cita?». Idea de cómo:
  - **Servidor MCP remoto dentro del backend de Go** (transporte Streamable HTTP, p. ej. `/mcp`), sobre los mismos servicios y las mismas reglas de `internal/access` (un Cuidador ve y marca; nadie ve a un hijo ajeno).
  - **OAuth con pantalla de consentimiento** (lo pide la especificación de MCP): qué podrá ver el asistente, revocable desde la app. Confirmar en el plan cómo lo da Clerk.
  - **Primero solo lectura** (hijos, tomas de hoy, tratamientos, citas, cartilla); acciones como marcar una toma, después y con confirmación. **Sin fotos.** Plan completo, límite de peticiones y registro de qué se consultó y cuándo.
  - **Decisiones pendientes antes de la spec**: (1) Principio II — los datos de salud de un menor salen hacia el proveedor de IA que elija el padre: aviso de privacidad y consentimiento muy claros (mismo criterio que el OCR en la nube); (2) Principio I — PediTrack no interpreta, pero el asistente sí puede: las herramientas devuelven solo datos y su descripción dice que no son consejo médico; (3) revisión legal (LFPDPPP, datos sensibles de menores) con el abogado.

- ~~**El titular (padre o madre) con sus propias consultas y actividades, como los hijos**~~ — **hecho** en la spec 058 (`specs/058-consultas-del-titular/`): perfil `/yo`, privado por omisión con interruptor para los Tutores, plan completo, historial y PDF. Quedó fuera:
  - **«+ Agregar cita» propia sin consulta en el frontend**: el API ya la tiene (`POST /accounts/{id}/appointments`); el perfil muestra la próxima cita propia pero no hay pantalla para crear una suelta ni una lista de citas propias (las de sus consultas sí, desde el detalle de la consulta).
  - **Aviso de privacidad (documento legal)**: decir que la app guarda datos de salud del adulto y cómo los comparte; paso del dueño antes de lanzar.
- ~~**Editar y eliminar suplementos y actividades**~~ — **hecho** en la spec 060 (`specs/060-eliminar-suplementos-actividades/`, decidido 2026-11-04): se elimina de verdad **solo si ninguna toma está marcada** (con marcas se finaliza y su historial queda), lo hacen la dueña y un Tutor (lo personal, solo su dueña) en cualquier plan, con confirmación neutral; se borran también sus tomas y avisos. Editar ya existía (spec 033).
- ~~**Botiquín de la casa**~~ (pedido del dueño, 2026-11-06) — **hecho** en la spec 062 (`specs/062-botiquin/`): un botiquín de toda la familia, del plan completo, con foto de la caja de la que se leen nombre, concentración y caducidad (en el teléfono; spec 113); la caducidad es solo un dato. **Queda para después**: que la cantidad baje sola al marcar tomas de una consulta, avisos por caducidad y varios botiquines (la casa de los abuelos).
  - ~~**Nombre leído de la foto de la caja** (2026-11-26): mostrar 3 o 4 palabras grandes leídas para que el padre toque el nombre~~ — **cerrado** por la spec 113 (`specs/113-tocar-dato-en-foto-botiquin/`): el padre señala el dato sobre la foto. **Sigue abierto**: evaluar una lista oficial de medicamentos de México (registros sanitarios de COFEPRIS: fuente, licencia y cómo mantenerla) para comparar contra ella lo leído, siempre en el teléfono; y comprobar la lectura con cajas nuevas (con 10 cajas salió 7 de 10, justo en la meta).
- **Las consultas solo se editan, nunca se borran** (decisión del dueño, 2026-11-02) — la edición ya existe (spec 051); una consulta completa **no** se elimina. Solo se puede quitar un medicamento sin tomas marcadas al editar (spec 051).
- **Un hijo registrado dos veces al unirse a una familia** (pedido del dueño, 2026-11-17) — **hecho en
  `specs/074-unir-hijo-duplicado/`** (2026-11-18; decididos: reglas a–g, unir irreversible con resumen y descarga,
  «usar solo lo de la familia» oculta sin borrar, mock de Claude Design). Texto original: hoy (spec 032) quien acepta
  una invitación conserva su cuenta y sus hijos y ve los de la familia **junto** a los suyos: si los dos padres
  registraron al mismo niño, queda **duplicado** (dos registros que no se mezclan; lo anotado en la copia propia solo lo
  ve quien la anotó) y no hay forma de juntarlos ni de borrar uno (borrar un hijo está pendiente, spec 070).
  **Idea del dueño**: al aceptar la invitación, si la persona tiene hijos propios, una pantalla «¿Cómo quieres seguir?»
  con tres caminos: (1) **usar solo lo de la familia** (los hijos, suplementos, actividades de quien invita); (2)
  **conservar ambas** con el aviso de que el niño puede quedar duplicado; (3) **unir** al hijo propio con el de la
  familia cuando se parezcan (mismo nombre, o nombre y apellidos), de modo que lo propio quede dentro del de la familia
  y la copia propia deje de mostrarse.
  **Ajustes propuestos al revisarla** (a decidir en su spec): (a) **unir, no sobrescribir**: se **mueven** las
  consultas, tomas marcadas, vacunas, medidas, suplementos y actividades al hijo de la familia, sin borrar nada de
  ninguno de los dos (conservando «por Ana»); (b) el parecido del nombre **solo sugiere**: la persona elige qué hijo es
  cuál (gemelos, nombres repetidos) y, si difiere la fecha de nacimiento, el sexo o el peso, elige cuál queda; (c) antes
  de unir, un **resumen** de lo que se mueve («3 consultas, 12 vacunas, 2 medidas») y la advertencia de que **pasa a la
  familia de quien invita**: si después sale de la familia, no se lleva copia (regla de la spec 032), con la oferta de
  descargar sus datos antes (spec 070); (d) en el camino (1) lo propio **no se borra**: se oculta y se puede volver a
  mostrar, o se descarga (Principio IV, LFPDPPP); (e) la misma acción «Unir con un hijo de la familia» también **después**,
  desde «Familia», no solo al aceptar; (f) solo quien puede todo en los dos hijos (la dueña de la copia propia y un
  Tutor de la familia de pago) puede unir; un Cuidador no; (g) recordatorios y tomas no deben duplicarse ni perderse al
  mover (la primera marca gana); (h) decidir si es irreversible o tiene unos días para deshacerse.
- ~~**Editar los datos del hijo**~~ (pedido del dueño, 2026-11-09) — **hecho** en la spec 064 (`specs/064-editar-datos-hijo/`): «Editar datos» en «Lo demás» del detalle del hijo corrige nombre, apellido, fecha de nacimiento, talla y peso; la talla y el peso en cualquier plan, el nombre y la fecha **solo con el plan completo** (reemplaza la FR-006a de la spec 001); lo hacen la dueña y un Tutor de familia de pago; una fecha de nacimiento posterior a medidas o vacunas ya anotadas se rechaza y dice cuáles; al cambiar talla o peso se ofrece «Anotarlo también como medida de hoy». **Queda para después**: borrar un hijo (sigue sin poderse), un historial de los valores anteriores y editar los datos de la persona titular.

- La pantalla de detalle de hijo (consultas médicas, recetas, medicamentos, horarios de toma y
  síntomas) fue implementada en `specs/004-detalle-consulta-hijo/` — este ítem ya no está pendiente.
- ~~**Modo oscuro de la app**~~ — **hecho** en la spec 107 (`specs/107-modo-oscuro/`): tema Claro/Oscuro/del sistema en «Mi cuenta» → «Apariencia», guardado en el aparato. **Queda para después**: sincronizar la elección con la cuenta (hoy es por aparato), modo oscuro del sitio público `site/` y del PDF, y un mock de Claude Design de la tarjeta «Apariencia» si se quiere.
- **"Sin receta" en el listado de consultas** — el mock muestra una consulta "Control de peso · sin receta". La
  interfaz ya lo dice cuando una consulta tiene 0 medicamentos (`specs/006-resumen-detalle-hijo/`), pero la spec
  004 exige al menos un medicamento (FR-015) y la foto de la receta (FR-004), así que hoy ese estado no se
  alcanza. Si el producto decide permitir consultas sin receta (control de peso, revisión), hay que relajar esas
  dos reglas en el backend y en el formulario.
- **Pantalla de planes de pago** — **hecha en `specs/034-planes-y-modales/`** (`/planes` con Gratis y Plan completo, MX$499 al año, botón en estado «Pronto»; el modal de límite con comparación; aviso compacto en Suplementos, Mis suplementos y Familia). **Queda con el cobro**: el botón «Contratar plan completo» activo, el plan **vencido** (P4: aviso «Tu plan completo terminó el…» y «Renovar»), «Vigente hasta el…» y las pantallas de estado del pago (E1 «Pago en proceso», E2 «Plan activo», E3 «No se pudo cobrar»), todo ya diseñado en `specs/034-planes-y-modales/referencia/planes-decisiones.md` y que necesita la suscripción en el backend; y el aviso compacto del **Historial** (A2).
- **Qué incluye el plan de pago (premium)** — **decidido el 2026-10-05** con el dueño del producto; **falta construirlo**, en el
  orden de «Orden sugerido» al final. Hoy `paid` solo sube el tope de hijos de 1 a 10 (spec 029) y se da a mano con SQL; no
  hay cobro. Lo único abierto es la pregunta legal y lo de Clerk (abajo).
  - **Gratis y pago**
    - **Gratis:** 1 hijo y **una consulta con tratamiento activo a la vez** («activo» se deriva de las tomas, sin juicio
      médico: tiene una toma por delante y no se finalizó). Al terminar, o al finalizarlo (spec 016), puede registrar la
      siguiente. **Lo anterior siempre lo ve** (lista por fecha) y los recordatorios del tratamiento activo siguen. No puede
      guardar consultas previas «solo registro».
    - **Pago:** varias consultas activas a la vez, consultas previas «solo registro» (spec 024), búsqueda y filtros, compartir,
      hasta 10 hijos y los extras de abajo.
      (Actualizado 2026-12-09: la **liga de solo lectura para el pediatra** ya existe y **crearla** es del plan completo; ver
      `specs/105-liga-del-pediatra/`. Listar y cortar ligas siguen en cualquier plan.)
    - **Regla técnica:** la revisa el **servidor** al crear la consulta, nunca solo el cliente. En gratis, con un tratamiento
      activo (o con `recordOnly`) responde 422 con un mensaje neutro («Tu plan incluye un tratamiento activo a la vez. Puedes
      finalizar el actual o ver los planes») y el aviso de planes. **Nunca** impide ver ni marcar tomas, y una cuenta que
      baja de pago a gratis **no pierde ni oculta nada** de lo ya registrado.
  - **Compartir con la pareja y con quien cuida**
    - **Una suscripción por familia:** cuando paga una persona, **todas las que invita quedan incluidas** según su rol, sin
      pagar. Quien paga es la cuenta dueña de los hijos.
    - **Roles:** *Tutor* (esposo/esposa: mismo acceso que quien paga; agrega hijos y consultas, marca tomas, invita),
      *Cuidador* (abuela, niñera: ve y marca tomas; no agrega ni invita) e *Hijo/hija* (**10 años o más y con el
      consentimiento de un tutor**: ve **su** tratamiento, recibe sus avisos y **marca sus propias tomas**, también desde el
      aviso con «Tomada»; no agrega ni invita ni ve a sus hermanos). En permisos hay dos niveles: *completo* (Tutor) y *ver y
      marcar* (Cuidador e Hijo).
    - **Invitación:** por correo o liga de un solo uso que vence (7 días). La persona crea su cuenta (Clerk) o entra a la
      suya, ve **qué va a poder ver** y acepta; el tutor ve «Pendiente / Aceptada». Máximo de personas por familia (p. ej. 4).
      Texto nuevo en el aviso «Antes de empezar» (subir `CurrentDisclaimerVersion`): compartir = otra persona ve datos
      médicos del menor.
    - **Lo que más vale es no dar dos veces la misma dosis:** lo que marca uno aparece ya marcado en el teléfono del otro
      (las pantallas se actualizan cada 60 s) con **quién la marcó** («por Ana, 08:05» / «por Luis»; solo registra, Principio
      I). Un recordatorio no debe llegar a quien ya vio la toma marcada. El tutor puede desmarcar lo que marcó el hijo.
    - **Si quien paga cancela:** los invitados quedan en **solo lectura, sin poder agregar nada** (nadie pierde lo ya
      registrado). Para volver a usar la app con normalidad, el invitado **pide su desvinculación** y después solo puede
      **unirse a otra familia con plan de pago** (o ser invitado de nuevo por quien reactive el plan).
    - **Desvincular — decidido: lo pide solo el invitado, nunca al revés.** Un tutor **no puede quitarle el acceso a otro
      tutor** (separación, custodia): el que quiere salir es quien lo solicita. La única forma de «cortar» a alguien es que
      el que paga cancele el plan, y entonces queda en solo lectura. **Confirmado el 2026-10-05:** (a) este «no se puede
      quitar» vale entre **Tutores**; un *Cuidador* o un *Hijo* sí los puede quitar cualquier Tutor (si no, no se podría
      despedir a una niñera); (b) la desvinculación se hace **al momento**, sin que nadie la apruebe (si el que paga tuviera
      que aceptarla, tendría control indirecto); (c) **qué se lleva** quien sale: nada de la familia
      (los datos son de la cuenta dueña), con un aviso y la opción de **exportar antes**; (d) en solo lectura **sigue
      pudiendo marcar tomas** (es seguridad, no «agregar», y la cuenta gratis también marca).
    - **Pregunta legal pendiente** (antes de lanzarlo): que un tutor no pueda quitar al otro, y que el que paga siga viendo
      a un ex-tutor con acceso de lectura, hay que confirmarlo con alguien legal (LFPDPPP, datos de salud de menores,
      derechos del titular y de la patria potestad). El rol *Hijo* también: confirmar con Clerk si admite cuentas de menores
      de 13 años; si no, el hijo entra con un acceso del tutor (liga o PIN en su dispositivo) en vez de cuenta propia.
    - **Impacto técnico (grande, su propia spec):** hoy todo cuelga de una cuenta (`children.account_id`; `ownership` =
      «mi `clerk_user_id` es el de la cuenta dueña»). Hace falta una tabla de membresías (`child_members`: hijo, cuenta,
      rol, quién invitó, estado, fecha) y que `internal/ownership` y los `RequireOwner` de `internal/server` pregunten «¿tengo
      acceso a este hijo, con qué rol?». Los recordatorios cambian: `ClaimDueDoses` y `doses.reminder_sent_at` son **por
      toma** y deben ser **por toma y por persona** (cada una con su dispositivo y su `reminderDetail`). Hay que agregar
      `taken_by` a las tomas y los roles de solo lectura/de marcar a las rutas de escritura.
  - **Historial con búsqueda y filtros (pago)** — pantalla «Historial» por hijo (o de todos): búsqueda de texto (doctor,
    medicamento, notas) y filtros por **rango de fechas**, **doctor**, **síntoma** (catálogo de la spec 012), **medicamento**
    y «con tratamiento / solo registro». Es solo lectura sobre datos que ya existen: un endpoint con filtros (índice por
    `child_id, consult_date`) y una pantalla. **Nunca** sugiere ni compara («esto parece…»): solo encuentra (Principio I).
  - **Otras ideas del plan de pago (aprobadas para ir priorizando, no todas a la vez):** ~~**exportar el historial a PDF** para
    el pediatra (con los filtros)~~ **hecho (`specs/050-exportar-historial-pdf/`, 2026-10-31)**, ~~**liga de solo lectura para el pediatra**~~ **hecho (`specs/105-liga-del-pediatra/`, 2026-12-09)** (temporal, revocable, sin cuenta; se solapa con
    el Plan Consultorio), ~~**curvas de crecimiento OMS**~~ **hecho (`specs/063-curvas-crecimiento/`, 2026-11-08; falta el permiso escrito de la OMS para prender sus curvas en producción —`WHO_GROWTH_REFERENCE_ENABLED`—; quedan para después: la gráfica en el PDF, el perímetro cefálico y la gráfica del titular)**,
    **cartilla de vacunas** y **recordatorio de citas** (fecha de la próxima consulta), **varios dispositivos por persona**
    y **resumen semanal** de tomas por correo (cuando haya proveedor).
  - **Cobro con Mercado Pago — hecho en `specs/045-cobro-mercado-pago/`** (suscripción anual con la tarjeta en la página de Mercado Pago, aviso firmado idempotente, gracia de 7 días, cancelar, `plan_source`, proveedor falso para las E2E). **Falta**: el spike contra Mercado Pago de prueba y la prueba manual en DEV (pasos del dueño, `DEPLOY.md`), y los pasos legales antes del primer cobro real. **Futuro**: facturación (CFDI) con un contador, reembolsos desde la app (hoy por correo), Openpay / SPEI / meses sin intereses, planes mensuales, un cobro para la persona invitada que quiera su propio plan. El texto de abajo es el de la decisión original:
    (a) **Suscripciones** de Mercado Pago (cobro recurrente con tarjeta) o un **pago anual único** con aviso de renovación
    (más simple; se podría empezar así); el precio principal es **anual** (MX$399–499, ver `peditrack-monetization.md`);
    (b) un **webhook público** en el backend que Mercado Pago llama al cambiar un pago (se valida su firma, idempotente,
    por el `Responder` como todo endpoint; sin sesión de Clerk, como `POST /reminders/actions/taken`); (c) el plan deja de
    ser un simple `free`/`paid` y se **deriva de una suscripción**: tabla `subscriptions` (cuenta que paga, estado,
    `provider_id`, vigencia `renews_at`, **periodo de gracia** si falla un cobro); (d) la pantalla `/planes` (hoy un aviso
    «Estamos preparando los planes») y el **aviso de privacidad y términos** actualizados; (e) la cuenta de Mercado Pago
    como vendedor y, con un contador, **facturación** (CFDI) para quien la pida; (f) las llaves de Mercado Pago son
    secretos: solo en variables de Railway, nunca en el repositorio. En una PWA no aplica la tienda de Apple/Google.
  - **Correo del dominio:** hace falta (`contacto@`/`soporte@`) para la cuenta de Mercado Pago, recibos y soporte; **hecho el 2026-10-11**: el DNS de `pedi-track.com` pasó a Cloudflare
    y **Cloudflare Email Routing** reenvía `contacto@` y `soporte@` a un Gmail (gratis; es solo un reenviador: no hay buzón propio). Se contesta desde
    esas direcciones con «Enviar correo como» de Gmail (contraseña de aplicación de Google). Ver `DEPLOY.md`, «Correo del dominio».
  - **Orden sugerido:** 1) ~~**reglas del plan gratis**~~ **hecho (`specs/030-reglas-plan-gratis/`)**: una consulta activa a la vez y sin «solo registro»,
    con el historial siempre visible; se prueba en DEV dando `paid`/`free` a los probadores;
    2) ~~**búsqueda y filtros** del historial (pago)~~ **hecho (`specs/031-historial-busqueda-filtros/`)**: un Historial por hijo; el de todos los hijos queda como futuro; 3) ~~**compartir**~~ **Entrega 1 hecha (`specs/032-compartir-con-familia/`): Tutores** — invitar por liga, aceptar con el correo verificado, «por Ana» en cada toma, recordatorios por persona, salir/quitar, solo lectura sin plan. **Quedan: Cuidador (Entrega 2, `tasks.md` fase 9), Hijo (Entrega 3, antes hay que confirmar lo legal de menores y si Clerk admite menores de 13), el correo saliente al invitar (hoy se copia la liga a mano; falta proveedor de correo) y el PDF/exportar al salir de la familia (hoy solo el aviso)**; 4) **cobro con Mercado
    Pago + `/planes`** (necesario antes de abrirlo al público); 5) los extras (~~PDF~~ hecho en la spec 050, ~~liga del pediatra~~ hecha en la spec 105, curvas OMS,
    vacunas/citas, resumen semanal).
- **Patrocinios contextuales (publicidad sin perfilar al usuario)** — decidido en conversación 2026-09-22, no construir aún.
  Matiza (no revoca) la regla "sin anuncios" de `peditrack-monetization.md`: se permite mostrar patrocinios genéricos,
  siempre que ningún dato médico o del niño se use para elegirlos ni se comparta con el anunciante.
  - **Mecanismo**: catálogo propio servido por el backend de PediTrack (tabla `sponsorships`: anunciante, imagen, texto,
    liga, categoría, vigencia), rotación simple por posición de pantalla — nada de SDKs de ad-tech de terceros (Google
    AdSense, Meta Audience Network, etc.), nada de cookies/IDs de publicidad de terceros, ninguna impresión vinculada
    al `accountId` (a lo mucho una métrica agregada por posición).
  - **Dónde**: una tarjeta en el home (tras el listado de hijos) y/o en `/planes`. Nunca dentro de la ficha de
    consulta/receta ni cerca de la foto de la receta. Siempre etiquetado "Contenido patrocinado", visualmente distinto
    del resto de la UI.
  - **Categorías permitidas**: seguros de gastos médicos para niños, guarderías, papelería/juguetes educativos, higiene
    infantil (pañales, etc.), servicios de vacunación/pediatría (se solapa con el Plan Consultorio B2B2C).
  - **Categorías prohibidas, no negociables**: medicamentos y suplementos, **fórmula/sustitutos de leche materna**
    (Código Internacional de la OMS + regulación mexicana), alcohol/tabaco, y cualquier anuncio que sugiera diagnóstico
    o tratamiento (choca con Principio I de la constitución).
  - **Proceso de negocio (venta directa, no programática)**: prospección uno-a-uno a marcas de esas categorías,
    tarifa fija pactada (por periodo o por volumen garantizado de impresiones, no puja), orden de inserción/contrato
    corto con las exclusiones por escrito, revisión manual de cada creatividad antes de publicarla, reporte agregado
    de impresiones (sin datos de usuario) al anunciante. A la escala actual esto es un canal secundario, no la fuente
    principal de ingreso (esa sigue siendo el Plan Familia anual y el Plan Consultorio B2B2C). Alternativa más
    escalable si hace falta bajar el esfuerzo de ventas: formulario de autoservicio con pago (Stripe) para negocios
    chicos/locales, con la misma revisión manual de creatividad.
  - **Mensaje a ajustar**: el pitch de privacidad ("tus datos jamás se comparten") sigue siendo cierto bajo este
    esquema, pero conviene matizarlo a algo como "no vendemos ni compartimos tu información; los patrocinios que veas
    no usan tus datos médicos" para que no choque con el banner de aviso al crear la cuenta.

## Despliegue

- **Entorno DEV fijo para que otras personas prueben** — **hecho el 2026-10-05**: `https://dev.pedi-track.com` (Cloudflare Pages) + `https://api-dev.pedi-track.com` (Railway + Postgres), rama `develop`, DNS en HostGator; guía en `DEPLOY.md` y para quien prueba en `PROBAR.md`. Pendiente de cerrarlo bien: rotar las llaves que se mostraron en un chat (Postgres, `CLERK_SECRET_KEY`, `VAPID_*`, `REMINDER_ACTION_SECRET`, `OPS_API_KEY`) antes de invitar a más gente, y decidir el correo `@pedi-track.com` (proveedor y registros MX).
- **Dónde correr el backend y la base de datos** — **decidido 2026-09-28: Railway** (Go + Postgres juntos,
  ~5–20 USD/mes; conecta el repo de GitHub y despliega solo). Primero un entorno de pruebas con subdominios
  (`api.pedi-track.com` en Railway, `app.pedi-track.com` en Cloudflare Pages, CNAME en HostGator, llaves de desarrollo
  de Clerk): guía en `DEPLOY.md`. Lo que sigue pendiente para producción está al final de esa guía. **Por ahora (2026-09-28) las pruebas en el teléfono
  van por un túnel HTTPS temporal a la PC** (`DEPLOY.md`, "Prueba con túnel"); el entorno en Railway se monta cuando el
  ambiente esté listo para una instancia DEV desplegada. Se había comparado contra:
  Render (~13 USD/mes, cobra disco de Postgres por GB — relevante porque las fotos de receta se guardan como
  `bytea` directo en Postgres, ver más abajo), Fly.io (desde ~2 USD, sin región en México), un VPS propio
  (Hetzner/DigitalOcean, ~5–12 USD pero con mantenimiento manual), y AWS (App Runner/ECS + RDS — tendría sentido
  solo si se termina usando Cognito para el login, para quedar todo en una cuenta).
- **Recordatorios push (spec 011)**: el proceso del backend tiene que estar encendido siempre (el envío corre dentro del API cada 30 s), así que el hosting no puede ser de los que duermen sin tráfico; configurar ahí `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` y `REMINDER_ACTION_SECRET` (las de producción, distintas de las locales). El frontend debe servirse por HTTPS (los avisos no funcionan sin él) y el service worker desde la raíz del dominio.
- **Frontend (el PWA)**: **Cloudflare Pages** — gratis, sirve el PWA con su service worker. **Actualizado 2026-11-24
  (spec 080): en producción la app vive en `app.pedi-track.com` y `pedi-track.com` es el sitio público** (proyecto
  `peditrack-site`, carpeta `site/`); los pasos de configuración (Pages, Railway, Clerk, Mercado Pago, Better Stack, DNS)
  están en `DEPLOY.md`, «Sitio público y producción». La app no cambia de código: su dirección sale de variables.
  Alternativas equivalentes: Vercel, Netlify.
- **Cloudflare Containers para el backend** — evaluado y descartado por ahora: corre cualquier imagen Docker
  (serviría para el binario de Go), pero Cloudflare no tiene Postgres propio (Hyperdrive solo acelera la conexión
  a un Postgres externo, no lo hospeda) y el producto sigue siendo relativamente nuevo. Revisar de nuevo si más
  adelante conviene consolidar todo en Cloudflare.
- Relacionado: **fotos de recetas en `bytea` dentro de Postgres** (ver "Backend" arriba) — el proveedor de
  hosting elegido debe soportar que la base de datos crezca con cada foto hasta que se migre a un object storage.
- **Instancia de producción de Clerk** (`specs/008-autenticacion-cuenta/`) — el desarrollo usa la instancia de
  Desarrollo de Clerk (`pk_test_`/`sk_test_`, sin configuración extra). Al desplegar a producción hay que: crear
  la instancia de Producción de la misma app de Clerk (`pk_live_`/`sk_live_`), apuntarla al dominio real
  (`pedi-track.com`), y **volver a configurar el login con Google ahí** — Clerk no copia la configuración de
  SSO/Integrations de dev a prod, y en prod ya no se usan las credenciales de Google compartidas de Clerk, hay
  que dar de alta credenciales propias en Google Cloud Console.
- ~~**Proteger el orden migración → despliegue**~~ — **hecho** el 2026-12-02 con la spec 091 (el API aplica solo sus migraciones antes de atender y, si una falla, no arranca y Railway deja la versión anterior; ver arriba). Se conserva el motivo (anotado 2026-10-26, tras el digest semanal del 19–26 oct): Railway
  despliega al hacer merge a `develop` y las migraciones se aplican a mano, así que un backend nuevo puede correr sin su
  migración. Pasó con la `0029` (spec 047): del 23 oct 23:45 al 24 oct 18:17 fallaron rutinas, «Tomas de hoy»,
  «Teléfonos del hijo», activar recordatorios y **el proceso de recordatorios entero** (unos 143 de los 149 errores de
  la semana; no salió ningún aviso en DEV), y solo se vio en el correo semanal. Dos protecciones:
  1. **Revisión del esquema al arrancar el API**: el API comprueba que existan las tablas/columnas de la última
     migración (p. ej. una lista fija en el código que se actualiza con cada migración, o una tabla `schema_migrations`
     si se adopta una herramienta de migraciones) y, si falta alguna, lo dice en la consola y deja **una** fila clara
     en `error_logs` (`job:startup`, «falta la migración 0029»), así se nota en minutos y no en el digest. Decidir si
     además se niega a arrancar (Railway dejaría corriendo la versión anterior) o arranca igual.
  2. **Aviso en el PR**: un paso del CI (o un comentario automático) que, cuando el PR agrega un archivo en
     `backend/migrations/`, recuerde aplicarla en DEV **antes** de hacer merge (y lo deje en la descripción del PR).
- ~~**E2E del CI que fallan por el límite de Clerk**~~ — **hecho** el 2026-11-03 en `bugfix/059-boton-nueva-consulta-web` (PR 77),
  después de que los PR 76 y 77 fallaran solo al iniciar sesión en Clerk: (a) CI con `max-parallel: 3` (seis navegadores
  contra Clerk a la vez en lugar de diez); (b) `retryWhileRateLimited` (`e2e/clerkApi.ts`) también reintenta 502/503/504,
  «Service Unavailable» y los rechazos del inicio de sesión del navegador, y `signInAs` vuelve a `/login` en cada intento;
  (c) `retries: 2` en CI; (d) el backend (`clerkPrimaryEmail`) también reintenta 502/503/504. Queda abierto, si vuelve a
  pasar: respetar el `Retry-After` de Clerk, responder 503 en vez de 500, o reutilizar cuentas de prueba entre specs.

- **CI con la imagen oficial de Playwright** (anotado 2026-11-08, tras el PR 80): los E2E fallaban por cosas ajenas al
  código — la descarga de Firefox cortada por espejos de Ubuntu lentos (PR 79) y, el 2026-11-07, `ubuntu-latest` pasó a
  Ubuntu 26.04 y WebKit dejó de abrir (`libicudata.so.74`). Ya se fijó `runs-on: ubuntu-24.04` en `.github/workflows/ci.yml`.
  Lo siguiente: correr los jobs de E2E dentro de `mcr.microsoft.com/playwright:v<versión de @playwright/test>-noble`
  (los navegadores y sus librerías ya vienen dentro: sin descarga ni `install-deps`), subiendo la etiqueta junto con
  `@playwright/test`. ~~Además, para que mis E2E nuevos no se prueben por primera vez en el CI: llaves de prueba de Clerk
  en este equipo y correr las E2E antes de cada push~~ **hecho** (2026-11-11/12): las llaves están en este equipo y
  `scripts/e2e-local.sh` corre las E2E como CI (bugfix/068); también la hora de México en las E2E (PR 87), la tolerancia
  de reloj con Clerk y el `govulncheck` semanal. **Queda abierto**: la imagen oficial de Playwright (los últimos fallos
  de infraestructura fueron de WebKit en el PR 62, `kill ESRCH`; si vuelven, es lo siguiente).
- ~~**E2E de recordatorios por persona que fallan solo en local**~~ — **hecho** el 2026-11-12 (bugfix/068): las dos
  pruebas de `familia-recordatorios.spec.ts` de suplementos y citas pasaban en CI pero aquí el aviso llegaba ~80 s tarde:
  la base de desarrollo acumulaba datos de cientos de corridas (8448 dispositivos «activos» de cuentas de prueba).
  `scripts/e2e-local.sh` usa ahora una base propia y nueva en cada corrida (`peditrack_e2e`, como en CI) y pasan.
  Queda la base de desarrollo con esas cuentas de prueba viejas: borrarlas es decisión del dueño (tiene sus datos).

## Escalar a muchos usuarios (anotado 2026-11-08)

Pregunta del dueño: ¿aguanta la app un volumen grande de usuarios? Railway con varias réplicas ya reparte el tráfico (no
hace falta un balanceador propio) y el API no guarda estado en memoria que importe entre peticiones, salvo lo de abajo.
Nada urge con los usuarios de hoy; revisarlo antes de abrir al público:

- **Prueba de carga con k6** (su propia spec): escenarios del inicio, «Tomas de hoy», marcar tomas y crear una consulta
  con foto contra un entorno aparte (nunca DEV con datos de probadores ni producción), con cuentas de prueba y Clerk de
  desarrollo; medir p95, errores y conexiones a Postgres, y fijar ahí cuántas réplicas y qué `pool_max_conns` usar.
- **Límite de peticiones por dirección** (`internal/ratelimit`, 240/min): vive en la memoria de cada réplica (con N
  réplicas el límite real es N×) y cuenta por IP, así que muchas familias detrás de la misma IP de su compañía de
  teléfono (CGNAT) se lo reparten. Pasarlo a Redis o a Postgres y contar por cuenta cuando hay sesión, o dejarlo al
  proxy de Cloudflare (WAF) y subir `TRUSTED_PROXY_HOPS`.
- **Procesos en segundo plano con varias réplicas**: los recordatorios, el planificador de suplementos, los barridos de
  pagos y la retención corren dentro de cada copia del API. El reclamo de tomas y el digest ya son seguros entre copias
  (`FOR UPDATE SKIP LOCKED`, lease); revisar uno por uno los demás antes de subir réplicas, o moverlos a un solo
  proceso trabajador.
- **Quitar las columnas `photo` (bytea)** de `consultations`, `vaccine_card_photos` y `medicine_cabinet_items` y la lectura doble (spec 084):
  una migración posterior, **solo cuando producción esté mudada y comprobada** (`go run ./cmd/photos migrate` sin pendientes y una
  restauración de prueba con `backup restore-photos`). Mientras tanto la app sirve de donde esté la foto. Pendiente del dueño: el aviso de
  privacidad (R2 guarda también las fotos, cifradas, y su copia) y activar las variables en DEV y producción.
- **Envío de avisos push**: hoy 8 envíos a la vez por copia; con muchas tomas a la misma hora (08:00) los avisos se
  atrasan. Medirlo en la prueba de carga y subir la concurrencia o repartirlo.
- **Correo**: Resend gratis manda 100 al día (el tope compartido de `internal/mailer` es 95 para invitaciones); con más
  familias hay que pasar al plan de pago de Resend y subir los topes de `internal/mailer`.

## Seguridad antes de abrir al público (anotado 2027-01-01)

Salió de revisar si SDD alcanza para producción: las specs no sustituyen estos controles. Ya existen `govulncheck` (en cada
PR y cada lunes) y la búsqueda de secretos de GitHub con bloqueo al hacer push. Falta:

- **Modelo de amenazas de toda la app** (primero: dice qué debe probar lo demás): datos de salud de menores, accesos de la
  familia y del hijo, liga del pediatra, fotos y documentos en R2, pagos, respaldos y claves de operación. Por cada uno, quién
  podría abusar, cómo, qué control lo impide y qué prueba lo comprueba.
- **Prueba de intrusión externa**, hecha por alguien ajeno al proyecto, contra un entorno aparte con datos de prueba (nunca
  producción ni los datos de los probadores). Después del modelo de amenazas y antes del lanzamiento. Decisión del dueño: con
  quién y cuánto gastar.
- **Análisis estático del código**: CodeQL no está configurado en GitHub y cubre Go y TypeScript; es gratis mientras el
  repositorio sea público. Ver primero cuántos avisos da y después decidir si bloquea los PR.
- **Vulnerabilidades en dependencias de npm** (`frontend/` y `site/`): `govulncheck` solo revisa Go y las alertas de Dependabot
  están apagadas. Encenderlas, o agregar una revisión semanal como la de Go.
- **CodeRabbit ya no revisa solo**: el último PR que revisó fue el 138 (2026-12-16); desde entonces omite la revisión automática,
  que en repositorios públicos con menos de 10 estrellas hay que pedir a mano. Decidir: pedirla con «@coderabbitai review» en los
  PR de riesgo alto, pagar un plan o usar otra revisión.
- **Sección «Amenazas» en `.specify/templates/spec-template.md`**: la constitución 1.8.0 la pide en las specs de riesgo alto y la
  plantilla todavía no la trae.

El repositorio es **público**: los hallazgos sin corregir del modelo de amenazas y de la prueba de intrusión no se escriben
aquí ni en `specs/`; van en un lugar privado.

La prueba de carga y el límite de peticiones por réplica están en «Escalar a muchos usuarios», arriba.

## Ideas de la revisión de la app (anotado 2026-11-10)

Salieron de una revisión de lectura del backlog, la constitución, las rutas del API, el service worker y `DEPLOY.md`
(no se corrió la app). **Nada está decidido ni tiene spec**: son candidatas para priorizar. Todas respetan el
Principio I (la app guarda lo que el padre escribe; nunca evalúa ni sugiere).

### Antes del primer cobro real (riesgo, no funciones)

- **Respaldos de la base — activos en DEV desde el 2026-11-29** (spec 069). El servicio `backup` de Railway corre cada día
  a las 03:00 de México y el primer respaldo quedó en R2 (48 tablas). **Guía: `RESPALDOS.md`** (corregida: Railway ya no
  acepta «Config as Code» en un servicio nuevo, Railway ignora `RAILWAY_DOCKERFILE_PATH`: se usa `PEDITRACK_IMAGE=backup` y el cron a mano). **Pendientes del
  dueño**: (1) probar la comprobación semanal (`BACKUP_CHECK_WEEKDAY` al día de hoy en UTC y «Run now»); (2) una
  restauración de prueba desde su computadora con su llave; (3) `BACKUPS_ENABLED=true` en el servicio del API; (4) borrar
  la base Postgres `peditrack-backups` que se creó por error en Railway; (5) mencionar R2 en el aviso de privacidad;
  (6) al lanzar, lo mismo en producción con `BACKUP_ENV=prod`. **Antes del primer cobro real.**
  - **Idea para después: respaldo continuo** (WAL / recuperación a un punto en el tiempo, p. ej. con `wal-g` o el de
    Railway) si alguna vez hace falta perder menos de un día. Hoy se pierde como máximo lo de un día.
- ~~**Eliminar la cuenta y descargar todos mis datos**~~ — **hecho en la spec 070** (ver abajo). Antes no había ruta para borrar una cuenta (ni un hijo). La LFPDPPP da
  derecho de cancelación (ARCO) y son datos de salud de menores. Decidir: qué pasa con la familia y los invitados, con
  una suscripción vigente, con el usuario de Clerk y con los teléfonos del hijo; plazo de gracia antes del borrado real;
  y un «llévate todo» (ZIP o el PDF completo) antes de borrar, que además sostiene el Principio IV (los datos no se
  secuestran).
  - **Hecho en `specs/070-eliminar-cuenta-y-datos/` (2026-11)**: «Mi cuenta», descarga de todos los datos (ZIP, cualquier plan), eliminar con 30 días de gracia y cuenta en pausa, la suscripción se cancela primero, la familia con aviso, acceso y descarga, y el usuario de Clerk se borra al vencer. **Pendientes del dueño**: aplicar la `0037` en DEV antes del merge, actualizar el aviso de privacidad y revisar con su contador. **Respaldos**: al restaurar uno, correr `go run ./cmd/accounts reconcile-deleted` (aún no hay `RESPALDOS.md`; cuando se haga el procedimiento de restauración, este paso va dentro).
  - **Fuera de la 070, para después**: **borrar a un solo hijo** sin borrar la cuenta (mismas reglas de descarga y
    plazo), y **pasar los hijos a un Tutor** que acepte ser el nuevo dueño cuando la dueña se va.
- ~~**Monitoreo externo y errores del frontend**~~ — **hecho en la spec 072** (`specs/072-monitoreo-errores-frontend/`):
  `/healthz` propio (healthcheck de Railway y del monitor externo), `POST /client-errors` (errores de JavaScript en
  `error_logs` como `client:<ruta>`, sin datos de salud, con topes), sección en el correo semanal y la pantalla de
  error que reemplaza la página en blanco. **Pendientes del dueño**: dar de alta **Better Stack** después del
  despliegue (pasos en `DEPLOY.md`, «Monitoreo externo») y **actualizar el aviso de privacidad** (errores del
  navegador y Better Stack).
  - **Fuera de la 072, para después**: **mapas de fuente privados** (para ver la pila de llamadas de un error del
    cliente sin publicar el código); **aviso inmediato al dueño** cuando llegan errores del cliente (hoy solo el
    correo semanal); **métricas de rendimiento del frontend** (tiempos de carga, sin datos personales).

### Producto

- ~~**Ficha de datos permanentes del hijo**~~ **Hecho en `specs/073-ficha-del-hijo/`** (2026-11-17) — alergias, tipo de sangre, padecimientos y pediatra de cabecera, escritos
  tal cual por el padre; visibles en el detalle del hijo y en la portada del PDF. Hoy el hijo solo tiene nombre, fecha
  de nacimiento, talla y peso. (También aparece como «ficha de emergencia» en `docs/analisis-famitrack.md`.)
- ~~**Medicamento «por razón necesaria» (PRN)**~~ **Hecho en `specs/095-medicamento-en-caso-de/` (2026-12-03)** — «en caso de»
  (nunca «PRN»): indicación escrita por el padre o propuesta por el OCR, sin horario, tomas ni avisos; se registra cada toma
  con su hora y quién, y la app **nunca** dice «ya puedes dar otra». **Queda fuera**: que el teléfono del hijo registre
  tomas, ver las tomas «en caso de» en el calendario o en la bitácora de la enfermedad (spec 082), el bloque en la tarjeta
  del hijo del inicio y el OCR de líneas «en caso de» sin numerar.
- ~~**Registro de temperatura y síntomas durante la enfermedad**~~ **Hecho en `specs/082-bitacora-enfermedad/`**
  (2026-11-28) — una bitácora con hora por hijo y por titular («38.5 °C a las 03:00», «vomitó»), en lista (cualquier
  plan) y en gráfica de lo anotado (plan completo), **sin umbrales de fiebre ni colores**; entra en el PDF, en la
  descarga de datos, en la unión de hijos y en la purga. Lo que quedó fuera está en «Spec 082» más abajo.
- **Ver la app sin conexión** — ~~Etapa 1, solo lectura~~ **hecha en `specs/067-ver-app-sin-conexion/`** (2026-11-11):
  la app instalada **en un teléfono** abre sin señal con lo que ya vio, 7 días, sin fotos, y no manda nada sin conexión.
  **Queda la etapa 2**: marcar tomas sin conexión y mandarlas al volver (la primera marca gana, como hoy). Hoy sin señal
  la marca no se pinta y dice «Marcar necesita conexión»; la etapa 2 la guardaría en el teléfono y la mandaría después,
  con su propia spec (qué pasa si otra persona marcó mientras tanto, cuánto tiempo se guarda, cómo se ve que está
  pendiente).
- **Pendientes del dueño de la spec 067** (anotado 2026-11-11): (1) mencionar en el **aviso de privacidad** que la app
  instalada en el teléfono guarda en él, por 7 días, lo que la persona ya vio (sin fotos) y que se borra al cerrar
  sesión; (2) **probar en un iPhone real** con la app instalada en modo avión (`specs/067-ver-app-sin-conexion/quickstart.md`
  §7); (3) aprobar los textos de `contracts/ui.md` («Sin conexión · datos de las 08:15», «Necesitas conexión para abrir
  PediTrack», «Marcar necesita conexión. Tu marca no se guardó.»).
- **Lo que la spec 066 dejó fuera** (anotado 2026-11-11): preguntar antes de descartar también con el botón «atrás» del sistema, con un enlace de la barra lateral web o al cerrar la pestaña (hoy no pregunta; necesitaría el bloqueo de navegación del router y `beforeunload`); hacer inmediatas las demás acciones (pausar, finalizar, «Tus avisos», marcar una cita), y que «Agregar hijo» pregunte al cerrar con datos.
- **Directorio de doctores: ligar en lote las consultas de un nombre a un doctor que ya existe** (hoy solo desde cada consulta; «Agregar desde tus consultas» no lista los nombres que ya son exactamente el de un doctor, para no crear duplicados; anotado 2026-12-05, revisión del PR 124).
- **Lo que la spec 099 (directorio de doctores) dejó fuera** (anotado 2026-12-05; el directorio ya existe): selector de lugares con Google Places (llave, cobro y scripts de terceros; hoy hay un enlace «Buscar … en Google Maps» que solo manda el lugar si el padre lo toca), importar doctores desde los contactos del teléfono, compartir un doctor con otra familia y el canal B2B2C con pediatras. Pendientes del dueño: el aviso de privacidad (datos de contacto de terceros) (las desviaciones de `specs/099-directorio-doctores/referencia/desviaciones.md` se aprobaron el 2026-12-08).
- ~~**Documentos y estudios por hijo**~~ — **hecho** en `specs/103-documentos-y-estudios/` (2026-12-07, rama `feature/103-documentos-y-estudios`, PR a `develop`; lo que quedó fuera está en «Spec 103», al final). Texto original: análisis, radiografías, póliza: se guardan, no se leen. Depende de mover las
  fotos a object storage (sección Backend).
- ~~**Crecimiento: dejar de ofrecer la comparación con la OMS al pasar la edad de su curva**~~ — **hecho** en `specs/076-curva-oms-por-edad/` (2026-11-19: la medida se sigue anotando; la gráfica de cada indicador termina en la edad de su curva). Texto original (pedido del dueño,
  2026-11-18; spec 063/065). Las curvas de la OMS llegan a **10 años en peso** (120 meses) y a **19 años en talla**
  (228 meses), confirmado en `backend/internal/growth` (`MaxMonths`). Pedido: cuando el hijo pase la edad máxima de una
  curva, (1) **no mostrar esa curva** para registrar nuevas medidas que comparar (pestaña Peso pasados los 10, Talla
  pasados los 19); (2) si tiene medidas **anteriores** a esa edad, la gráfica solo muestra esas medidas antiguas con su
  curva, como registro; (3) **no dejar anotar** ese dato para la comparación una vez cumplida la edad máxima. A decidir
  en su spec: si el peso o la talla se pueden seguir anotando **solo como registro** (lista/tabla sin gráfica) o se
  bloquea del todo el campo; qué pasa con «Anotarlo también como medida de hoy» (spec 064) y con el peso del registro
  del hijo; los textos (neutros, Principio I: nada de «ya no necesita»); y que el servidor lo decida (no solo la
  pantalla).
- ~~**Familia: quien ya paga o ya es dueña de una familia acepta otra invitación**~~ **Hecho en `specs/096-familia-doble-cobro/`**
  (2026-12-04) — una dueña con integrantes o invitaciones vigentes no puede aceptar otra familia (409 `owner_has_guests`,
  también en la vista previa y con las dos cuentas bloqueadas en orden), y quien tiene una suscripción propia ve el aviso
  antes de aceptar y, después, el paso «Cancelar mi renovación» (siempre decisión suya, nunca se cancela sola). **Queda
  fuera**: reembolsos, cancelar la renovación automáticamente, avisos por correo y «mudar» una familia (pasar a
  los integrantes de una familia a otra). También queda fuera (revisión del PR #121): **retomar el paso «Cancelar mi renovación»** si la respuesta
  de aceptar se pierde o la persona cierra la página antes de decidir (hoy la invitación ya usada no lo vuelve a ofrecer;
  la renovación se sigue pudiendo cancelar en Planes). Texto original (anotado 2026-11-18, revisión tras la
  spec 074; specs 032/045). Hoy `family.Repository.Accept` solo revisa que la dueña que invita tenga el plan vigente y
  que la persona no sea ya **integrante** de otra familia. Dos huecos: (1) **su suscripción propia se sigue cobrando**:
  nada la cancela ni le avisa al aceptar (`covered_by_family` solo impide contratar una nueva); si une a sus hijos con
  los de la familia (spec 074), paga por algo que ya le cubre la familia. Decidir: solo avisarle al aceptar («Tu plan se
  sigue cobrando; puedes cancelar la renovación y lo conservas hasta <fecha>») u ofrecer ahí cancelar la renovación (sin
  reembolso). (2) **La dueña de una familia con invitados puede aceptar otra** (no hay revisión; la spec 074 en sus casos
  límite supone que no puede): quedaría dueña de la suya y Tutora en la otra, y si une un hijo, sus propios invitados
  (p. ej. una Cuidadora) probablemente pierden el acceso a ese hijo sin aviso (no probado). Decidir: impedirle aceptar
  (409, «sal de tu familia o quita a tus invitados primero») o permitirlo con advertencia; corregir el caso límite de
  la spec 074 según lo que se decida.
- **Selección en azul: casos que quedaron fuera de la spec 078** (decisión del dueño, 2026-11-20). La spec 078 pasa la opción
  elegida de los controles de la tinta oscura al azul de acción; por ahora se dejaron igual, para revisarlos después: (1) la
  celda del **día elegido del calendario del tratamiento** (tinta con puntos de colores encima, spec 022); (2) las **pestañas
  Peso / Talla** y la tabla **Niña / Niño** de crecimiento (la activa lleva borde de acción sobre blanco); (3) el borde de
  **«Tu plan actual»** en Planes (estado informativo, no un control).
- ~~**Tipo de actividad del hijo y actividades separadas por tipo**~~ — **hecho** en `specs/075-tipos-de-actividad/` (2026-11-19:
  tipo obligatorio, solo catálogo, segmentos solo en la sección «Actividades» del hijo y de `/yo`, también lo personal,
  con iconos; cambiar el tipo sin plan). Texto original (pedido del dueño, 2026-11-19; specs 035/036). Al
  crear o editar una actividad del hijo, el padre elige su **tipo**; en la sección «Actividades» del detalle del hijo
  (y en su lista) se agrupan **por segmentos de ese tipo**, en un orden fijo, y los segmentos vacíos no se muestran.
  Tipos propuestos (catálogo cerrado, como los síntomas de la spec 012, ampliable con SQL):
  1. **Escolar** — clases, tareas, horario de la escuela, regularización.
  2. **Deportiva** — fútbol, natación, entrenamientos, partidos.
  3. **Artística y cultural** — música, danza, dibujo, teatro, idiomas.
  4. **Terapia y seguimiento** — terapia de lenguaje, física, ocupacional, psicológica (solo el registro, sin
     interpretar nada; Principio I).
  5. **Hábitos y cuidado diario** — tomar agua, lavarse los dientes, dormir, leer (aquí caen las actividades que ya
     existen, por omisión).
  6. **Otra** — lo que no encaja.
  A decidir en su spec: si el tipo es obligatorio (o «Hábitos» por omisión); si se puede escribir un tipo propio; si las
  actividades **personales** del titular (`/yo`) también llevan tipo; si «Hoy» del hijo, la tarjeta del inicio y el
  teléfono del hijo agrupan o solo la sección del detalle; un icono o color por tipo (sin rojo/verde/ámbar de alerta);
  y el diseño (mock de Claude Design, dos diseños). Servidor: columna con el tipo en `supplement_routines` (solo para
  `kind = 'activity'`), migración con el valor por omisión para las actividades existentes, y el tipo en la API.
- **Agregar la cita al calendario del teléfono** — un archivo `.ics` generado en el dispositivo, sin terceros;
  complementa los avisos push.
- **«Repetir tratamiento» desde una consulta anterior** — precarga «Nueva consulta» con los medicamentos de una
  consulta previa; el padre confirma todo, la app no sugiere nada.
- **Lista de dudas para la próxima cita** (anotado 2026-12-29; idea vista en el sitio de PediaTrack, de Argentina) — la
  familia anota sus preguntas conforme le surgen y las ve juntas al llegar a la cita, para irlas marcando. Hoy hay «Notas
  previas a la consulta» (spec 012) y la nota de una cita (spec 044), las dos de texto libre; no hay una lista. Principio I:
  las dudas las escribe la familia; la app no sugiere qué preguntar ni las contesta. A decidir en su spec: si cuelgan del
  hijo o de la cita (una duda puede surgir sin cita agendada), si también las tiene el titular, qué pasa con las que no se
  preguntaron, quién las escribe y quién solo las ve, el plan, y si salen en el PDF y en la liga del pediatra (spec 105).
- **Notas de voz** (anotado 2026-12-29; misma fuente) — grabar un audio corto (p. ej. la tos de la madrugada) y guardarlo con
  su hora para que lo oiga el pediatra. Principio I: se guarda y se reproduce, nunca se analiza ni se clasifica. Es dato de
  salud y lleva la voz de un menor: cifrado en R2 como las fotos y los documentos (specs 084 y 103), en la descarga de
  datos, en el borrado de la cuenta y en el aviso de privacidad. A decidir en su spec: dónde se anota (la bitácora de la spec
  082 parece el lugar natural), duración y tope por hijo, plan, si se oye en la liga del pediatra, y qué formato graba y
  reproduce cada teléfono (probarlo en un iPhone real con la app instalada).
- ~~**Primer uso guiado**~~ — **hecho** en `specs/071-primer-uso-guiado/` (2026-11-16, mock de Claude Design en su
  `referencia/`). Texto original: tras el registro el inicio queda vacío. Tres pasos (foto de una receta, activar
  recordatorios, instalar en la pantalla de inicio; en iPhone sin instalar no hay avisos). Necesita diseño.

### Operación y calidad

- **PDF tras un despliegue** (anotado 2026-12-06, spec 101, `research.md` R7) — la biblioteca del PDF (spec 050, `render-*.js`,
  `react-pdf*.js`) no está en el precache a propósito (~1.2 MB). Desde una página abierta antes de un despliegue, «Generar PDF»
  puede pedir un archivo que ya no existe: ahora responde un 404 limpio, el `import()` falla y la guardia de arranque
  (bugfix/090) recarga la app una vez. Idea: que el panel de exportar muestre «Hay una versión nueva» en lugar de que la
  guardia recargue.

- **Métricas de producto propias** — conteos agregados (cuentas que crean una consulta, activan recordatorios, marcan
  tomas, pasan a pago) en un `/ops/metrics` con la clave de operación; sin SDK de analítica ni datos por cuenta.
- **Accesibilidad automática** — una pasada de `axe` dentro de los E2E existentes (390 y 1280 px) y una prueba manual
  con VoiceOver en iPhone.

## Producto / Legal

- Registro de marca ante el IMPI (clases 9+42) — ver memoria `peditrack-registro-marca-impi.md`.
- Verificación de exención de COFEPRIS antes de lanzamiento (Principio II de la constitución).

## Spec 033 — recordatorios de suplementos y de próxima cita (pendiente)

Las **partes 1** (rutinas de suplementos de los hijos) y **2** (próxima cita) ya están en `develop`; la **parte 3** (rutinas personales)
está en el PR de `feature/033c-rutinas-personales`. Queda por probar (las desviaciones de sus mocks por aprobar están en «Pendientes de decisión», arriba):

- **Modo «A una hora fija» de la actividad y selector de hora de cuadrícula** — **hecho el 2026-10-12** con el mock entregado por Claude Design (`specs/036-actividad-hora-fija-y-selector-de-hora/referencia/mock-hora-fija-desviaciones.md`; PR `feature/042-hora-fija-selector-mock`). Pendientes que dejó, **cerrados el 2026-10-13 (spec 043)**: (a) la «última marcada» de otro día (`lastDone` del servidor), (b) «Inicio» en la barra lateral web (adoptado; el título del inicio sigue siendo «Tus hijos») y (c) las otras desviaciones del documento (aceptadas).
- **E2E de avisos por persona de la próxima cita** con dos sesiones (como `familia-recordatorios.spec.ts`; el reclamo está cubierto por pruebas del backend).
- **E2E de avisos por persona de suplementos** con dos sesiones (`suplementos-recordatorios.spec.ts`, como `familia-recordatorios.spec.ts`).

- **Proxy de Cloudflare delante del API** (opcional, spec 037): **el DNS de `pedi-track.com` ya está en Cloudflare desde el 2026-10-11** (el dominio sigue registrado y se renueva en HostGator), pero `api-dev` está en **DNS only** a propósito: el límite de peticiones lo hace el propio API (`internal/ratelimit`) y con el proxy activo habría que subir `TRUSTED_PROXY_HOPS` a 2 y revisar el certificado de Railway. Activarlo daría WAF y protección contra DDoS; no urge.
- **Endurecimientos que quedaron de la revisión de seguridad** (spec 037, sin urgencia; el resto —validar la foto en el servidor, `CLERK_AUTHORIZED_PARTIES` y no seguir redirecciones del Web Push— ya se hizo): (1) un tope de consultas con foto por cuenta (cada foto pesa hasta ~8 MB en la base); (2) que `InvitationPage` quite el `#token` de la barra de direcciones, lo que obliga a decidir dónde vive el token al recargar (hoy solo `sessionStorage` cuando no hay sesión); es de bajo valor porque el token solo sirve con el correo invitado ya verificado; (3) `UpsertDevice` mueve un `endpoint` a la cuenta que lo registra, **a propósito** (un navegador compartido recuerda a una sola cuenta); solo importaría si el `endpoint`, hoy un secreto largo, dejara de serlo.
- **Caracteres rotos en DEV: títulos de categoría de los síntomas** — **resuelto el 2026-10-12** (el dueño corrió el SQL en DEV y ya se ven bien). Texto original: (anotado 2026-10-11, visto en «Nueva consulta» de `dev.pedi-track.com`): «Oídos y ojos» se ve «OÃ­dos y ojos» y «Sueño y ánimo» se ve «SueÃ±o y Ã¡nimo». Es **un problema de los datos de la base de DEV, no del código**: `0012_create_symptoms.sql` está bien en UTF-8, la base local guarda los bytes correctos (`c3 ad` para «í») y ni el backend ni el frontend tienen esos textos; los nombres de los síntomas sí salen bien. Lo más probable es que esas dos categorías se hayan escrito en DEV con un cliente de SQL con otra codificación (PowerShell o la consola de Windows). Arreglo a aplicar en DEV, con escapes Unicode (no dependen de la codificación del cliente): `UPDATE symptoms SET category = U&'O\00EDdos y ojos' WHERE category LIKE 'O%dos y ojos' AND category <> U&'O\00EDdos y ojos'; UPDATE symptoms SET category = U&'Sue\00F1o y \00E1nimo' WHERE category LIKE 'Sue%o y %nimo' AND category <> U&'Sue\00F1o y \00E1nimo';`. Después revisar con `SELECT DISTINCT category FROM symptoms;` que no queden otros rotos (también `name`) y aplicar siempre los SQL con un cliente en UTF-8 (`SET client_encoding = 'UTF8'`).
- **Quitar el «a través de gmail.com» de los correos que se mandan a mano** — **hecho el 2026-10-12** (anotado 2026-10-11; texto original): al contestar desde `contacto@`/`soporte@` con «Enviar correo como» de Gmail, algunos clientes muestran «PediTrack a través de gmail.com» porque el correo sale por los servidores de Gmail. No es un problema (el correo llega a la bandeja de entrada), pero se ve menos profesional. Arreglo: mandar con un servicio que firme con el propio dominio (DKIM/SPF de `pedi-track.com`), por ejemplo el SMTP de Resend (plan gratis) o un buzón real con otro proveedor, y cambiar el servidor SMTP en «Enviar correo como». Los registros de correo del dominio los administra Email Routing (están «Locked»): hay que revisar si el SPF de Email Routing permite sumar al proveedor de envío antes de cambiar nada. Mientras tanto no hace falta tocar nada.
- **Invitaciones a la familia por correo** — **hecho en `specs/040-invitacion-familiar-por-correo/`** (Resend, `internal/mailer`, cuota diaria compartida con el digest, sin acortador ni seguimiento). Pendientes que dejó: (a) **remitente propio para las invitaciones** (hoy sale de `alertas@pedi-track.com`; un correo a una persona no usuaria se ve mejor desde `hola@`/`invitaciones@pedi-track.com` con respuesta por Email Routing: se cambia con `MAIL_FROM`); (b) correo de aviso a la dueña cuando alguien acepta y recordatorio de invitaciones sin responder (fuera de alcance de la 040); (c) purgar `mail_daily_counts` viejos (≈ 365 filas al año, sin urgencia); (d) **decidir el plan de pago de Resend** si el aviso de cuota (`job:mailer`, 80 al día) aparece; (e) si el uso crece, mover la cola de envío de memoria a una tabla (hoy un reinicio pierde los correos en cola y quedan «no enviado»).
- **Cartilla de vacunación — lo que quedó fuera de la spec 046** (anotado 2026-10-21): (a) **diseño con Claude Design**: las pantallas se hicieron con el sistema visual porque no había mock; si el dueño lo pide, se entrega un diseño de la cartilla (móvil y web) y se homologa como en las specs 007/032; (b) **enmendar el Principio III de la constitución**: dice que la foto MUST usar `<input type="file" accept="image/*" capture>`, pero el proyecto ya la elige **sin `capture`** (con `capture` el teléfono obliga a la cámara y no deja elegir de la fototeca; la receta y la cartilla ya funcionan así); falta cambiar el texto de la constitución; (c) validar la lista de vacunas con la Cartilla Nacional de Salud (paso del dueño, por SQL); (d) la ayuda de lectura solo reconoce texto **impreso** y fechas con formato; una cartilla manuscrita se captura a mano; (e) ~~exportar la cartilla (PDF) para el pediatra, junto con el resto del historial~~ **hecho en la spec 050** (con las fotos de la cartilla en el anexo).
- **Próxima dosis anotada en la cartilla de vacunación, con aviso** (anotado 2026-10-17, spec 046): el padre anota la fecha de la próxima dosis que su médico escribió en la cartilla y recibe un aviso neutral ese día, **solo plan de pago** (igual que las citas: avisos por persona, sin cálculo ni sugerencia de la app, Principio I). Se sacó de la spec 046 para entregar primero el registro, la foto y el acceso familiar; reutiliza el mecanismo de avisos de las citas.

## Spec 047 — acceso del hijo (ideas para después)

- **Diseño con Claude Design** de la vista del hijo (`/hijo/hoy`) y del bloque «Acceso del hijo»: hoy no hay mock, están hechos con el sistema visual.
- **QR** para pasar el acceso a otro teléfono sin copiar la liga.
- **Límites de tiempo o control parental** (horarios en que la vista del hijo está disponible): no se hace; la app es solo un registro.
- **Avisos de citas para el hijo** si algún día se quieren (hoy el teléfono del niño solo recibe avisos de tomas y actividades).
- **Recortar lo que recibe el teléfono del hijo**: hoy comparte los handlers de los padres y le llegan notas de suplementos, quién creó cada uno, nombres de pila de quien marcó y el tratamiento activo; la pantalla no los muestra, pero la credencial sí los puede leer.
- **Rotación de la credencial**: hoy la credencial previa (24 h de gracia) también puede renovarse; decidir si se exige la vigente.

## Spec 071 — primer uso guiado (ideas para después, anotado 2026-11-16)

- **Medir si la guía sirve.** Hoy no se cuenta cuántas cuentas la cierran con «Ahora no», cuántas la completan ni en qué paso se quedan: se decidió no guardar nada más que `first_use_guide_dismissed_at` (Principio II). Si el dueño quiere métricas, pensarlas agregadas y sin cuenta (un contador por paso), no por persona.
- **La guía para quien entra por una invitación.** Un Tutor o un Cuidador que acepta una invitación no tiene hijo propio y no ve la guía (FR-024). Una versión suya —instalar y activar los avisos— está pensada pero no construida.
- **Instalar desde Safari con el diálogo del navegador cuando exista.** Hoy solo Android y la computadora ofrecen `beforeinstallprompt`; en iPhone la guía muestra los tres pasos de «Compartir». Si Safari agrega una API, reemplazar el dibujo.
- **Saber que la app quedó instalada sin reabrirla.** El paso 2 se marca al abrir PediTrack desde el ícono (`display-mode: standalone`); en iOS no hay evento al instalar. Aceptado.

## Spec 073 — ficha del hijo (ideas para después y pendientes, anotado 2026-11-17)

- **Ficha del titular** — la misma ficha (alergias, tipo de sangre, padecimientos, médico de cabecera) para la persona de la cuenta, en su perfil `/yo`. Hoy solo la tiene cada hijo.
- **Compartir la ficha por QR** — una liga o un código de la ficha para mostrarla a un médico o a la escuela sin darles acceso a la cuenta. Pide decidir qué viaja, cuánto dura y que no pase por terceros (Principio II).
- **Arrastrar para reordenar en la web** — hoy las alergias y los padecimientos se reordenan con «Subir»/«Bajar»; en la web se puede sumar arrastrar y soltar (manteniendo los botones por accesibilidad).
- **Pendientes del dueño**: aplicar la migración `0039` en DEV **antes** del merge y actualizar el aviso de privacidad (la ficha guarda datos de salud escritos por la familia).

## Spec 082 — bitácora de temperatura y síntomas (ideas para después y pendientes, anotado 2026-11-28)

- **Anotar sin conexión** — hoy la bitácora se **ve** sin señal (spec 067, etapa 1) pero «Anotar» dice «Anotar necesita conexión.». Guardar la anotación en el teléfono y mandarla al volver pide decidir qué pasa con una hora ya pasada, con el tope de 5000 y con dos dispositivos; va junto con la etapa 2 de «Ver la app sin conexión» (marcar tomas sin conexión).
- **Episodios de enfermedad** — agrupar las anotaciones en «Gripe de diciembre» con inicio y fin, para verlas por episodio y no solo por día. Hoy la lista es una sola línea de tiempo por persona y la liga opcional a una consulta es la única agrupación. Es una entidad nueva (la spec 082 la descartó por Principio V): se retoma si la familia la pide.
- **La gráfica de temperatura en el PDF** — el PDF lleva las anotaciones del periodo (casilla «Incluir la bitácora»), pero no la gráfica. Dibujarla con `@react-pdf/renderer` (SVG) y que repita lo que ya está en la lista, sin líneas de referencia.
- **Avisos para tomar la temperatura** — recordar «anotar la temperatura» cada cierto tiempo durante la enfermedad. Choca con el Principio I si el texto sugiere vigilar o actuar; si se hace, el aviso solo dice que es la hora que el padre eligió, como los de suplementos, y es por persona y apagable.
- ~~**Pendientes del dueño**: actualizar el aviso de privacidad~~ **Hecho** (2026-11-28): el borrador de `legal/aviso-de-privacidad.md` nombra la bitácora entre los datos de salud (temperatura, lugar de la toma, síntomas y notas) y entre lo que se corrige desde la app; los términos la nombran también. Sigue pendiente la revisión del abogado de todo el aviso. La migración `0042` ya la aplicó el dueño en DEV.

## Spec 080 — sitio público (ideas para después, anotado 2026-11-24)

- ~~**Rediseño del sitio público**~~ — **hecho** en `specs/112-rediseno-sitio/` (2026-12-29), con el logo único de la app y el sitio. Texto original: mock de **todas las páginas**, web y teléfono, y hoja de marca: <https://claude.ai/artifact/UjfHmBukKFhPaLLPomX68Q> (privado del dueño), páginas «Elegida: colores de la app» (portada y marca) y «Demás páginas» (funciones, planes, instalar, privacidad, preguntas, blog, artículo, aviso de privacidad y 404; los términos usan la plantilla del aviso). **Paleta elegida por el dueño: la de la app** (portada y cierre en `--color-bright` con texto y botones en `--color-ink`; la versión mango quedó descartada para la portada). **Logo elegido por el dueño (2026-12-29): la cápsula con cara, uno solo para la app y el sitio**; todavía no se cambia ningún icono. Al hacerlo se reemplazan juntos el logo de la app y el del sitio, los iconos de la PWA, el favicon y las imágenes para compartir; es el que conviene presentar al IMPI si se registra el logo. De la cápsula sale una familia de muñequitos; los títulos usan Bagel Fat One (servida por el sitio, como Figtree: la CSP no admite terceros) y el resto sigue en Figtree. **Demás páginas aprobadas por el dueño (2026-12-29)** tal como están en el mock: conservan los textos y los H1 de hoy; la de privacidad omite en el mock lo que sigue entre corchetes. **H1 de la portada elegido por el dueño (2026-12-29)**: «Lo que dijo el pediatra, siempre a la mano»; las palabras de búsqueda del anterior bajan al primer párrafo.
- **Capturas reales en el sitio público.** Hoy las pantallas del sitio (`site/src/ui/art/`) están **dibujadas** con datos de ejemplo, como en el mock de la spec 112. Cuando haya capturas reales de la app, cambiarlas (con su texto alternativo y sin datos de ninguna familia) y medir de nuevo el peso de la página.
- **Paquete compartido de tokens entre `site/` y `frontend/`.** El sitio **copia** el `@theme` de la app y una prueba (`site/src/sync.test.ts`) falla si difieren. Si los tokens empiezan a cambiar seguido, pasarlos a un paquete compartido (workspace) en vez de copiarlos; obliga a reestructurar `frontend/` y su CI.
- **Pendientes del dueño para publicar**: correos de contacto y de privacidad en `site/content/site.json`, completar los corchetes de `legal/*.md` y la revisión del abogado (`legal/estado.json`), artículos del blog en `ready: true`, y los pasos de `DEPLOY.md` («Sitio público y producción»). Mientras tanto `SITE_ENV=production npm run build` falla a propósito (`site/scripts/production-check.ts`).

## Spec 085 — «Tomada» al tocar el aviso (pendiente del dueño, anotado 2026-11-30)

- **Probar en un iPhone real (SC-004)**: con la PWA instalada y los recordatorios activos, tocar el **cuerpo** del aviso de una toma abre `/toma` con «Tomada» / «Realizado»; el botón «Tomada» del propio aviso sigue marcando sin abrir nada. Las E2E no pueden recibir un push: guardan el aviso y abren la pantalla como lo haría el service worker (y WebKit de Playwright olvida lo que una ventana escribe en el caché al cambiar de documento, por eso se abre dentro del mismo documento).

## Spec 103 — Documentos y estudios (anotado 2026-12-07)

- **Documentos en el PDF del historial** (spec 050): hoy solo se guardan y se descargan con «Descargar todos mis datos».
- **Buscar dentro de los documentos** desde el Historial (título, nota, lugar).
- **Ligar un documento a una consulta** (un estudio que se pidió en una consulta).
- ~~**Endurecer `httpsurl.Valid` de las citas y de los doctores con `CheckLink`**~~ — **hecho** el 2026-12-11 en `bugfix/106-pruebas-aislamiento-y-ligas`: `Valid` es ahora `CheckLink` (sin espacios, invisibles, backslash, puerto o host inválidos) y el frontend usa la misma regla que `safeLink` (`parseLink`).
- ~~**Desviación 1 de la spec 099 (errores sin rojo): se cierra en rojo**~~ — **hecho** el 2026-12-08 en `feature/103-documentos-y-estudios` (`doctorStyles.ts`: borde y texto con el token `error`).
- **`cmd/photos rekey` puede devolver al bucket un objeto que se estaba borrando** (anotado 2026-12-07, de la revisión del PR 129; ya existía con las fotos y ahora alcanza también a los archivos de los documentos). `rekey` lee la lista de objetos vivos, descifra uno con la llave vieja y lo reescribe con el mismo nombre (`reseal`/`rewrite` en `internal/photos/rekey.go`). Si entre la lectura de la lista y la escritura la familia borra el documento o la foto, la cola `photo_object_deletions` ya pudo borrar el objeto y `rekey` lo vuelve a subir: queda un objeto huérfano, sin fila que lo nombre. **Lo limpia el barrido diario** (`photos.Sweeper`: encola los objetos sin referencia de más de 24 h, y el borrador los quita), así que el huérfano dura a lo más un par de días en el bucket; la única secuela es que la copia de respaldo pudo copiarlo y la conserva 183 días, como a cualquier foto borrada. No se arregló con una revisión «¿sigue referenciado?» después de escribir porque seguiría siendo una carrera (el borrado puede ocurrir justo después de la revisión); lo correcto sería que `rekey` tome el candado de la fila y no escriba si ya no existe, o correrlo con el API en mantenimiento. Mientras tanto, correr `rekey` en una hora de poco uso y no repetir la corrida si fue interrumpida.

## Spec 105 — liga del pediatra (ideas para después)

- **Consulta impresa más larga que una hoja** (anotado 2026-12-10, PR 133): una consulta que no cabe en una hoja se parte y la continuación no repite «fecha · médico». Con CSS no se puede repetir; haría falta rehacer los medicamentos como una tabla real con encabezado que se repite por hoja (`table-header-group`). Las que caben en una hoja ya no se parten.
- **Cambiar la vigencia o las secciones de una liga ya creada**: hoy se corta y se crea otra (decisión de la spec).
- **Más de una persona por liga / aviso a la familia cuando el médico la abre**: hoy solo se ve la fecha de la última apertura.
- **Imprimir o guardar la vista del médico como PDF desde la propia liga** más allá del «Imprimir» del navegador.
- **Sección de documentos y estudios (spec 103) en la liga**: se dejó fuera a propósito (archivos cifrados, más superficie).
- **Servir la fuente Figtree desde el propio dominio**: la página `/medico` carga hoy Google Fonts como el resto de la app (la fuente pide la dirección a un tercero, aunque sin el token en la URL: va en el `#`). Servirla local cierra ese rastro.
- ~~**Pruebas de `internal/accountdeletion` intermitentes**~~ — **hecho** el 2026-12-11 en `bugfix/106-pruebas-aislamiento-y-ligas`: el hash de la liga activa del fixture era constante (`'\x01'`) y chocaba con lo que dejó una corrida interrumpida; `RunOnce` tomaba las solicitudes de otros paquetes y de corridas viejas (ahora el reloj del harness arranca 50 años atrás y las ajenas se bloquean con `SKIP LOCKED` durante la prueba).
- **Pruebas que esperan el `error_logs` con `time.Sleep`** (anotado 2026-12-11, bugfix 106): `childdevice/handler_test.go:156`, `illnesslog/illnesslog_test.go:564` y `server/client_errors_router_test.go:81` duermen 200–300 ms a que la goroutine del `Responder` escriba; en un CI lento pueden fallar. Cambiarlas a `require.Eventually` como las de `vaccination`, `childmerge` y `childrecord`.

## Revisión de las 10 reglas de interfaz (anotado 2026-12-27)

Sale de comparar las pantallas con las 10 reglas de «How to unslop your UI, Part 1» (@gkurttech, compartido por Midudev). La
revisión fue **leyendo el código, no con la app abierta**: los saltos de diseño hay que confirmarlos en pantalla. Los textos
falsos al cargar y la fila de doctores ya se corrigieron en `bugfix/109-textos-falsos-al-cargar` (PR 139). Quedó sin evaluar
la regla 9 (comparar con apps reales).

- **Spec de cargas: un solo esqueleto y espacio reservado** (reglas 7 y 10; va primero). **En curso: spec 110, rama `feature/110-esqueletos-de-carga`.** Unas 20 pantallas o secciones muestran «Cargando…» en vez de un esqueleto, y la ficha del niño muestra varios a la vez. Empezar por la ficha del niño, reservando el espacio de lo que llega después: «Cuando lo necesite» (`AsNeededBlock`), próxima cita (`NextAppointmentCompact`), documentos (`DocumentsSection`) y «Resumen del día» (`ChildDetailParts`). Después, las listas de doctores y de ligas para el médico.
- **Spec de limpieza: quitar lo que sobra** (reglas 1, 2, 4, 5 y 6). **Varios de estos elementos vienen de los mocks del dueño: cada uno necesita su visto bueno antes de quitarse.**
  - *Borde de color (1)*: la barra izquierda de `ConsultationCard`; también está en `design-tokens.md` («Tarjeta de consulta»), se cambian juntos.
  - *Texto que sobra (2)*: el aviso «Liga copiada. Pégala en tu chat.» que repite lo que ya dice el botón (si se quita de la vista, conservar el anuncio para lectores de pantalla), el doble «Invitación» y la leyenda larga «Cómo leer el calendario».
  - *Textos simples (4)*: el eslogan «La bitácora médica de tus hijos, en un solo lugar.» en registro e inicio de sesión (`SignupPhone`, `SignupWeb`, `AuthLayout`).
  - *Datos repetidos (5)*: en el inicio web, Familia, Doctores, Planes y Mi cuenta, que ya están en la barra lateral; en la ficha web del niño, «Resumen del día», que repite lo de «Hoy» (**quitarlo ya tiene el visto bueno del dueño, 2026-12-27**; solo el de la ficha, no el de «Mi día»); el total de documentos («Todos 12» y «12 documentos», «12 en total» y «Ver todos (12)»); la concentración y el consultorio, que salen en el subtítulo y otra vez en la lista del detalle de medicina y de doctor; el estado en el historial de citas, en la etiqueta y en el texto.
  - *Etiquetas solo para excepciones (6)*: quitar «Activa» en rutinas y accesos del hijo, y «Pendiente» en invitaciones; se quedan «Pausada», «Terminada» y «Vencida». Una etiqueta señala el estado del registro, nunca si un dato médico está bien o mal (Principio I).
