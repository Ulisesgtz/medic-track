# PediTrack — Lista de lanzamiento a producción

Una sola lista, **en orden**, para pasar de DEV a producción. Cada casilla dice qué hacer y, entre paréntesis, dónde está el
detalle. Este archivo no repite los pasos largos: los enlaza.

- **Quién hace qué**: casi todo lo hace el dueño, en consolas a las que solo él entra (Railway, Cloudflare, Clerk, Mercado
  Pago, R2, Better Stack). Las casillas marcadas **(código)** son cambios en el repositorio y van por PR a `develop`.
- **Secretos**: ningún valor de llave, token ni contraseña se escribe aquí, en un chat ni en el repositorio. Solo nombres
  de variables. En PowerShell se capturan con `Read-Host -AsSecureString`.
- **Al marcar una casilla**, marcarla aquí (commit a `develop`) para que la lista diga siempre dónde vamos.
- Escrita el 2026-12-04 a partir de `DEPLOY.md`, `RESPALDOS.md`, `BACKLOG.md` («Lanzamiento a producción»), `site/` y
  `legal/`. Lo que esos documentos dicen distinto está al final, en «Documentos que hay que corregir».

## Cómo queda producción

| Pieza | DEV (hoy) | Producción |
|---|---|---|
| App (PWA) | Pages `medic-track`, rama `develop`, `dev.pedi-track.com` | **Pages propio** (ver decisión 2), rama `master`, `app.pedi-track.com` |
| API | Railway `medic-track`, rama `develop`, `api-dev.pedi-track.com` | **Proyecto de Railway aparte**, rama `master`, dominio de la decisión 1 |
| Base | Postgres del proyecto de DEV | Postgres del proyecto de producción (nace vacía) |
| Respaldos | servicio `backup`, `BACKUP_ENV=dev` | servicio `backup` en el proyecto de producción, `BACKUP_ENV=prod` |
| Fotos | bucket `peditrack-photos-dev` | bucket `peditrack-photos` |
| Sitio público | Pages `peditrack-site-dev`, `sitio-dev.pedi-track.com` | Pages `peditrack-site`, rama `master`, `pedi-track.com` y `www` |
| Sesión | Clerk de desarrollo (`pk_test_`/`sk_test_`) | Clerk de producción (`pk_live_`/`sk_live_`) |
| Cobro | Mercado Pago de prueba | Mercado Pago de producción |

DEV se queda como está: sigue siendo donde se prueba cada cambio antes de pasarlo a `master`.

---

## Fase 0 · Decisiones (antes de tocar nada)

- [ ] **1. Dominio del API de producción.** Ningún documento lo nombra y lo necesitan `VITE_API_BASE_URL`,
  `PAYMENTS_WEBHOOK_URL`, el monitor de Better Stack y el CSP. Propuesta: `api.pedi-track.com` (ya cubierto por
  `*.pedi-track.com` en `frontend/public/_headers`).
- [ ] **2. Proyecto de Pages de la app de producción.** `DEPLOY.md` («Sitio público y producción», paso 2) dice agregar
  `app.pedi-track.com` al proyecto que ya existe, pero ese proyecto (`medic-track`) despliega `develop`: producción
  serviría lo que está en prueba. Propuesta: **un proyecto nuevo** (p. ej. `peditrack-app`) con rama `master`, y
  `medic-track` se queda para `dev.pedi-track.com`.
- [ ] **3. Fotos en R2 desde el primer día.** La base de producción nace vacía: empezar con R2 evita mudar fotos después.
  Propuesta: sí (Fase 4).
- [ ] **4. Llaves de producción propias.** La llave del dueño y la de comprobación de los respaldos, y la de las fotos:
  ¿nuevas para producción o las de DEV? `RESPALDOS.md` no lo dice. Propuesta: **nuevas**, para que una llave de DEV
  filtrada no abra nada de producción.
- [ ] **5. «Tomada» desde el aviso**: ¿el permiso (válido 24 h) sirve una sola vez? (`BACKLOG.md`, «Lanzamiento a
  producción», pendientes de bugfix/083). Si la respuesta es sí, es un cambio **(código)** antes de la Fase 13.
- [ ] **6. Curvas de la OMS.** Sin el permiso escrito de la OMS, `WHO_GROWTH_REFERENCE_ENABLED` se queda sin poner en
  producción (`DEPLOY.md`, «Curvas de crecimiento»).
- [ ] **7. Blog.** Los tres artículos de `site/content/blog/` tienen `ready: false`: el sitio sale sin blog. ¿Se publica
  alguno?
- [ ] **8. Cómo se pasa `develop` a `master`.** `master` está 320 commits atrás (se quedó en la spec 028, PR #29). El
  primer merge publica de golpe todo lo de las specs 029 a 097 (cobro, familia, respaldos, fotos…). Propuesta: un PR
  `develop → master` revisado como cualquier otro, con el CI completo en verde, el día de la Fase 13.

## Fase 1 · Antes de producción, en DEV

- [ ] **Rotar las llaves de DEV** que se mostraron en un chat: contraseña de Postgres, `CLERK_SECRET_KEY`, `VAPID_*`,
  `REMINDER_ACTION_SECRET`, `OPS_API_KEY`, el token de R2 de `peditrack-photos-dev` y `PHOTO_AGE_IDENTITIES`
  (`BACKLOG.md`, «Lanzamiento a producción»; la llave de fotos con `go run ./cmd/photos rekey --apply`, `RESPALDOS.md`,
  «Cambiar una llave»).
- [ ] **Respaldos de DEV completos**: la comprobación semanal, la restauración de prueba (`RESTAURAR-PRUEBA.local.md`, solo
  en tu equipo), `BACKUPS_ENABLED=true` en el API y borrar la base `peditrack-backups` creada por error (`RESPALDOS.md`,
  «Pasos del dueño» y «Restaurar, paso a paso»).
- [ ] **Fotos de DEV**: «Run now» de `backup` con «fotos: N copiadas» y una restauración de prueba con `restore-photos`
  (`RESPALDOS.md`, «Las fotos»).
- [ ] **Pruebas en un iPhone real, en DEV, con la app instalada**:
  - [ ] Los campos ya no hacen zoom ni la página queda cortada tras guardar una consulta (PR #114).
  - [ ] Tocar el aviso de una toma abre su pantalla con «Tomada» (spec 085).
  - [ ] Instalar desde Safari y activar los avisos con la guía de primeros pasos (spec 071).
  - [ ] Abrir sin señal y ver lo último (spec 067).
  - [ ] Cartilla con foto (spec 046) y acceso del hijo en su teléfono (spec 047).
  - [ ] Después de cada despliegue, la app instalada carga y no se queda en blanco (bugfix/090).
- [ ] **Cobro en DEV**: una suscripción de prueba de Mercado Pago de punta a punta, incluida la invitación de la spec 096
  (`DEPLOY.md`, «Cobro del plan completo»).

## Fase 2 · Cuentas y llaves de producción

- [ ] **Clerk**: instancia de producción de la misma app (`pk_live_`/`sk_live_`) con **Google OAuth con credenciales
  propias** (Clerk no copia la configuración de desarrollo). El dominio y las redirecciones se terminan en la Fase 7.
- [ ] **Mercado Pago**: cuenta vendedora en producción; tener a la mano el Access Token de producción. El webhook va en la
  Fase 8.
- [ ] **R2**: bucket `peditrack-photos` y **dos tokens** limitados a él (lectura y escritura para el API, solo lectura para
  `backup`). `peditrack-backups` ya existe y guarda producción bajo `prod/` (`RESPALDOS.md`, «Las fotos»).
- [ ] **Llaves age** (según la decisión 4): `go run ./cmd/backup keygen` para la del dueño y la de comprobación, y
  `go run ./cmd/photos keygen` para las fotos. Las privadas del dueño y de las fotos se guardan **fuera de todo sistema**
  (`RESPALDOS.md`, «Pasos del dueño» y «Las fotos»).
- [ ] **VAPID y `REMINDER_ACTION_SECRET` nuevas** con el comando de `DEPLOY.md` («2. Claves de los recordatorios»); nunca
  las de DEV.
- [ ] **Resend**: decidir si producción usa una clave de envío propia (recomendado) o la de DEV. El dominio ya está
  verificado (`DEPLOY.md`, «Digest semanal de errores»).
- [ ] **Better Stack**: cuenta (`DEPLOY.md`, «Monitoreo externo»).

## Fase 3 · Railway de producción: base y API

- [ ] **Proyecto nuevo** de Railway con su PostgreSQL (`DEPLOY.md`, «1. Railway: base de datos»).
- [ ] **Servicio del API** desde el repositorio: *Root Directory* `/backend`, **rama `master`**, *Auto deploys* encendido
  (`DEPLOY.md`, «3. Railway: backend»; el healthcheck `/healthz` ya viene en `backend/railway.json`).
- [ ] **Variables del API, antes del primer despliegue**:

  | Variable | Valor |
  |---|---|
  | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
  | `CLERK_SECRET_KEY` | `sk_live_…` de la Fase 2 |
  | `FRONTEND_ORIGIN` | `https://app.pedi-track.com` (sin `/` final) |
  | `CLERK_AUTHORIZED_PARTIES` | `https://app.pedi-track.com` |
  | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `REMINDER_ACTION_SECRET` | las nuevas de la Fase 2 |
  | `RESEND_API_KEY` | la de la Fase 2 |
  | `OPS_API_KEY` | nueva, larga y aleatoria |
  | `TRUSTED_PROXY_HOPS` | `1` (Railway sin Cloudflare delante; `2` si algún día se pone) |
  | Fotos (Fase 4) | `R2_ACCOUNT_ID`, `PHOTOS_R2_BUCKET=peditrack-photos`, `PHOTOS_R2_ACCESS_KEY_ID`, `PHOTOS_R2_SECRET_ACCESS_KEY`, `PHOTO_AGE_IDENTITIES` |

  **Nunca en producción**: `PAYMENTS_DRIVER=fake`, `MAIL_DRIVER=discard`, `PHOTOS_DRIVER=memory`,
  `SWAGGER_ENABLED=true`, `MERCADOPAGO_TEST_PAYER_EMAIL`, y `WHO_GROWTH_REFERENCE_ENABLED=true` sin el permiso de la OMS.
  `APP_ENV_LABEL` va vacía (asunto de los correos «PediTrack»). `PORT` no se pone. Las de Mercado Pago se agregan en la
  Fase 8 (sin ellas el botón dice «Pronto», que es lo correcto hasta entonces). Lista completa: `backend/CLAUDE.md`.
- [ ] **Primer despliegue.** La base vacía se migra sola completa (`0001`–`0044`); la consola debe decir
  `migraciones: al día (44)` (`DEPLOY.md`, «Migraciones»).
- [ ] **Dominio del API** (decisión 1): *Custom Domain* en Railway, puerto 8080, y su registro en el DNS de Cloudflare
  (`DEPLOY.md`, «3. Railway: backend» y «5. DNS»).
- [ ] **Comprobar** con `curl` (`DEPLOY.md`, «6. Comprobar»): `/healthz` responde `ok`, `/catalog/countries` 200, CORS
  acepta `https://app.pedi-track.com`, `/ops/error-logs` sin clave da 404 y `/swagger/index.html` no se sirve.

## Fase 4 · Respaldos y fotos de producción

Después de la Fase 3: la tabla `backup_runs` la crea el API al migrar.

- [ ] **Servicio `backup`** en el proyecto de producción (mismo repositorio, `PEDITRACK_IMAGE=backup`), con
  `BACKUP_ENV=prod`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, las variables `R2_*`, `BACKUP_OWNER_RECIPIENT`,
  `BACKUP_CHECK_IDENTITY`, `PHOTOS_SOURCE_BUCKET=peditrack-photos` y `PHOTOS_READ_*`; cron `0 9 * * *` (03:00 de Ciudad
  de México), *Restart Policy* `Never`, sin dominio público (`RESPALDOS.md`, «Pasos del dueño» y «Las fotos»).
- [ ] **Run now**: la consola dice «respaldo prod listo» y hay una fila `ok` en `backup_runs`.
- [ ] **Comprobación forzada**: `BACKUP_CHECK_WEEKDAY` al día de hoy (UTC), «Run now» y borrar la variable.
- [ ] **Una foto de prueba**: guardar una consulta con foto en producción (con tu cuenta) y ver en el bucket un objeto
  `p/<uuid>`; «Run now» de `backup` dice «fotos: 1 copiadas».
- [ ] **Restauración de prueba** desde tu computadora, con tu llave, de la base y de las fotos (`RESPALDOS.md`, «Restaurar,
  paso a paso» y «Las fotos»).
- [ ] **`BACKUPS_ENABLED=true`** en el API de producción, solo después de lo anterior.

## Fase 5 · La app en `app.pedi-track.com`

- [ ] **Proyecto de Pages de producción** (decisión 2): raíz `frontend`, rama `master`, mismo comando y salida que
  `medic-track` (`DEPLOY.md`, «4. Cloudflare Pages: frontend»).
- [ ] **Variables de build**: `NODE_VERSION=22`, `VITE_API_BASE_URL=https://<dominio de la decisión 1>`,
  `VITE_CLERK_PUBLISHABLE_KEY=pk_live_…`. **Sin** `VITE_PAYMENTS_FAKE` ni `VITE_TEST_ERROR_ROUTE`. Son de build: cambiar una
  pide reintentar el despliegue.
- [ ] **Dominio personalizado** `app.pedi-track.com` en ese proyecto; registro `app` en Cloudflare, *proxied*.
- [ ] **CSP**: si el dominio del API no termina en `pedi-track.com`, sumarlo a `frontend/public/_headers` **(código)**.

## Fase 6 · Sitio público

- [ ] **Pendientes que detienen el build de producción** (`SITE_ENV=production npm run build` en `site/` falla mientras
  existan; los revisa `site/scripts/production-check.ts`): los corchetes `[ ]` de `legal/*.md` y
  `legal/estado.json` con `reviewedByLawyer: true` y la fecha (Fase 11). Los correos de contacto y de privacidad ya
  están en `site/content/site.json`.
- [ ] **Proyecto de Pages `peditrack-site`**: raíz `site`, `npm ci && npm run build`, salida `dist`, rama `master`,
  `NODE_VERSION=22` y `SITE_ENV=production` (`DEPLOY.md`, «Sitio público y producción», paso 1).
- [ ] **Revisar la vista previa** de `develop` (`sitio-dev.pedi-track.com`) antes de pasar a `master`.

## Fase 7 · Clerk de producción: dominio y redirecciones

Después de las Fases 5 y 6.

- [ ] En Clerk de producción: el dominio, las redirecciones permitidas en `app.pedi-track.com` y los registros DNS que
  Clerk pida en Cloudflare (`DEPLOY.md`, «Sitio público y producción», paso 4). El CSP ya permite `clerk.pedi-track.com`.
- [ ] Probar en `app.pedi-track.com`: registro con correo, entrar con Google, cerrar sesión y recuperar la contraseña.

## Fase 8 · Mercado Pago de producción

Después de la Fase 3 (necesita el dominio del API).

- [ ] **Webhook de producción** hacia `https://<API>/payments/webhooks/mercadopago` con los eventos
  `subscription_preapproval`, `subscription_authorized_payment` y `payment` (`DEPLOY.md`, «Cobro del plan completo»).
- [ ] En Railway de producción: `MERCADOPAGO_ACCESS_TOKEN` (de producción), `MERCADOPAGO_WEBHOOK_SECRET` y
  `PAYMENTS_WEBHOOK_URL=https://<API>/payments/webhooks/mercadopago`.
- [ ] **Antes del primer cobro real**: el contador (RFC y facturación), los términos y el aviso de privacidad ya revisados
  (Fase 11).

## Fase 9 · DNS y monitoreo

- [ ] **El día del lanzamiento**, no antes: asignar `pedi-track.com` y `www.pedi-track.com` al proyecto `peditrack-site`
  (registros *proxied*).
- [ ] **Redirect Rule** de `www` a la raíz, `301`, conservando la consulta; comprobar con
  `curl -I https://www.pedi-track.com/planes?x=1` (`DEPLOY.md`, «Sitio público y producción», paso 7). La regla de
  mayúsculas es opcional.
- [ ] **Better Stack**: monitores de `https://pedi-track.com/`, `https://app.pedi-track.com/` y `https://<API>/healthz`
  (palabra `ok`), cada 3 minutos, confirmación desde otra región y aviso por correo; probar el aviso pausando el API unos
  minutos (`DEPLOY.md`, «Monitoreo externo»).

## Fase 10 · Seguridad, revisión final

- [ ] En Railway de producción: `TRUSTED_PROXY_HOPS` correcto (decide si el límite de peticiones ve la dirección real),
  `CLERK_AUTHORIZED_PARTIES` puesta, `MERCADOPAGO_WEBHOOK_SECRET` puesta y `SWAGGER_ENABLED` sin `true` (`BACKLOG.md`,
  pendientes de bugfix/083).
- [ ] Ninguna variable prohibida de la Fase 3 ni de la Fase 5.
- [ ] El repositorio no tiene secretos: el CI pasa y `govulncheck` está limpio en el PR de la Fase 13.

## Fase 11 · Legal

- [ ] **Aviso de privacidad** (`legal/aviso-de-privacidad.md`): quitar los corchetes `[ ]` y poner la fecha. El texto ya está al
  día con las specs 001–107 (2026-12-28); en corchetes queda lo que depende de activar algo: fotos y archivos en R2,
  respaldos, Better Stack.
- [x] **La app pide aceptar los términos y el aviso (código)**: el registro los enlaza y pide el consentimiento expreso para
  datos de salud, con versión y fecha; a las cuentas que ya existían, y cuando un documento cambia, se lo pide al abrir la
  app (spec 111).

**Requisitos para abrir producción** (spec 111; sin las versiones finales, el API de producción ni siquiera arranca):

- [ ] **El abogado contesta si la prueba de la aceptación se conserva cuando alguien borra su cuenta** (FR-020 de la spec
  111). Hoy **se borra junto con la cuenta, de forma provisional**. Si hay que conservarla: qué datos, cuánto tiempo y qué
  dice el aviso de privacidad **(código)**.
- [ ] **Redacción final de las tres casillas**, revisada por el abogado: `backend/internal/legal/texts/consent/`.
- [ ] **Publicar las tres primeras versiones finales** (Términos, Aviso y casillas), después de completar los corchetes y de la
  revisión: `DEPLOY.md`, «Cómo publicar una versión de los documentos» **(código)**.
- [ ] **Railway de producción sin `LEGAL_ALLOW_DRAFTS`**: solo existe en DEV.

- [ ] **Términos y condiciones** (`legal/terminos-y-condiciones.md`): precio con IVA, reembolsos, facturación, titular y
  ciudad.
- [ ] **Privacidad y seguridad** (`legal/privacidad-y-seguridad.md`): sus corchetes.
- [ ] **Revisión del abogado**, incluidas la custodia (un Tutor no puede quitar a otro), los menores (acceso del hijo) y la
  liga para el médico (spec 105: párrafos nuevos del aviso, los términos y «Privacidad y seguridad»).
  Luego `legal/estado.json` con `"reviewedByLawyer": true` y `"date": "AAAA-MM-DD"` **(código)**.
  - Las notas entre corchetes del Aviso (punto 4) y de los Términos (punto 1) dicen que el registro no enlaza los documentos
    ni pide aceptarlos; quedaron atrasadas desde la spec 111, que ya lo hace. Quitarlas o cambiarlas con él.
  - La lista de proveedores del Aviso (punto 5) sale en la página sin los encabezados «Encargado», «Servicio» y «Ubicación de
    servidores», que sí están en `legal/aviso-de-privacidad.md`. Preguntarle si deben verse.
- [ ] **COFEPRIS**: verificación de que la app está exenta (`BACKLOG.md`, «Producto / Legal»).
- [ ] **IMPI**: registro de la marca, clases 9 y 42 (puede seguir en trámite al lanzar). **$2,813.77 por clase con IVA,
  $5,627.54 las dos**: la [tarifa](https://www.gob.mx/cms/uploads/attachment/file/959396/1._Acuerdo.Tarifa_15.03.24.pdf)
  ($2,695.18 + IVA) menos el 10 % de Marca en Línea. La [página del IMPI](https://www.gob.mx/impi/documentos/registro-de-marcas)
  no menciona el descuento: revisar el total antes de pagar.
  - [ ] Decidir con el abogado el titular (persona o empresa) **antes de pagar**.
  - [ ] Repetir la búsqueda fonética de «PediTrack» en [Marcanet 2.0](https://marcanet2.impi.gob.mx/fonetica) (la última es
    del 2026-09-14). Desde el 2027-01-01 el buscador podría pasar a `marcanet.impi.gob.mx`.
  - [ ] Crear la cuenta PASE con CURP, correo y contraseña en el [portal del IMPI](https://eservicios.impi.gob.mx/seimpi/).
  - [ ] En **Marca en Línea → Nueva solicitud**, una solicitud para la clase 9 y otra para la 42
    ([manual](https://marcaenlinea.impi.gob.mx/MarcaEnLinea/resources/pdf/Manual-de-usuario.pdf)).
  - [ ] Pagar cada una dentro del mismo sistema, con tarjeta (no hay un enlace de pago aparte).
  - [ ] Firmar **después de pagar**, con la CURP o la e.firma (no es obligatoria), y guardar los acuses.
  - [ ] Dar seguimiento al expediente: el IMPI responde en 4 a 6 meses.
- [ ] **INDAUTOR**: registro de derecho de autor del código de la app como «programa de computación» (y, si se decide,
  del sitio público y del logo como obra artística, cada uno con su propio pago). El derecho nace al crear la obra; el
  registro da la prueba con fecha de autoría y titularidad (puede seguir en trámite al lanzar). **$367 por obra en 2026.**
  INDARELIN está [suspendido desde el 2026-02-18](https://dof.gob.mx/nota_detalle.php?codigo=5781649&fecha=06/03/2026): el
  trámite va por correo ([ficha INDAUTOR-01-001](https://www.gob.mx/public/tramites/detalleTramite.xhtml?homoclave=INDAUTOR-01-001)).
  - [ ] Con el abogado: a nombre de quién va (persona o empresa, y la cesión si se forma una; inscribirla cuesta $1,927), la
    cesión por escrito del logo si lo hizo alguien más, y cómo describir la autoría humana del código hecho con ayuda de IA.
  - [ ] Confirmar la cuota de 2027 en la [lista de precios](https://www.indautor.gob.mx/servicios/registro/registro.php).
  - [ ] Confirmar al 55 3601 8200 qué muestra del código piden, si se pueden tapar partes y si va una descripción breve. Una
    [guía de la UdeG de 2022](https://abogaciageneral.udg.mx/sites/default/files/adjuntos/guia-de-usuario-registro-de-obra-2022_0.pdf)
    pide las 10 primeras y 10 últimas páginas si pasa de 50; no se encontró en una fuente vigente del INDAUTOR.
  - [ ] Pagar en el banco con la
    [hoja de ayuda](https://www.indautor.gob.mx/documentos/REGISTRO/hoja_de_ayuda/hapINDAUTOR-01-001.pdf): clave de referencia
    `514000810`, cadena de la dependencia `0001001IA10001`. Quizá también en la banca en línea («Pago de DPA») de un
    [banco autorizado por el SAT](https://wwwmat.sat.gob.mx/declaracion/20425/bancos-autorizados-para-recibir-pagos-de-contribuciones-federales);
    el INDAUTOR no lo confirma.
  - [ ] Llenar y firmar a mano el formato [RPDA-01](https://www.indautor.gob.mx/documentos/REGISTRO/formatos/RPDA01.pdf) (y el
    [anexo A1](https://www.indautor.gob.mx/documentos/REGISTRO/formatos/RPDA01A1.pdf) si hay más de un autor).
  - [ ] Enviar formato, comprobante y código en PDF (sin contraseña ni enlaces a la nube) a `registro.obras@cultura.gob.mx`.
  - [ ] Revisar ese correo a diario: si piden correcciones hay **5 días hábiles** o desechan el trámite. Plazo oficial de
    respuesta: 15 días hábiles.
- Los datos del IMPI y del INDAUTOR se consultaron el 2026-12-28. Los dos están en días inhábiles hasta el 2027-01-05:
  presentar desde el 6 de enero.

## Fase 12 · Ensayo general

- [ ] `SITE_ENV=production npm run build` en `site/` termina sin pendientes **(código, lo corre Claude)**.
- [ ] El PR `develop → master` abierto, con el CI completo en verde.
- [ ] En DEV, la última versión de `develop` probada en el iPhone (Fase 1).

## Fase 13 · Lanzamiento

- [ ] **Merge del PR `develop → master`**. Railway (API) y Pages (app y sitio) despliegan solos desde `master`. El orden
  que importa: el API migra antes de atender y el frontend es compatible hacia atrás (`DEPLOY.md`, «Orden de despliegue»).
- [ ] La consola del API dice `migraciones: al día (44)` y `/healthz` responde `ok`.
- [ ] Asignar `pedi-track.com` y `www` al sitio (Fase 9) y comprobar la redirección de `www`.
- [ ] **Recorrido completo en producción con tu cuenta**: registrarse, agregar un hijo, una consulta con foto, marcar una
  toma, activar los avisos en el iPhone, invitar a alguien a la familia.
- [ ] **Primer cobro real** (tu cuenta, MX$499): el plan pasa a «Plan completo» cuando llega el aviso de Mercado Pago, y
  cancelar la renovación lo conserva hasta la fecha pagada.
- [ ] Better Stack en verde.

## Fase 14 · Después del lanzamiento

- [ ] **Search Console**: propiedad de dominio `pedi-track.com` (TXT en Cloudflare), mandar `sitemap.xml` y probar `/planes`
  y `/preguntas-frecuentes` en la prueba de resultados enriquecidos (`DEPLOY.md`, «Sitio público y producción», paso 9).
- [ ] **Analítica**: solo las estadísticas de la zona de Cloudflare; nunca «Web Analytics» ni scripts (paso 8).
- [ ] El primer **digest semanal** de errores llega el lunes a las 08:00, y la cuota diaria de Resend va bien.
- [ ] La primera **comprobación semanal** de respaldos de producción (lunes) sale `ok`.
- [ ] Mover a `BACKLOG.md` lo que quedó para después y borrar este archivo, o dejarlo como registro del lanzamiento.

---

## Documentos que hay que corregir

Al reunir esta lista aparecieron textos desactualizados o que se contradicen. No cambian ningún paso de arriba, pero
confunden si se leen solos.

- `DEPLOY.md`, «Sitio público y producción», paso 2: agregar `app.pedi-track.com` «al proyecto que ya existe» serviría
  `develop` en producción (ver decisión 2).
- `DEPLOY.md`, «Antes de pasar a producción», y `BACKLOG.md`: piden correr `migrate status` «antes del primer merge de la
  spec 091»; la 091 ya está en `develop`.
- `DEPLOY.md`, «Qué falta para producción»: dice que falta decidir el proveedor de correo; ya es Cloudflare Email Routing
  (sección «Correo del dominio»).
- `DEPLOY.md`, «Mantenimiento» y «Respaldos de la base»: dicen que todavía no hay respaldos; están activos en DEV desde el
  2026-11-29.
- `RESPALDOS.md`, «Pasos del dueño»: aplica la migración `0036` a mano; desde la spec 091 la aplica el API, y el servicio
  `backup` va **después** del API.
- `DEPLOY.md`, «Sitio público y producción», y `BACKLOG.md` (spec 080): dicen que faltan `contactEmail` y `privacyEmail`;
  ya están en `site/content/site.json`.
- `BACKLOG.md`, «Lanzamiento a producción»: pone la spec 082 entre los pendientes del aviso de privacidad, pero el aviso
  ya nombra la bitácora; en cambio no nombra el acceso del hijo (spec 047).
- Ninguno de los documentos describe cómo **volver atrás** un despliegue de producción (API, app o sitio) más allá de lo
  que Railway hace solo cuando una migración falla.
