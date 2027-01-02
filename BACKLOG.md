# PediTrack — Backlog

**Solo lo pendiente.** Lo hecho se mueve, con su texto, a `BACKLOG-ARCHIVO.md` en el mismo PR que lo termina; aquí queda una
línea si algo falta. No leas el archivo entero: `grep -n '^##' BACKLOG.md` y abre la sección que toca.
Al empezar un punto se dice su nivel de riesgo (constitución, «Niveles de especificación según el riesgo»).

## Qué sigue, en orden

1. **Avisos e índices** — `specs/115-avisos-e-indices/` (aprobada, riesgo alto). Meta del dueño: 5 000 usuarios; hoy los avisos
   dejan de salir a tiempo desde unas 3 000 familias activas.
2. **Topes de gasto y de abuso**: la spec 114 y los pasos del dueño de «Seguridad antes de abrir al público».
3. **Lanzamiento a producción** (`LANZAMIENTO.md`) y **«Antes del primer cobro real»**.
4. **Modelo de amenazas** y prueba de intrusión externa.

## Pendientes de decisión (preguntas abiertas al usuario)

No se construye nada de esto hasta que el dueño responda.

- **Tope total de espacio por cuenta** en fotos y documentos, y cuánto en cada plan: hoy hay topes por tipo, y los documentos
  del plan completo son los que más espacio permiten.
- **Límite de gasto mensual en Railway**: la cantidad (al llegar, apaga todo).

## Lanzamiento a producción (pendiente, anotado 2026-11-29)

Lo que falta para salir a producción, reunido el 2026-11-29. La revisión final (seguridad, `govulncheck` y `axe` en las E2E)
se hace aparte en `bugfix/083-revision-antes-de-lanzar`; todo lo de aquí queda pendiente.

**Código**

- **Rotar las llaves de DEV** que se mostraron en un chat (Postgres, `CLERK_SECRET_KEY`, `VAPID_*`, `REMINDER_ACTION_SECRET`,
  `OPS_API_KEY`); las de producción se generan nuevas. **También (2026-12-02)**: el token de R2 de `peditrack-photos-dev`
  (`PHOTOS_R2_*`) y la llave de las fotos (`PHOTO_AGE_IDENTITIES`): token nuevo y borrar el viejo; llave nueva al inicio,
  `go run ./cmd/photos rekey --apply` y retirar la vieja (`RESPALDOS.md`, «Rotar la llave de las fotos»).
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

- Completar los corchetes `[ ]` de `legal/*.md` y la revisión del abogado (`legal/estado.json`).
- Verificación de exención de COFEPRIS y registro de marca en el IMPI (ver «Producto / Legal»).

## Consulta y tratamiento

- **«Otro» en los síntomas** (spec 012): hoy solo se eligen del catálogo; falta decidir si se permite escribir uno propio.
- **Convertir una consulta «solo registro» en una con tomas** (anotado 2026-10-01) — la spec 024 la deja fija al crearla (consultas inmutables, spec 004); si hace falta, sería una acción explícita del padre que pida la hora de inicio y genere las tomas desde ahí.
- **Unificar los radios de las esquinas** en `@theme` (los colores ya están; spec 028).

## Prioridad alta

- **Selector de lugar integrado en la cita (Google Places)** (anotado 2026-10-13, spec 044): hoy la cita lleva un campo «Lugar», un enlace «Buscar en Google Maps» (sin llave, solo manda el texto si el padre lo toca) y un campo para pegar la liga de «Compartir». Elegir el lugar dentro de la app con autocompletado y mapa requiere la API de Google Places (llave de Google Cloud con cobro por uso, scripts de Google en la PWA, ajustar la CSP de `frontend/public/_headers` y avisar en el aviso de privacidad que lo que se teclea va a Google). Spec aparte si el dueño lo quiere. (El traslape de fecha y hora de «Próxima cita» en el móvil quedó **resuelto en la spec 044**: apilados.)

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

## Producto / Feature futura

- **Conexión MCP (un asistente de IA consulta PediTrack)** (pregunta del dueño, 2026-12-03; **después del lanzamiento**, por SDD) — un servidor MCP de PediTrack para que el padre conecte su cuenta desde Claude u otro asistente y pregunte «¿qué tomas le faltan hoy a Mateo?» o «¿cuándo es su próxima cita?». Idea de cómo:
  - **Servidor MCP remoto dentro del backend de Go** (transporte Streamable HTTP, p. ej. `/mcp`), sobre los mismos servicios y las mismas reglas de `internal/access` (un Cuidador ve y marca; nadie ve a un hijo ajeno).
  - **OAuth con pantalla de consentimiento** (lo pide la especificación de MCP): qué podrá ver el asistente, revocable desde la app. Confirmar en el plan cómo lo da Clerk.
  - **Primero solo lectura** (hijos, tomas de hoy, tratamientos, citas, cartilla); acciones como marcar una toma, después y con confirmación. **Sin fotos.** Plan completo, límite de peticiones y registro de qué se consultó y cuándo.
  - **Decisiones pendientes antes de la spec**: (1) Principio II — los datos de salud de un menor salen hacia el proveedor de IA que elija el padre: aviso de privacidad y consentimiento muy claros (mismo criterio que el OCR en la nube); (2) Principio I — PediTrack no interpreta, pero el asistente sí puede: las herramientas devuelven solo datos y su descripción dice que no son consejo médico; (3) revisión legal (LFPDPPP, datos sensibles de menores) con el abogado.
- **Cita propia del titular sin consulta** (quedó fuera de la spec 058).
- **Botiquín, lo que falta** (specs 062 y 113): que la cantidad baje sola al marcar tomas, avisos por caducidad, varios botiquines, comparar lo leído con una lista oficial de COFEPRIS (siempre en el teléfono) y probar la lectura con cajas reales.
- **Las consultas solo se editan, nunca se borran** (decisión del dueño, 2026-11-02) — la edición ya existe (spec 051); una consulta completa **no** se elimina. Solo se puede quitar un medicamento sin tomas marcadas al editar (spec 051).
- **Datos del hijo, lo que falta** (spec 064): borrar un hijo sin borrar la cuenta, historial de los valores anteriores y editar los datos del titular.
- **Modo oscuro, lo que falta** (spec 107): guardar la elección en la cuenta, modo oscuro del sitio y del PDF, y el mock de «Apariencia».
- **"Sin receta" en el listado de consultas** — el mock muestra una consulta "Control de peso · sin receta". La
  interfaz ya lo dice cuando una consulta tiene 0 medicamentos (`specs/006-resumen-detalle-hijo/`), pero la spec
  004 exige al menos un medicamento (FR-015) y la foto de la receta (FR-004), así que hoy ese estado no se
  alcanza. Si el producto decide permitir consultas sin receta (control de peso, revisión), hay que relajar esas
  dos reglas en el backend y en el formulario.
- **Plan completo, lo que falta** (decidido el 2026-10-05; el detalle está en el archivo): respuesta legal sobre tutores y menores; permiso de la OMS para las curvas (`WHO_GROWTH_REFERENCE_ENABLED`); gráfica de crecimiento en el PDF, perímetro cefálico y gráfica del titular; resumen semanal; prueba manual de Mercado Pago; CFDI, reembolsos, otras formas de pago y planes mensuales; historial de todos los hijos junto.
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

- **Instancia de producción de Clerk** (`specs/008-autenticacion-cuenta/`) — el desarrollo usa la instancia de
  Desarrollo de Clerk (`pk_test_`/`sk_test_`, sin configuración extra). Al desplegar a producción hay que: crear
  la instancia de Producción de la misma app de Clerk (`pk_live_`/`sk_live_`), apuntarla al dominio real
  (`pedi-track.com`), y **volver a configurar el login con Google ahí** — Clerk no copia la configuración de
  SSO/Integrations de dev a prod, y en prod ya no se usan las credenciales de Google compartidas de Clerk, hay
  que dar de alta credenciales propias en Google Cloud Console.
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

## Escalar a muchos usuarios (anotado 2026-11-08, medido 2027-01-01)

Medido en la computadora del dueño con 200 mil familias sembradas (3 M de tomas), el API limitado a 4 núcleos y Postgres en
el mismo equipo; solo las seis lecturas del inicio, sin red ni teléfonos reales:

| Qué | Hoy | Con la spec 115 |
|---|---|---|
| Inicio | 200–300 peticiones/s, p95 1.4 s | 4 400–4 500 peticiones/s, p95 28 ms |
| Avisos de tomas | 3 000 cuentas × 300 tomas: 17 s por vuelta (hay una cada 30 s) | 200 mil cuentas × 300 tomas: 0.3 s |

**Meta del dueño (2027-01-01): unos 5 000 usuarios.** Con la spec 115 alcanza de sobra; lo que sigue de esta lista solo urge si se
pasa de unos 20 000. (Para 500 mil al día se estimaron 15 600 a la vez y 2 000–2 500 peticiones/s.)

- **Avisos e índices** — spec 115. Después de ella el límite pasa a ser el envío: 500 avisos por vuelta de 30 s y 8 a la vez
  (≈ 1 000 por minuto, y agregar réplicas no suma); lo que no sale en 60 minutos ya no se manda.
- **Conexiones a Postgres**: el API usa el número por omisión (4 o los núcleos que haya) y no hay `statement_timeout`. Con 4
  conexiones rinde 1 800 peticiones/s; con 20, 4 400. Fijarlos por variable de entorno.
- **Costo de Clerk**: con 500 mil usuarios retenidos son unos 8 200 USD al mes, casi todo el gasto. Renegociar o evaluar otro
  proveedor antes de pasar de 50 mil (incluidos en el plan).
- **Borrado de fotos**: la cola borra 100 por minuto y el barrido lista el bucket completo cada día; revisar con millones de
  objetos.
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
- **Segunda revisión de los PR de riesgo alto**: CodeRabbit ya no revisa solo desde el PR 138; lo cubre el agente `revisar` en
  cada PR y `seguridad` en los de riesgo alto. Decidir si además se pide «@coderabbitai review» a mano o se paga un plan.

El repositorio es **público**: los hallazgos sin corregir del modelo de amenazas y de la prueba de intrusión no se escriben
aquí ni en `specs/`; van en un lugar privado.

La prueba de carga y el límite de peticiones por réplica están en «Escalar a muchos usuarios», arriba.

- **Quitar siempre la ubicación de las fotos** (anotado 2027-01-02): al reducirlas (`shrinkPhoto.ts`) se pierden los datos ocultos,
  como el lugar donde se tomaron, pero si se sube la original (un HEIC que el navegador no abre, o una que no quedó más ligera)
  pueden ir incluidos. Quitarlos también ahí, sin volver ilegible la foto, y decidir si el servidor lo repite por si alguien se
  salta la app. Aplica a recetas, cartilla, botiquín y fotos de estudios; ver también los PDF. Riesgo alto: cambia qué se guarda.

**Gasto y saturación** (revisión del 2027-01-01; los topes de la app son la spec 114). Pasos del dueño:

- **Límite de gasto en Railway** (Workspace → Usage): correo de aviso y límite duro. El límite duro **apaga todo** al llegar;
  ponerlo al doble o triple de un mes normal. Es lo único que garantiza un máximo.
- **Avisos de gasto en Cloudflare** (Billing → Notifications) para R2, que no tiene tope duro.
- **Proxy de Cloudflare delante del API** (ver «Spec 033», abajo): frena ataques de volumen que la app no puede parar sola.
  Al activarlo, `TRUSTED_PROXY_HOPS=2` y cerrar la entrada directa por el dominio de Railway.
- **Endurecer la verificación de la sesión contra peticiones inválidas en masa** (riesgo alto, su propia spec; el detalle no se
  escribe aquí porque el repositorio es público).

## Ideas de la revisión de la app (anotado 2026-11-10)

Salieron de una revisión de lectura del backlog, la constitución, las rutas del API, el service worker y `DEPLOY.md`
(no se corrió la app). **Nada está decidido ni tiene spec**: son candidatas para priorizar. Todas respetan el
Principio I (la app guarda lo que el padre escribe; nunca evalúa ni sugiere).

### Antes del primer cobro real (riesgo, no funciones)

- **Respaldos, pasos del dueño** (`RESPALDOS.md`): probar la comprobación semanal; una restauración de prueba con su llave; `BACKUPS_ENABLED=true` en el API; borrar la base `peditrack-backups` creada por error; lo mismo en producción con `BACKUP_ENV=prod`. **Antes del primer cobro real.** Después: respaldo continuo (WAL).
- **Cuenta, lo que falta** (spec 070): borrar a un solo hijo y pasar los hijos a un Tutor cuando la dueña se va; revisar con el contador qué se guarda de los cobros.
- **Monitoreo, lo que falta** (spec 072): dar de alta Better Stack (paso del dueño, `DEPLOY.md`), mapas de fuente privados, aviso inmediato de errores del cliente y métricas de rendimiento del frontend.

### Producto

- **Medicamento «en caso de», lo que falta** (spec 095): registrarlo desde el teléfono del hijo, verlo en el calendario y en la bitácora, el bloque en el inicio y el OCR sin numerar.
- **Marcar tomas sin conexión** (etapa 2 de la spec 067, con su propia spec): guardar la marca en el teléfono y mandarla al volver; la primera marca gana.
- **Pendientes del dueño de la spec 067** (anotado 2026-11-11): (1) mencionar en el **aviso de privacidad** que la app
  instalada en el teléfono guarda en él, por 7 días, lo que la persona ya vio (sin fotos) y que se borra al cerrar
  sesión; (2) **probar en un iPhone real** con la app instalada en modo avión (`specs/067-ver-app-sin-conexion/quickstart.md`
  §7); (3) aprobar los textos de `contracts/ui.md` («Sin conexión · datos de las 08:15», «Necesitas conexión para abrir
  PediTrack», «Marcar necesita conexión. Tu marca no se guardó.»).
- **Lo que la spec 066 dejó fuera** (anotado 2026-11-11): preguntar antes de descartar también con el botón «atrás» del sistema, con un enlace de la barra lateral web o al cerrar la pestaña (hoy no pregunta; necesitaría el bloqueo de navegación del router y `beforeunload`); hacer inmediatas las demás acciones (pausar, finalizar, «Tus avisos», marcar una cita), y que «Agregar hijo» pregunte al cerrar con datos.
- **Directorio de doctores: ligar en lote las consultas de un nombre a un doctor que ya existe** (hoy solo desde cada consulta; «Agregar desde tus consultas» no lista los nombres que ya son exactamente el de un doctor, para no crear duplicados; anotado 2026-12-05, revisión del PR 124).
- **Lo que la spec 099 (directorio de doctores) dejó fuera** (anotado 2026-12-05; el directorio ya existe): selector de lugares con Google Places (llave, cobro y scripts de terceros; hoy hay un enlace «Buscar … en Google Maps» que solo manda el lugar si el padre lo toca), importar doctores desde los contactos del teléfono, compartir un doctor con otra familia y el canal B2B2C con pediatras. Pendientes del dueño: el aviso de privacidad (datos de contacto de terceros) (las desviaciones de `specs/099-directorio-doctores/referencia/desviaciones.md` se aprobaron el 2026-12-08).
- **Selección en azul: casos que quedaron fuera de la spec 078** (decisión del dueño, 2026-11-20). La spec 078 pasa la opción
  elegida de los controles de la tinta oscura al azul de acción; por ahora se dejaron igual, para revisarlos después: (1) la
  celda del **día elegido del calendario del tratamiento** (tinta con puntos de colores encima, spec 022); (2) las **pestañas
  Peso / Talla** y la tabla **Niña / Niño** de crecimiento (la activa lleva borde de acción sobre blanco); (3) el borde de
  **«Tu plan actual»** en Planes (estado informativo, no un control).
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

- **E2E de avisos por persona de la próxima cita** con dos sesiones (como `familia-recordatorios.spec.ts`; el reclamo está cubierto por pruebas del backend).
- **E2E de avisos por persona de suplementos** con dos sesiones (`suplementos-recordatorios.spec.ts`, como `familia-recordatorios.spec.ts`).
- **Proxy de Cloudflare delante del API** (opcional, spec 037): **el DNS de `pedi-track.com` ya está en Cloudflare desde el 2026-10-11** (el dominio sigue registrado y se renueva en HostGator), pero `api-dev` está en **DNS only** a propósito: el límite de peticiones lo hace el propio API (`internal/ratelimit`) y con el proxy activo habría que subir `TRUSTED_PROXY_HOPS` a 2 y revisar el certificado de Railway. Activarlo daría WAF y protección contra DDoS; no urge.
- **Endurecimientos que quedaron de la revisión de seguridad** (spec 037, sin urgencia; el resto —validar la foto en el servidor, `CLERK_AUTHORIZED_PARTIES` y no seguir redirecciones del Web Push— ya se hizo): (1) un tope de consultas con foto por cuenta (cada foto pesa hasta ~8 MB en la base); (2) que `InvitationPage` quite el `#token` de la barra de direcciones, lo que obliga a decidir dónde vive el token al recargar (hoy solo `sessionStorage` cuando no hay sesión); es de bajo valor porque el token solo sirve con el correo invitado ya verificado; (3) `UpsertDevice` mueve un `endpoint` a la cuenta que lo registra, **a propósito** (un navegador compartido recuerda a una sola cuenta); solo importaría si el `endpoint`, hoy un secreto largo, dejara de serlo.
- **Invitaciones por correo, lo que falta** (spec 040): remitente propio, aviso a la dueña cuando alguien acepta y recordatorio de las que no responden, purgar `mail_daily_counts`, decidir el plan de Resend y pasar la cola de memoria a una tabla.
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

## Spec 082 — bitácora de temperatura y síntomas (ideas para después y pendientes, anotado 2026-11-28)

- **Anotar sin conexión** — hoy la bitácora se **ve** sin señal (spec 067, etapa 1) pero «Anotar» dice «Anotar necesita conexión.». Guardar la anotación en el teléfono y mandarla al volver pide decidir qué pasa con una hora ya pasada, con el tope de 5000 y con dos dispositivos; va junto con la etapa 2 de «Ver la app sin conexión» (marcar tomas sin conexión).
- **Episodios de enfermedad** — agrupar las anotaciones en «Gripe de diciembre» con inicio y fin, para verlas por episodio y no solo por día. Hoy la lista es una sola línea de tiempo por persona y la liga opcional a una consulta es la única agrupación. Es una entidad nueva (la spec 082 la descartó por Principio V): se retoma si la familia la pide.
- **La gráfica de temperatura en el PDF** — el PDF lleva las anotaciones del periodo (casilla «Incluir la bitácora»), pero no la gráfica. Dibujarla con `@react-pdf/renderer` (SVG) y que repita lo que ya está en la lista, sin líneas de referencia.
- **Avisos para tomar la temperatura** — recordar «anotar la temperatura» cada cierto tiempo durante la enfermedad. Choca con el Principio I si el texto sugiere vigilar o actuar; si se hace, el aviso solo dice que es la hora que el padre eligió, como los de suplementos, y es por persona y apagable.

## Spec 080 — sitio público (ideas para después, anotado 2026-11-24)

- **Capturas reales en el sitio público.** Hoy las pantallas del sitio (`site/src/ui/art/`) están **dibujadas** con datos de ejemplo, como en el mock de la spec 112. Cuando haya capturas reales de la app, cambiarlas (con su texto alternativo y sin datos de ninguna familia) y medir de nuevo el peso de la página.
- **Paquete compartido de tokens entre `site/` y `frontend/`.** El sitio **copia** el `@theme` de la app y una prueba (`site/src/sync.test.ts`) falla si difieren. Si los tokens empiezan a cambiar seguido, pasarlos a un paquete compartido (workspace) en vez de copiarlos; obliga a reestructurar `frontend/` y su CI.
- **Publicar el sitio** (pasos del dueño): correos de contacto en `site/content/site.json`, corchetes y revisión legal de `legal/*.md`, artículos en `ready: true` y los pasos de `DEPLOY.md`.

## Spec 085 — «Tomada» al tocar el aviso (pendiente del dueño, anotado 2026-11-30)

- **Probar en un iPhone real (SC-004)**: con la PWA instalada y los recordatorios activos, tocar el **cuerpo** del aviso de una toma abre `/toma` con «Tomada» / «Realizado»; el botón «Tomada» del propio aviso sigue marcando sin abrir nada. Las E2E no pueden recibir un push: guardan el aviso y abren la pantalla como lo haría el service worker (y WebKit de Playwright olvida lo que una ventana escribe en el caché al cambiar de documento, por eso se abre dentro del mismo documento).

## Spec 103 — Documentos y estudios (anotado 2026-12-07)

- **Documentos en el PDF del historial** (spec 050): hoy solo se guardan y se descargan con «Descargar todos mis datos».
- **Buscar dentro de los documentos** desde el Historial (título, nota, lugar).
- **Ligar un documento a una consulta** (un estudio que se pidió en una consulta).
- **`cmd/photos rekey` puede devolver al bucket un objeto que se estaba borrando** (anotado 2026-12-07, de la revisión del PR 129; ya existía con las fotos y ahora alcanza también a los archivos de los documentos). `rekey` lee la lista de objetos vivos, descifra uno con la llave vieja y lo reescribe con el mismo nombre (`reseal`/`rewrite` en `internal/photos/rekey.go`). Si entre la lectura de la lista y la escritura la familia borra el documento o la foto, la cola `photo_object_deletions` ya pudo borrar el objeto y `rekey` lo vuelve a subir: queda un objeto huérfano, sin fila que lo nombre. **Lo limpia el barrido diario** (`photos.Sweeper`: encola los objetos sin referencia de más de 24 h, y el borrador los quita), así que el huérfano dura a lo más un par de días en el bucket; la única secuela es que la copia de respaldo pudo copiarlo y la conserva 183 días, como a cualquier foto borrada. No se arregló con una revisión «¿sigue referenciado?» después de escribir porque seguiría siendo una carrera (el borrado puede ocurrir justo después de la revisión); lo correcto sería que `rekey` tome el candado de la fila y no escriba si ya no existe, o correrlo con el API en mantenimiento. Mientras tanto, correr `rekey` en una hora de poco uso y no repetir la corrida si fue interrumpida.

## Spec 105 — liga del pediatra (ideas para después)

- **Consulta impresa más larga que una hoja** (anotado 2026-12-10, PR 133): una consulta que no cabe en una hoja se parte y la continuación no repite «fecha · médico». Con CSS no se puede repetir; haría falta rehacer los medicamentos como una tabla real con encabezado que se repite por hoja (`table-header-group`). Las que caben en una hoja ya no se parten.
- **Cambiar la vigencia o las secciones de una liga ya creada**: hoy se corta y se crea otra (decisión de la spec).
- **Más de una persona por liga / aviso a la familia cuando el médico la abre**: hoy solo se ve la fecha de la última apertura.
- **Imprimir o guardar la vista del médico como PDF desde la propia liga** más allá del «Imprimir» del navegador.
- **Sección de documentos y estudios (spec 103) en la liga**: se dejó fuera a propósito (archivos cifrados, más superficie).
- **Servir la fuente Figtree desde el propio dominio**: la página `/medico` carga hoy Google Fonts como el resto de la app (la fuente pide la dirección a un tercero, aunque sin el token en la URL: va en el `#`). Servirla local cierra ese rastro.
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
