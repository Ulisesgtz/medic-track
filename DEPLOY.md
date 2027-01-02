# Despliegue de pruebas

Dos formas de probar PediTrack desde el teléfono:

1. **Entorno DEV desplegado — `https://dev.pedi-track.com`** (desde 2026-10-05): fijo, con HTTPS y el backend siempre
   encendido, para que otras personas prueben. Sale de la rama `develop`. Ver "Entorno DEV (desplegado)" más abajo y, para
   quien lo prueba, `PROBAR.md`.
2. **Túnel HTTPS temporal hacia tu PC** (decidido 2026-09-28): para revisar lo que estás desarrollando y aún no está en
   `develop`, sin hosting. Ver la sección siguiente.

## Prueba con túnel (para lo que aún no está en `develop`)

El teléfono solo llega al frontend que corre en tu PC, por un túnel HTTPS gratuito de Cloudflare
(`cloudflared`, sin cuenta). El frontend reenvía `/api/*` al backend local (`vite.config.ts`), así que basta **un solo
túnel** y no hay CORS.

1. **Backend** corriendo en tu PC (`backend/`, con `DATABASE_URL` y `backend/.env.local`, que ya tiene
   `CLERK_SECRET_KEY` y las claves de recordatorios).
2. **Frontend**, en `frontend/`, una de dos:
   - `npm run preview:tunnel` — compila como en producción y sirve en el puerto **4173**. **Úsalo para el teléfono**:
     el service worker es el real (el de desarrollo es un módulo y algunos navegadores móviles no lo aceptan).
     Después de cambiar código hay que volver a correrlo.
   - `npm run dev:tunnel` — el de desarrollo (puerto **5173**), con recarga en vivo; bien para revisar pantallas.
   Los dos usan `VITE_API_BASE_URL=/api` (`frontend/.env.tunnel`) y la llave de Clerk de `frontend/.env.local`.
3. **Túnel**: `cloudflared tunnel --url http://localhost:4173` (o `5173`). Imprime una dirección
   `https://<algo>.trycloudflare.com`: ábrela en el teléfono.
4. **iPhone**: Safari → esa dirección → Compartir → **Agregar a inicio**, y abre la app desde el ícono (los recordatorios
   solo funcionan así en iPhone). **Android**: Chrome, instalarla es opcional.

Tener en cuenta:

- **La dirección cambia cada vez** que reinicias `cloudflared`: hay que volver a instalar la app en el iPhone y volver
  a activar los recordatorios. (Una dirección fija la da el entorno DEV de más abajo, o una cuenta de ngrok.)
- **Los recordatorios salen de tu PC**: el backend debe estar corriendo (y la PC encendida, sin suspenderse) a la hora
  de la toma. El aviso llega al teléfono por el servicio de avisos del navegador aunque el túnel esté cerrado; lo que
  necesita el túnel es tocar el aviso o "Tomada".
- Clerk sigue en modo desarrollo y funciona con la dirección del túnel. Vite solo acepta los dominios de túnel
  `*.trycloudflare.com` y `*.ngrok-free.app` (`allowedHosts`).
- Todo lo que hagas en el teléfono va a tu base de datos local.

---

# Entorno DEV (desplegado)

Entorno de pruebas fijo, con HTTPS y el backend siempre encendido (los recordatorios de la spec 011 lo necesitan), para que
otras personas prueben PediTrack sin depender de tu PC. **No es producción**: usa las llaves de *desarrollo* de Clerk, una
base de datos de pruebas y sale de la rama `develop` (la constitución reserva `master` para producción). Montado el
2026-10-05.

| Pieza | Dónde | Dirección |
|---|---|---|
| Frontend PWA (`frontend/`) | Cloudflare Pages, proyecto `medic-track` | `https://dev.pedi-track.com` (también `https://medic-track.pages.dev`) |
| Backend Go (`backend/`) | Railway, servicio `medic-track` (`backend/Dockerfile` + `backend/railway.json`) | `https://api-dev.pedi-track.com` (también `https://medic-track-production.up.railway.app`) |
| Base de datos | Railway, servicio PostgreSQL del mismo proyecto | red interna de Railway |
| DNS | **Cloudflare** (desde el 2026-10-11; el **registro y la renovación del dominio siguen en HostGator**, solo cambiaron los nameservers a `clint.ns.cloudflare.com` y `tricia.ns.cloudflare.com`) | `dev`, `api-dev` (**DNS only**), `_railway-verify.api-dev`, el correo (Email Routing) y la raíz/`www` |
| Autenticación | instancia de **desarrollo** de Clerk (`pk_test_…` / `sk_test_…`) | — |

- **Despliegue automático:** cada push o merge a `develop` redespliega el backend (Railway, *Auto deploys*) y el frontend
  (Cloudflare Pages). Railway puede esperar al CI (*Wait for CI*).
- **Para quien lo prueba:** `PROBAR.md` (instalación en iPhone y Android, y qué probar).

## Orden de despliegue (importante)

1. **Migraciones: ya no hay paso manual.** El backend las aplica solo al arrancar, en orden y una sola vez cada una, antes de atender peticiones (spec 091; ver «Migraciones» abajo). Si una falla, el despliegue nuevo no arranca y Railway deja la versión anterior. Datos que conviene saber de las que ya se aplicaron: la `0018` **rellenó** `dose_reminders` con lo que ya se había avisado (`reminder_sent_at`) para que no se reenviara ningún aviso; la `0022` **convirtió en actividades** las rutinas «cada N horas» que ya existían y quitó las columnas `interval_hours` y `first_time`; los avisos «Antes de empezar» cambian de versión cuando el texto cambia (cada cuenta lo ve una vez más).
2. **Backend después** (el *healthcheck* es `GET /healthz`, que solo pide que el proceso viva y que la base responda; spec 072).
3. **Frontend al final.** El backend es compatible hacia atrás con el frontend anterior; al revés no.

## Migraciones (spec 091)

Las migraciones (`backend/migrations/NNNN_nombre.sql`, dentro del binario) **se aplican solas cuando arranca el backend**: toma un candado en la base (dos copias nunca migran a la vez), aplica en orden las que falten, cada una en su propia transacción junto con su fila en `schema_migrations`, y solo entonces empieza a atender. Con la base al día no hace nada y tarda menos de un segundo. En la consola de Railway se lee `migraciones: aplicada 0044_nombre (120 ms)` y `migraciones: al día (44)`.

- **La primera vez en DEV** (la base ya tiene la `0001` a la `0043` aplicadas a mano y no tiene `schema_migrations`): el arranque comprueba que existan los objetos característicos de cada una y, si están todos, **las reconoce sin ejecutarlas** (`migraciones: reconocidas 0001–0043 (ya estaban)`). Si falta alguno, el backend no arranca y dice cuál; no escribe nada. Antes del primer merge de esta funcionalidad, corre `status` contra DEV (más abajo).
- **Si un despliegue falla por una migración**: la transacción se deshace (la base queda como estaba), el proceso termina con código 1 y Railway **deja corriendo la versión anterior**. La consola dice `migraciones: falló la 0044_nombre: 42P01 …` (solo el código y el mensaje de Postgres, nunca los valores) y queda una fila `job:startup` en `error_logs`. Arréglalo **con una migración nueva** (o corrigiendo la fallida mientras nunca se haya aplicado en ningún ambiente); **no edites** una migración ya publicada: el arranque lo detecta (huella distinta) y se niega a seguir.
- **Agregar antes que quitar**: la versión anterior del backend sigue atendiendo unos minutos con el esquema nuevo (hasta que Railway la reemplaza). Por eso una migración solo **agrega** (tablas, columnas con valor por omisión o nulas, índices); quitar o renombrar una columna se hace en **dos despliegues**: primero un backend que ya no la use y, después, la migración que la quita.
- **Una migración nueva no lleva `BEGIN;` ni `COMMIT;`** (el aplicador ya la envuelve en una transacción) y el nombre es `NNNN_nombre.sql` con el número siguiente. El job «Migraciones» de cada PR revisa esto y avisa si el PR trae una.
- **Migración manual**: si una migración no debe correr sola (un `UPDATE` enorme, un `CREATE INDEX` que conviene hacer en una ventana), su **primera línea** es exactamente `-- peditrack:manual`. El arranque aplica lo anterior y **no arranca** hasta que la apliques tú (`apply --include-manual`, abajo).
- **Comandos** (desde `backend/`, con `DATABASE_URL` en el entorno; nunca imprimen la URL):
  - `go run ./cmd/migrate status`: solo lee. Lista cada migración (aplicada, reconocida, pendiente, pendiente · MANUAL, CAMBIÓ, más nueva) y, contra una base sin registro, dice qué haría el arranque. Código 1 si encuentra un problema.
  - `go run ./cmd/migrate apply [--include-manual]`: lo mismo que hace el arranque; con la bandera aplica también las manuales. Es lo que usan el CI y `scripts/e2e-local.sh`.
  - Para pasar la URL **pública** de DEV sin que se vea ni quede en el historial (PowerShell; en Railway: *Postgres → Database → Connect → Public Network*):

    ```powershell
    cd C:\Users\spink\wt084\backend
    $s = Read-Host -AsSecureString 'DATABASE_URL'; $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
    go run ./cmd/migrate status
    ```
- `cmd/photos` (`migrate`, `rekey`) y `cmd/accounts` (`reconcile-deleted`) se niegan a correr contra una base a la que le falta una migración: `a la base le falta la 00NN: despliega el API o corre go run ./cmd/migrate apply`.
- Variable opcional: `MIGRATE_LOCK_TIMEOUT` (por omisión `2m`): cuánto espera una copia a que otra termine de migrar antes de rendirse.

## Cómo se montó

### 1. Railway: base de datos
1. En Railway, **New Project → Database → PostgreSQL**. Región US East o US West (no hay región en México).
2. Servicio **Postgres → Settings → Networking → TCP Proxy** (puerto **5432**) y pulsa **Deploy** (Railway deja el cambio
   en cola, «Apply changes»). Con eso aparece el acceso público.
3. **Las migraciones no se aplican a mano**: el backend crea y actualiza el esquema al arrancar (sección «Migraciones»). Para ver o aplicar el esquema antes de desplegar, usa `go run ./cmd/migrate status` / `apply` con la dirección **pública** (host `…proxy.rlwy.net` con puerto de 5 dígitos, no la interna `postgres.railway.internal`, que solo existe dentro de Railway) de **Postgres → Database → Connect → Public Network → Connection URL**. Comprueba al final con `select count(*) from symptoms;` → **23**. Para consultas sueltas con `psql` (por ejemplo dar el plan de pago, más abajo), en Git Bash con la URL entre **comillas simples** (nunca pegues el texto con `${{…}}` de la pestaña *Variables*: son referencias que solo entiende Railway): `export RAILWAY_DB='<Connection URL de Public Network>'` y `export PGCLIENTENCODING=UTF8`.

### 2. Claves de los recordatorios
Genera claves **nuevas** para este entorno (no reutilices las de `backend/.env.local`):

```bash
node -e "
const c = require('crypto');
const k = c.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = k.publicKey.export({ format: 'jwk' }), priv = k.privateKey.export({ format: 'jwk' });
console.log('VAPID_PUBLIC_KEY=' + Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]).toString('base64url'));
console.log('VAPID_PRIVATE_KEY=' + priv.d);
console.log('REMINDER_ACTION_SECRET=' + c.randomBytes(32).toString('base64url'));
"
```

Guárdalas **solo en Railway**. No las pegues en el repo, en un chat ni en una captura de pantalla.

### 3. Railway: backend
1. Instala la app de Railway en GitHub: https://github.com/apps/railway-app/installations/new → tu cuenta → *Only select
   repositories* → `medic-track`. Sin eso Railway no ve el repo (`Could not load branches`).
2. En el mismo proyecto, **New → GitHub Repo → `Ulisesgtz/medic-track`**.
3. **Settings:** *Root Directory* `/backend` (usa `backend/Dockerfile` y `backend/railway.json`) y *Branch connected to
   production* `develop`. Opcional: *Wait for CI*.
4. **Variables** (todas antes del primer despliegue: el API no arranca sin `CLERK_SECRET_KEY`):

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (referencia a la base, por la red interna; aquí sí va así) |
   | `CLERK_SECRET_KEY` | la `sk_test_…` de la instancia de desarrollo |
   | `FRONTEND_ORIGIN` | `https://dev.pedi-track.com` (exacta, sin `/` al final: es el **único** origen que acepta CORS) |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `REMINDER_ACTION_SECRET` | las del paso 2 |
   | `VAPID_SUBJECT` | un correo de contacto |
   | `OPS_API_KEY` | (opcional, spec 021) una clave **larga y aleatoria** (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`): abre `GET /ops/error-logs` (`Authorization: Bearer …`). Sin ella esas rutas no existen. No uses la de tu PC |
   | `ERROR_LOGS_RETENTION_DAYS` | (opcional, spec 021) 90 por omisión; **no dejes la variable vacía**, bórrala |

   `PORT` no se pone: Railway la define. Réplicas: **1**.
5. **Deploy.** En *Deployments* el build del `Dockerfile` tarda 1 a 3 minutos y termina con el healthcheck en verde.
6. **Settings → Networking:** *Generate Domain* (da `…up.railway.app`) y **+ Custom Domain** → `api-dev.pedi-track.com`
   (puerto 8080). Railway muestra *Show DNS records* con dos registros (CNAME y TXT de verificación); el valor del TXT sale
   cortado en la ventana: cópialo entero con el icono de copiar.

### 4. Cloudflare Pages: frontend
1. **Workers & Pages → Create → Pages → Import an existing Git repository** (no *Workers*; el enlace de Pages está al
   final de la pantalla de creación). Da acceso a `medic-track` a la app de Cloudflare en GitHub si lo pide.
2. Build: *Production branch* `develop`, *Root directory* `frontend`, *Build command* `npm run build`, *Build output
   directory* `dist`.
3. **Variables de entorno (Production):**

   | Variable | Valor |
   |---|---|
   | `NODE_VERSION` | `22` |
   | `VITE_API_BASE_URL` | `https://api-dev.pedi-track.com` |
   | `VITE_CLERK_PUBLISHABLE_KEY` | la `pk_test_…` de la **misma** instancia de Clerk que la `sk_test_…` del backend |

   Son variables de *build*: si las cambias, **vuelve a desplegar** (*Deployments → Retry deployment*). Cambiarlas no
   basta.
4. **Custom domains → Set up a custom domain → `dev.pedi-track.com` → «My DNS provider» → Begin CNAME setup.** No
   elijas *Cloudflare DNS / Begin DNS transfer* (movería todo el DNS del dominio). Cloudflare muestra el CNAME a crear.

`vite build` también escribe `dist/version.json` y `public/_headers` lo sirve con `Cache-Control: no-store`: con eso la
app instalada sabe que hay una versión nueva y muestra «Hay una versión nueva · Actualizar» (spec 017). Sin un
`404.html`, Pages sirve `index.html` para cualquier ruta (SPA) y el service worker queda en `/sw.js`. Las rutas del teléfono
del hijo son la excepción: `/hijo` y `/hijo/hoy` salen de `hijo.html` y `hijo/hoy.html`, que el build escribe con el
manifiesto del hijo (así la app que el niño agrega a su pantalla de inicio abre en `/hijo` y no en el login de los padres).

### 5. DNS
> **Desde el 2026-10-11 el DNS está en Cloudflare**, no en HostGator: los registros de abajo se administran en Cloudflare (*Domains → `pedi-track.com` → DNS*). En HostGator solo quedan el registro del dominio, su renovación y los nameservers apuntando a Cloudflare (*Configurar dominio → Cambiar plataforma → Otra plataforma*). `api-dev` va en **DNS only** (nube gris), `dev` en *Proxied*. Lo que sigue es el procedimiento original en HostGator, que sirve como referencia de los valores.

En `cliente.hostgator.mx` → **Dominios** → `pedi-track.com` → **Configurar dominio** → elige **«Sin alojamiento (apenas Zona
de DNS)»** → **«Editar Zona avanzada de DNS»**. **No uses «Cambiar plataforma» ni las plataformas de correo** de esa pantalla:
reescriben el DNS y los registros MX. Solo **agrega** (no borres ni edites los que ya existen: `A`, `MX`, `ftp`, `www`,
`mail`…). Clase `IN`, TTL `3600` (o el que ofrezca el panel):

| Tipo | Nombre | Valor |
|---|---|---|
| CNAME | `dev` | `medic-track.pages.dev` |
| CNAME | `api-dev` | el destino que muestra Railway (`xxxx.up.railway.app`) |
| TXT | `_railway-verify.api-dev` | el `railway-verify=…` **completo** que muestra Railway |

Si el panel pide el nombre completo, usa `dev.pedi-track.com.` (con punto final); si lo duplica
(`dev.pedi-track.com.pedi-track.com`), bórralo y créalo con el nombre corto. La propagación tarda de minutos a unas horas;
los certificados HTTPS salen solos (Cloudflare y Railway) cuando ven el DNS.

### 6. Comprobar

```bash
curl https://api-dev.pedi-track.com/catalog/countries                # 200 y la lista de países
curl https://dev.pedi-track.com/version.json                         # 200 y {"version":"…"}
curl -i -X OPTIONS https://api-dev.pedi-track.com/accounts/me \
  -H "Origin: https://dev.pedi-track.com" -H "Access-Control-Request-Method: GET"   # access-control-allow-origin: https://dev.pedi-track.com
curl -o /dev/null -w "%{http_code}\n" https://api-dev.pedi-track.com/ops/error-logs   # 404 sin la clave
```

Luego abre `https://dev.pedi-track.com` en la PC: registro, login y home funcionan (Clerk mostrará que está en modo
desarrollo; es normal). En el teléfono sigue `PROBAR.md` (instalar, **Activar recordatorios**, y una toma para dentro de
3 a 5 minutos con la app cerrada; prueba también «Tomada» y tocar el aviso: es el `quickstart.md` de la spec 011).

## Mantenimiento

- **Cambiar una variable del backend** (Railway → Variables): Railway redespliega solo. **Una del frontend** (Cloudflare):
  hay que reintentar el despliegue.
- **Un solo origen de CORS:** `FRONTEND_ORIGIN` solo acepta uno. Para probar con otra dirección (p. ej.
  `medic-track.pages.dev`) cámbiala temporalmente y devuélvela.
- **Rotar secretos** si alguna llave se mostró en un chat, una captura o un repositorio: la contraseña de Postgres
  (regenerar credenciales del servicio; `DATABASE_URL` es una referencia y se actualiza sola), `CLERK_SECRET_KEY` (panel de
  Clerk; actualízala también en `backend/.env.local` y en el secreto `CLERK_SECRET_KEY` de GitHub Actions),
  `VAPID_*`/`REMINDER_ACTION_SECRET` (genera un juego nuevo con el comando del paso 2 y reemplázalo; las suscripciones
  push existentes dejan de servir y cada persona vuelve a pulsar **Activar recordatorios**) y `OPS_API_KEY`.
- **Dar el plan de pago (premium) a quien prueba** (spec 029): no hay pantalla ni endpoint, se hace en la base (conéctate
  como en el paso 1, con `PGCLIENTENCODING` y `RAILWAY_DB`). La persona debe haber creado ya su cuenta; si no, responde `UPDATE 0`:

  ```bash
  psql "$RAILWAY_DB" -c "UPDATE accounts SET plan = 'paid' WHERE lower(email) = lower('correo@ejemplo.com');"
  psql "$RAILWAY_DB" -c "SELECT email, plan FROM accounts ORDER BY created_at DESC;"   # ver quién tiene qué plan
  ```

  El plan gratuito admite 1 hijo y el de pago hasta **10**. Con `'free'` en lugar de `'paid'` se le quita (los hijos que ya
  creó se quedan). Para que la app lo note, la persona cierra y vuelve a abrir la app. Para varias personas a la vez:
  `WHERE lower(email) IN (lower('a@…'), lower('b@…'))`.
- **Datos de prueba:** quienes prueban comparten esta base. Se puede vaciar cuando haga falta (con cuidado: no es
  producción, y **todavía no hay respaldos**: el código de la spec 069 está listo pero falta activarlo, ver `RESPALDOS.md`).
- **Costos y límites:** Cloudflare Pages es gratis. Railway cobra por uso (el plan de prueba da un crédito inicial y
  limita los dominios propios a uno). La instancia de desarrollo de Clerk tiene límites bajos y la comparten los E2E del CI.
- **Claves de Clerk:** `pk_test_` (frontend) y `sk_test_` (backend) deben ser de la **misma** instancia.

## Solución de problemas

| Síntoma | Causa y arreglo |
|---|---|
| `psql: no se pudo traducir el nombre «postgres.railway.internal»` | Usaste la dirección **interna**. Usa la pública (*Connect → Public Network*), con el TCP Proxy activado y desplegado |
| `bad substitution` al exportar la URL | Pegaste la plantilla con `${{…}}`. Usa la *Connection URL* ya resuelta, entre comillas simples |
| `psql` pide la contraseña de tu usuario de Windows | `RAILWAY_DB` quedó vacío y se conectó a tu Postgres **local**. Cancela (`Ctrl+C`) y exporta la URL |
| Railway: `Could not load branches` / la rama `main` | La app de Railway no está instalada en el repo, o la rama conectada no existe (aquí es `develop`) |
| La compilación no encuentra el `Dockerfile` | Falta el *Root Directory* `/backend` |
| El API se cae al arrancar | Falta `CLERK_SECRET_KEY` (o alguna variable de recordatorios mal puesta) |
| El navegador dice error de CORS | `FRONTEND_ORIGIN` no coincide **exactamente** con el origen de la página (sin `/` al final) |
| La app dice «Falta terminar tu registro» | El usuario existe en Clerk pero no la cuenta de PediTrack (el `POST /accounts` falló, p. ej. por CORS). Pulsa **Terminar registro** |
| «Could not resolve the session's email» (500) | La `sk_test_` del backend y la `pk_test_` del frontend son de instancias distintas de Clerk |
| Los países/estados/síntomas salen como `MÃ©xico`, `CanadÃ¡` | Las migraciones se aplicaron a mano con `psql` y la codificación de Windows en vez de UTF-8 (el aplicador del API no tiene este problema). Arreglo: `export PGCLIENTENCODING=UTF8` y, en la base, `UPDATE countries SET name = convert_from(convert_to(name,'WIN1252'),'UTF8') WHERE position(chr(195) in name) > 0;` (igual con `states` y `symptoms`). Ejecuta el `UPDATE` **una sola vez**. No escribas la letra «Ã» en el comando: algunas terminales de Windows la mandan mal y el servidor responde `invalid byte sequence for encoding "UTF8"`; por eso se usa `chr(195)` |
| Cambié `VITE_*` y la app no lo nota | Son de *build*: reintenta el despliegue en Cloudflare |
| Cloudflare: «Verifying» eterno | Falta el CNAME `dev`, o el nombre quedó duplicado; revisa con `nslookup -type=CNAME dev.pedi-track.com 8.8.8.8` |
| Railway: «Waiting for DNS update» | Falta el CNAME `api-dev` o el TXT `_railway-verify.api-dev` (valor completo) |

## Antes de pasar a producción

- Después de cada despliegue a DEV, abre la app **instalada** en un iPhone (no Safari) y confirma que carga; si se queda en blanco, no promover (bugfix/090).
- **Antes del primer merge de la spec 091 (migraciones automáticas)**: corre `go run ./cmd/migrate status` contra la base de DEV (captura la URL como en «Migraciones»). Debe decir «Al arrancar, el API reconocerá la 0001–0043 sin ejecutarlas y aplicará 0»; `status` no cambia nada. Si dice «No se reconocería: falta …», no se hace el merge hasta revisar DEV. Después del merge, la consola de Railway dice `migraciones: reconocidas 0001–0043 (ya estaban)` y `al día (43)`.

## Qué falta para producción

- Instancia de **producción** de Clerk (`pk_live_`/`sk_live_`) con credenciales propias de Google (BACKLOG, Despliegue).
- Respaldos activos: los pasos de `RESPALDOS.md` en DEV y después en producción (con `BACKUP_ENV=prod`).
- Claves VAPID de producción.
- Desplegar desde `master` (merge `develop → master`), como pide la constitución.
- Correo del dominio (`@pedi-track.com`): decidir proveedor antes de tocar los registros `MX` (ver `BACKLOG.md`).
- El sitio público y la mudanza de la app a `app.pedi-track.com`: ver la sección «Sitio público y producción» (spec 080).

## Seguridad del despliegue (spec 037)

- **Cabeceras del frontend**: `frontend/public/_headers` (Cloudflare Pages) fija el CSP, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP y HSTS. El CSP nombra los únicos orígenes externos: Google Fonts (`fonts.googleapis.com` y `fonts.gstatic.com`, la fuente Figtree que importa `index.css`), Clerk (`*.clerk.accounts.dev`, `clerk.pedi-track.com`), el captcha de Cloudflare, jsDelivr (el OCR local baja de ahí su worker, su núcleo y el idioma), `*.pedi-track.com` y el dominio `up.railway.app` de la API. **Si se agrega otro servicio externo o otro dominio de API, hay que sumarlo ahí** o el navegador lo bloquea.
- **Swagger**: el API desplegado ya no sirve `/swagger/*`. Para verlo en DEV, poner `SWAGGER_ENABLED=true` en Railway.
- **`LEGAL_ALLOW_DRAFTS`** (spec 111; Railway, **solo DEV**): mientras algún texto legal vigente sea borrador, el API desplegado **no arranca** sin `LEGAL_ALLOW_DRAFTS=true`. En DEV hay que ponerla **antes** de fusionar la spec 111 (si no, el despliegue falla y sigue sirviendo la versión anterior). En **producción nunca** se pone: ahí solo arrancan textos finales, revisados por un abogado. En local no hace falta.
- **`CLERK_AUTHORIZED_PARTIES`** (Railway, opcional): los orígenes del frontend a los que Clerk emite sesiones, separados por coma (`https://dev.pedi-track.com`). Con ella el API rechaza un token emitido para otro origen. No se pone en local ni en túneles.
- **Límite de peticiones**: lo hace el propio API (`internal/ratelimit`), por dirección de cliente y por minuto: 240 en general y 20 en las rutas públicas (`Tomada` y las invitaciones). Se ajusta con `RATE_LIMIT_PER_MINUTE`, `RATE_LIMIT_STRICT_PER_MINUTE` (`0` lo apaga) y `TRUSTED_PROXY_HOPS` (1 con Railway; **2 si algún día se pone Cloudflare delante de Railway**, o todos compartirán la dirección de Cloudflare). Al excederlo responde 429 con `Retry-After`. Cloudflare delante (WAF, DDoS) sigue siendo una mejora opcional: requiere agregar `pedi-track.com` a Cloudflare y copiar todos los registros DNS de HostGator, incluidos los del correo. Aparte, **por persona y para lo que mueve archivos** (spec 114): subidas (`UPLOADS_PER_HOUR` 120, `UPLOADS_PER_DAY` 400, `UPLOADS_AT_ONCE_PER_PERSON` 3, `UPLOADS_AT_ONCE` 40 en todo el proceso, `UPLOAD_MB_PER_DAY_PER_PERSON` 1024), descargas (`FILE_DOWNLOADS_PER_HOUR` 600, `FILE_DOWNLOADS_PER_DAY` 4000, `DOWNLOADS_AT_ONCE_PER_PERSON` 12, `DOWNLOADS_AT_ONCE` 60), exportaciones (`DATA_EXPORTS_PER_HOUR` 3, `DATA_EXPORTS_PER_DAY` 6) y el tope diario de toda la app hacia el bucket (`PHOTO_UPLOAD_GB_PER_DAY` 50). `0` apaga cada uno; no hace falta poner ninguna en Railway para tenerlos.

## Monitoreo externo (Better Stack) (spec 072)

El API tiene `GET /healthz` (también `HEAD`): responde `200 {"status":"ok","version":"…"}` si el proceso vive y la base contesta en menos de 2 s, y `503 {"status":"unavailable"}` si no. Es pública, no entra al límite de peticiones y **nunca escribe en `error_logs`**. Railway la usa como *healthcheck* de despliegue (`backend/railway.json`). Para enterarte en minutos de una caída (sin esperar el correo del lunes), un monitor externo la vigila. **Paso del dueño**, una sola vez:

1. Crea una cuenta gratuita en **Better Stack** (Uptime) con el correo de soporte.
2. Crea **dos monitores**:
   - `https://api-dev.pedi-track.com/healthz`: tipo *keyword*, que la respuesta **contenga la palabra `ok`**.
   - `https://dev.pedi-track.com/`: que responda 200 (la página en Cloudflare Pages).
3. Intervalo de **3 minutos**, con **confirmación desde otra región** antes de avisar (evita falsas alarmas).
4. Avisos **por correo** al caer y al volver. La app del teléfono de Better Stack es opcional.
5. Prueba que avisa: en Railway pausa el servicio del backend unos minutos, espera el correo y vuélvelo a encender (debe llegar el aviso de que volvió).

El monitor solo conoce **dos direcciones públicas y tu correo**: ningún dato de familias pasa por él (Principio II). En **producción** se dan de alta otros dos monitores con las direcciones de producción cuando exista. Alternativas si algún día se cambia: UptimeRobot (gratis, cada 5 min) o HetrixTools (cada 1 min).

## Correo del dominio (2026-10-11)

- **Recibir**: Cloudflare **Email Routing** (gratis) reenvía `contacto@pedi-track.com`, `soporte@pedi-track.com` y `privacidad@pedi-track.com` (derechos ARCO, desde el 2026-11-27) a un Gmail; es solo un reenviador, no hay buzón ni webmail propios. La regla *catch-all* está desactivada (*Drop*). Los registros MX, SPF y DKIM los pone y bloquea Email Routing.
- **Contestar**: en Gmail, *Ajustes → Cuentas e importación → Enviar el correo como*, con `smtp.gmail.com`, puerto 587, TLS, el Gmail como usuario y una **contraseña de aplicación** de Google (requiere la verificación en dos pasos). Esa contraseña no se guarda en el repositorio.
- **Cambiar de proveedor de correo** más adelante es cambiar los registros MX y SPF en Cloudflare; dos servicios de correo no pueden convivir en el mismo dominio.
- **Resuelto el 2026-10-12**: el «a través de gmail.com» (ver `BACKLOG.md`).

## Digest semanal de errores por correo (spec 039)

Cada lunes a las 08:00 (hora de Ciudad de México) el API manda **un correo** a `soporte@pedi-track.com` con los errores de la semana. Sin `RESEND_API_KEY` **no corre** (la consola lo dice una vez y el API funciona normal). Una vez, en los paneles:

1. **Migración `0024`** (`error_digest_runs`): se aplica sola al desplegar (ver «Migraciones»).
2. **Resend** (`resend.com`, plan gratis: 3,000 correos al mes y 100 al día, un dominio): crear la cuenta y **verificar el dominio de envío**. El panel muestra los registros DNS que hay que agregar: se ponen en **Cloudflare** (*Domains → `pedi-track.com` → DNS*). Lo esperable es un TXT DKIM en `resend._domainkey` y el SPF y el MX de rebote en un subdominio (`send`), **sin tocar el SPF ni los MX de la raíz** (los administra Email Routing y están bloqueados). Si el panel propusiera cambiar la raíz, se verifica un subdominio (`mail.pedi-track.com`) y se pone `ERROR_DIGEST_FROM=PediTrack <alertas@mail.pedi-track.com>`.
3. Crear una **clave de API de solo enviar** y ponerla en **Railway** (servicio `medic-track`): `RESEND_API_KEY` y `APP_ENV_LABEL=DEV`. Opcionales: `ERROR_DIGEST_TO`, `ERROR_DIGEST_FROM`, `ERROR_DIGEST_WEEKDAY` (1–7, por omisión 1) y `ERROR_DIGEST_HOUR` (0–23, por omisión 8). **Nunca en el repositorio ni en el chat.**
4. Para verlo sin esperar al lunes: poner temporalmente `ERROR_DIGEST_WEEKDAY` y `ERROR_DIGEST_HOUR` en el día y la hora actuales de Ciudad de México, esperar un minuto (llega a `soporte@pedi-track.com` y, por Email Routing, a tu Gmail) y **volver a los valores por omisión**. La semana ya enviada no se repite aunque reinicies (`SELECT * FROM error_digest_runs;`). En los logs del API aparece `errordigest: the weekly digest of 2026-W42 was sent` cuando sale. Si hay que repetir una semana a propósito, `DELETE FROM error_digest_runs WHERE week_key = '2026-W42';` y esperar a la llave de idempotencia (24 h) o pedir otro correo con otra semana.
5. **Si la clave o el dominio estaban mal** (401 o 403 del proveedor) esa semana queda `failed` y **no se recupera sola**: corregir la clave o la verificación del dominio y, si se quiere ese correo, `DELETE FROM error_digest_runs WHERE week_key = '2026-W42';` **y reiniciar el API** (el proceso en marcha recuerda en memoria que esa semana ya terminó, así que sin reiniciar no vuelve a intentarla). La siguiente semana funciona sola.
6. Si falla, queda en `error_logs` como `job:error-digest` (`GET /ops/error-logs?endpointPrefix=job:`), con un mensaje fijo y sin la clave ni las direcciones.

## Invitaciones a la familia por correo (spec 040)

Reutilizan la cuenta de Resend, la clave `RESEND_API_KEY` y el dominio ya verificado del digest (sección anterior). Al crear o reenviar una invitación el API manda además un correo con el hipervínculo a la liga; copiar la liga sigue funcionando siempre.

0. **Migración `0026`** (`consultation_appointments.consultation_id` opcional + `doctor_name`, `location`, `location_url`; spec 044): se aplica sola al desplegar; no borra nada, las citas existentes quedan igual.
1. **Migración `0025`** (`mail_daily_counts` y las columnas de estado del correo en `family_invitations`): se aplica sola al desplegar.
2. **Seguimiento apagado en Resend (paso tuyo, FR-003)**: *Domains → `pedi-track.com` → Configuration*: **Open tracking** y **Click tracking** deben estar apagados (vienen apagados por omisión). El seguimiento es del dominio, no de cada correo: si se prendiera, Resend reescribiría la liga por un enlace suyo y vería la ficha de la invitación, que viaja en el `#`.
3. Variables (todas opcionales): `MAIL_FROM` (remitente; por omisión `ERROR_DIGEST_FROM` y luego `PediTrack <alertas@pedi-track.com>`), `MAIL_DAILY_CAP` (100), `MAIL_INVITATION_CAP` (95), `MAIL_WARN_AT` (80), `INVITATION_EMAIL_PER_INVITATION_PER_DAY` (3) e `INVITATION_EMAIL_PER_FAMILY_PER_DAY` (10). El API necesita además `FRONTEND_ORIGIN` (ya existe) para armar la liga: sin ella, o sin `RESEND_API_KEY`, no se manda ningún correo de invitación y todo sigue como antes. **No poner `MAIL_DRIVER=discard` en DEV ni en producción** (no manda nada; es para las E2E y el desarrollo local).
4. **Vigilar la cuota** (el plan gratis de Resend: 100 correos al día, compartidos con el digest): `SELECT day, sent, warned FROM mail_daily_counts ORDER BY day DESC LIMIT 14;`. Al llegar a `MAIL_WARN_AT` queda **una** fila `job:mailer` («daily e-mail quota reached the warning threshold») en `error_logs` y aparece en el digest semanal; es la señal para decidir si se pasa Resend a un plan de pago. Con el día en 95 las invitaciones siguen creándose pero su correo queda «no enviado» (la pantalla ofrece copiar la liga) y el digest conserva los últimos 5.
5. Si algo falla: `GET /ops/error-logs?endpointPrefix=job:mailer` (mensajes fijos, sin correos, ligas ni claves). Un reinicio durante un envío deja esa invitación en «no enviado» en menos de 4 minutos; basta «Enviar de nuevo» o copiar la liga.

## Editar los datos del hijo (spec 064)

1. **Migración `0035`** (`children.corrected_by_account_id` y `children.corrected_at`): se aplica sola al desplegar. No toca datos existentes.

## Curvas de crecimiento (spec 063)

1. **Migración `0034`** (`growth_measurements` y `children.growth_reference_sex`): se aplica sola al desplegar. No toca datos existentes.
2. **`WHO_GROWTH_REFERENCE_ENABLED`**: sin ella (o con otro valor que `true`) la gráfica muestra solo las medidas del hijo, sin las curvas de la OMS. **En producción, prenderla solo con el permiso escrito de la OMS** para usar sus tablas en un producto de pago (formulario de permisos de who.int; ver `specs/063-curvas-crecimiento/research.md`, R1). En DEV se puede poner `true` para probar.

## Cartilla de vacunación (spec 046)

La cartilla de cada hijo (dosis anotadas a mano y fotos de la cartilla de papel) es parte de la app para **todos los planes**: no hay variable ni servicio nuevo, solo una migración.

1. **Migración `0028`** (`vaccine_catalog` con 18 vacunas sembradas, `vaccine_records` y `vaccine_card_photos`): se aplica sola al desplegar. No toca nada existente.
2. **Validar la lista sembrada (paso tuyo, no bloquea)**: comparar `SELECT code, name FROM vaccine_catalog ORDER BY sort_order;` con la Cartilla Nacional de Salud vigente de la Secretaría de Salud. Se corrige con SQL, sin publicar la app: `INSERT` con un `sort_order` libre para agregar, `UPDATE vaccine_catalog SET active = false WHERE code = '...'` para retirar una (sigue viéndose en las dosis que ya la tienen) o `UPDATE ... SET name = '...'` para renombrar; nunca borrar una fila ni cambiar un `code`. Solo nombres públicos: **sin edades ni esquemas** (Principio I).
3. **Aviso de privacidad (paso tuyo, bloquea el lanzamiento real)**: mencionar que las vacunas y las fotos de la cartilla del menor son datos de salud que se guardan solo en su cuenta y que las personas que invita pueden verlas según su rol. El aviso «Antes de empezar» de la app ya lo dice (subió de versión a `2026-10-21`: cada cuenta lo verá una vez más).
4. **Comprobar en un iPhone real** (PWA instalada en `dev.pedi-track.com`): «Guardar foto de la cartilla» debe ofrecer Fototeca / Tomar foto / Elegir archivo; la foto queda en la lista, se abre en grande y se borra.
5. Peso: cada foto queda reducida en el teléfono (lado largo 2000 px, JPEG) y hay un tope de **10 fotos por hijo**, así que una cuenta no puede llenar la base con la cartilla.

## Cobro del plan completo con Mercado Pago (spec 045)

El plan completo (MX$499 al año) se contrata desde `/planes`: el padre paga **en la página de Mercado Pago** (PediTrack nunca ve la tarjeta) y el plan cambia cuando llega el **aviso firmado** de Mercado Pago al API. Sin las variables de abajo el cobro queda «no disponible»: el botón sigue «Pronto» y el plan se da por SQL como hasta hoy. **En DEV se usan las credenciales de PRUEBA.**

1. **Migración `0027`** (`accounts.plan_source`, `subscriptions`, `payment_events`): se aplica sola al desplegar. Las cuentas que ya existen quedan `plan_source = 'manual'`: ningún aviso les cambia el plan.
2. **Mercado Pago (panel «Tus integraciones»)**: en la aplicación de **prueba**, copiar el *Access Token de prueba* y la *clave secreta* del webhook (más abajo). **Nunca** pegarlos en el chat, en el repositorio ni en este archivo.
3. **Variables en Railway** (servicio `medic-track`; todas del backend, ninguna del frontend): `MERCADOPAGO_ACCESS_TOKEN` (de prueba en DEV), `MERCADOPAGO_WEBHOOK_SECRET` (**obligatoria**: sin ella el cobro no se enciende —el botón sigue «Pronto» y la consola dice «cobro no activo: falta MERCADOPAGO_WEBHOOK_SECRET»— y el API nunca acepta un aviso sin firma válida), `PAYMENTS_WEBHOOK_URL=https://api-dev.pedi-track.com/payments/webhooks/mercadopago` y `FRONTEND_ORIGIN=https://dev.pedi-track.com` (ya existe). Para probar con credenciales de **prueba** hace falta además `MERCADOPAGO_TEST_PAYER_EMAIL` (el correo de la cuenta **compradora de prueba** de Mercado Pago: el sandbox no deja que un pagador real pague a un cobrador de prueba; **quítala al pasar a credenciales reales**). Opcionales: `PAYMENTS_GRACE_DAYS` (7) y `PAYMENTS_PRICE_MXN` (499; si se cambia, cambiarlo también en `frontend/src/features/plans/planCopy.ts`). **`PAYMENTS_DRIVER=fake` solo es para las E2E del CI y el desarrollo: nunca en Railway.** No hay llave pública ni id de plan que configurar.
4. **Webhook en el panel de Mercado Pago**: *Webhooks → Configurar notificaciones* (modo **prueba**): dirección `https://api-dev.pedi-track.com/payments/webhooks/mercadopago` y los eventos **Planes y suscripciones** (`subscription_preapproval`), **Pagos recurrentes de suscripción** (`subscription_authorized_payment`) y **Pagos** (`payment`). Guardar y copiar la *clave secreta* a `MERCADOPAGO_WEBHOOK_SECRET`.
5. **Comprobar**: `https://dev.pedi-track.com/planes` con una cuenta gratuita → «Contratar plan completo» → paga con un **comprador de prueba** y una **tarjeta de prueba** de Mercado Pago → regresas a `/planes/regreso` y en segundos dice «Tu plan completo está activo». Revisa que haya una fila en `payment_events` y que `GET /ops/error-logs?endpointPrefix=job:payments` esté vacío. Prueba también un cobro rechazado y la cancelación desde la app y desde el panel (`specs/045-cobro-mercado-pago/quickstart.md` §3).
6. **Si algo falla**: `GET /ops/error-logs?endpointPrefix=job:payments` (mensajes fijos con conteos, sin tarjetas, correos, tokens ni cuerpos). Una firma inválida responde 401 y **no** se escribe en `error_logs`.
7. **Antes del primer cobro real** (no antes de probar en DEV): contador (RFC / actividad empresarial, facturación, nombre legal), términos y aviso de privacidad actualizados, y las credenciales **reales** en Railway de producción.

## Acceso del hijo (spec 047)

1. **Migración `0029`** (`child_device_links`, `taken_by_child_device_id` en `doses` y `supplement_doses`, `reminder_devices.child_link_id` con `account_id` ahora opcional, `child_dose_reminders` y `child_supplement_dose_reminders`): se aplica sola al desplegar. No toca datos existentes.
2. **Sin variables nuevas.** Los avisos del teléfono del niño usan las mismas llaves VAPID de los recordatorios.
3. El aviso «Antes de empezar» cambió de versión (`2026-10-23`: nombra el acceso del hijo), así que cada cuenta lo verá una vez más.
4. Probar con un iPhone real: abrir la liga desde Mensajes o WhatsApp, instalar la PWA, marcar una toma y activar los avisos. En Safari **sin** instalar la app el almacenamiento se limpia a los 7 días sin uso y el niño necesitaría otra liga. Para revisar que la app del niño abrirá en `/hijo`: `curl -s https://dev.pedi-track.com/hijo | grep manifest` debe nombrar `/manifest-hijo.webmanifest`. Un ícono agregado antes del arreglo del 2026-10-27 (bugfix 052) se queda abriendo `/home`: hay que borrarlo y volver a agregarlo desde la liga.
5. Pendiente legal del dueño: el aviso de privacidad debe mencionar este acceso (sin datos personales del menor, quitable en cualquier momento).

## La versión nueva de la app espera (spec 101)

Después de desplegar el frontend (Cloudflare Pages), comprobar dos cosas: `https://dev.pedi-track.com/assets/no-existe.js` responde **404** (antes: la página de la app con 200) y `https://dev.pedi-track.com/familia` y `/hijo/hoy` abren la app. Los pasos con el teléfono están en `specs/101-service-worker-espera/quickstart.md`.

**Solo en el primer despliegue de la spec 101:** las páginas que ya están abiertas corren la versión anterior, donde «Actualizar» es una recarga simple, así que el service worker nuevo se queda esperando hasta que la app se cierre por completo (todas las pestañas, o la app instalada). Pasa una sola vez; cerrar la app y volver a abrirla lo completa.

## Respaldos de la base (spec 069)

El código está listo, pero **todavía no corre en ningún ambiente**: falta que el dueño haga sus pasos (Cloudflare R2 pide
registrar un método de pago). La guía completa —qué se respalda, los pasos del dueño, cómo restaurar, cambiar o perder una
llave y el costo— está en **`RESPALDOS.md`**, y el pendiente en `BACKLOG.md`.
## Fotos cifradas en R2 (spec 084)

Las fotos de recetas, cartilla y botiquín salen de la base: van cifradas (age) a un bucket de R2 por ambiente. **Sin las variables todo sigue en la base como antes**, así que se puede desplegar el código y activarlo después.

- **Migración**: la **`0043`** (aditiva; no cambia ningún dato) se aplica sola al desplegar.
- **API** (DEV y producción; en producción bucket `peditrack-photos`): `R2_ACCOUNT_ID` (la misma de los respaldos), `PHOTOS_R2_BUCKET`, `PHOTOS_R2_ACCESS_KEY_ID`, `PHOTOS_R2_SECRET_ACCESS_KEY` (token de lectura y escritura **solo de ese bucket**) y `PHOTO_AGE_IDENTITIES` (`go run ./cmd/photos keygen`; **guarda una copia de la privada fuera de todo sistema**: si se pierde, las fotos no se recuperan). La consola del API dice «fotos cifradas en el bucket» o «fotos en la base: falta …». **No** pongas `PHOTOS_DRIVER` (es `memory`, solo para pruebas) ni le des al API acceso al bucket de respaldos.
- **Servicio `backup`**: `PHOTOS_SOURCE_BUCKET`, `PHOTOS_READ_ACCESS_KEY_ID` y `PHOTOS_READ_SECRET_ACCESS_KEY` (token de **solo lectura** del bucket de fotos) para copiarlo cada día a `peditrack-backups/photos/<ambiente>/`.
- **Mudar** lo que ya está en la base: `go run ./cmd/photos migrate --apply` (la guía completa, la restauración y la rotación de la llave están en `RESPALDOS.md`, «Las fotos»).

## Eliminar la cuenta (spec 070)

El padre elimina su cuenta desde «Mi cuenta» (`/cuenta/eliminar`): **30 días de gracia** con la cuenta en pausa y, al vencer, el API borra el usuario en Clerk y todos sus datos.

1. **Migración `0037`** (`account_deletions` y las columnas de autor nulables): se aplica sola al desplegar.
2. **El barrido corre dentro del API** (cada 10 min, `accountdeletion.SweepInterval`): el backend debe estar siempre encendido. Necesita **`CLERK_SECRET_KEY`** (ya está para la autenticación): sin ella no puede borrar al usuario en Clerk y la cuenta se queda esperando. Si algo falla queda en `GET /ops/error-logs?endpointPrefix=job:account-deletion` (mensajes fijos con conteos).
3. **Los correos** (al pedirlo, a la familia y al terminar) usan Resend como las invitaciones (`RESEND_API_KEY`, misma cuota diaria). **Sin `RESEND_API_KEY` no se mandan, pero el borrado sigue** igual.
4. **Después de restaurar un respaldo**, correr `go run ./cmd/accounts reconcile-deleted` (con `DATABASE_URL` y `CLERK_SECRET_KEY`): **por omisión solo lista** (cuántas cuentas y sus ids, sin borrar nada); revisa que sean las que se eliminaron después del respaldo y repite con `--apply` para borrarlas de nuevo. Si hay más de `--max N` cuentas (por omisión el 20 % de las vinculadas a Clerk) se detiene sin borrar nada: casi seguro la `CLERK_SECRET_KEY` es de otra instancia; revísala antes de subir el límite.
5. **Pendientes del dueño**: actualizar el aviso de privacidad (borrado, plazo de 30 días, descarga) y revisar con su contador cuánto se conserva (p. ej. la facturación).

## Cómo publicar una versión de los documentos (spec 111)

La app guarda **qué versión** de los Términos, del Aviso de privacidad y del texto de las casillas aceptó cada cuenta. Los textos viajan dentro del API (`backend/internal/legal/texts/`) y el sitio lee los de `legal/`; una prueba falla si no dicen lo mismo. **Cambiar una palabra de `legal/terminos-y-condiciones.md` o de `legal/aviso-de-privacidad.md` obliga a seguir estos pasos**, en una rama y un PR como cualquier cambio («Privacidad y seguridad» no tiene versiones: se edita y ya).

1. **Edita el texto** en `legal/`. Para el texto de las casillas no hay archivo en `legal/`: vive en `backend/internal/legal/texts/consent/`.
2. **¿La versión vigente es borrador?** Es el último renglón de su lista en `backend/internal/legal/texts/versions.json`; dice `"draft": true`.
   - **Sí, y sigue siendo borrador**: copia el archivo encima (`terms/<versión>.md` o `privacy/<versión>.md`). No hay que hacer nada más, y a nadie se le vuelve a pedir que acepte.
   - **Sí, y ya va a ser la final** (la primera publicación): renombra el archivo a la fecha de publicación (`AAAA-MM-DD`; la copia lleva el texto final de `legal/`) y cambia su renglón: la versión nueva, sin `draft`, con `"material": true` y su `sha256`. Quien haya aceptado el borrador en DEV verá la solicitud otra vez: es lo correcto.
   - **No, es final**: **nunca la edites** (es la prueba de lo que aceptó cada quien). Crea un archivo nuevo con la fecha de publicación (si ya hay una de ese día, `AAAA-MM-DD-2`) y agrega un renglón **al final** de su lista.
3. **El renglón** de una versión final: `{ "version": "2027-06-10", "material": true, "summary": "Agregamos un proveedor de…", "sha256": "…" }`.
   - `material` — **¿obliga a aceptar de nuevo?** `true`: datos nuevos, finalidades nuevas, un proveedor nuevo que recibe datos, precio o condiciones distintas; toda cuenta deja de poder usar la app hasta que acepte (los recordatorios, el teléfono del hijo y la liga del médico siguen). `false`: una corrección que no cambia lo que se aceptó; solo sale un aviso en el inicio. **Ante la duda, `true`**, y pregúntale al abogado.
   - `summary`: qué cambió, en una frase clara de hasta 300 caracteres; es lo que lee el padre en «Qué cambió». La primera versión de la lista no lo lleva.
   - `sha256`: la huella del archivo. Desde la raíz del repositorio (con la ruta de tu archivo):
     ```bash
     node -e "const c=require('crypto'),f=require('fs');console.log(c.createHash('sha256').update(f.readFileSync(process.argv[1],'utf8').replace(/\r\n/g,'\n')).digest('hex'))" backend/internal/legal/texts/terms/2027-06-10.md
     ```
4. **La revisión del abogado**: una versión final exige `"reviewedByLawyer": true` en `legal/estado.json` y que no quede ningún corchete `[ ]` en el texto.
5. **Comprueba**: `cd backend && go test ./internal/legal/...` (dice qué falta: el texto, la huella, el resumen o la revisión) y `cd site && npx vitest run src/content`.
6. **Fusiona.** El API y el sitio se publican solos: Cloudflare compila el sitio en cada commit, también cuando solo cambia `versions.json`. Comprueba con `curl -s https://api-dev.pedi-track.com/legal/current` que la versión sea la nueva y, si es importante, entra con una cuenta: debe salir la solicitud. `master` lo lleva a producción.

En producción el API **no arranca** con un texto en borrador, y ahí nunca se pone `LEGAL_ALLOW_DRAFTS` (ver «Seguridad»).

## Sitio público y producción (spec 080)

El sitio público (`pedi-track.com`: inicio, funciones, planes, privacidad, preguntas frecuentes, instalar, blog y los documentos legales) vive en `site/`, aparte de la app. Es HTML estático (React + Vite, armado al compilar, sin React en el navegador) y no llama a ningún servicio. **Mientras no lances, DEV no cambia**: la app sigue en `dev.pedi-track.com` y el sitio solo se revisa en su vista previa de Pages. En producción la app **nace** en `app.pedi-track.com` (nunca ha estado publicada, no hay usuarios que mudar).

**Antes de lanzar** (`SITE_ENV=production npm run build` falla, y nombra cada pendiente, mientras falte algo; `site/scripts/production-check.ts`):
- los correos `contactEmail` y `privacyEmail` en `site/content/site.json`;
- completar los corchetes `[ ]` de `legal/*.md` (razón social, domicilio, correo, fecha, IVA, reembolsos, facturación, titular, ciudad);
- que un abogado revise los tres documentos y poner `"reviewedByLawyer": true` (y la `date`, AAAA-MM-DD) en `legal/estado.json`;
- artículos del blog con `ready: true` (sin ninguno no hay blog ni enlace «Blog»: es correcto).

**Sitio de DEV (`sitio-dev.pedi-track.com`)**, para revisar el sitio antes de lanzar (`dev.pedi-track.com` ya es la app de DEV). Un proyecto de Pages **aparte** del de producción, una sola vez:

1. *Workers & Pages → Create → Pages → Connect to Git*, repositorio `medic-track`, proyecto **`peditrack-site-dev`**.
2. Rama de producción **`develop`** (se publica sola con cada merge; mientras la spec 080 no esté en `develop`, se puede poner `feature/080-sitio-publico` y cambiarla después en *Settings → Builds & deployments*). Raíz `site`, comando `npm ci && npm run build`, salida `dist`.
3. Variables de entorno: `SITE_ORIGIN=https://sitio-dev.pedi-track.com`, `SITE_APP_ORIGIN=https://dev.pedi-track.com` y `NODE_VERSION=22` (Vite 8 lo necesita; es la de la CI). **`SITE_ENV` sin definir**: así todas las páginas llevan `noindex` (Google no lo indexa), las legales muestran la nota de borrador y la compilación no se detiene por los pendientes legales. Nunca `SITE_ENV=production` en este proyecto.
4. *Custom domains → Set up a custom domain* → `sitio-dev.pedi-track.com` (como el DNS ya está en Cloudflare, crea el CNAME **proxied** solo).
5. Comprueba: `https://sitio-dev.pedi-track.com/` abre el inicio, `/privacidad` muestra la nota «Borrador para revisión legal» (solo las tres páginas legales la llevan), «Crear cuenta gratis» lleva a `https://dev.pedi-track.com/signup`, `curl -I https://sitio-dev.pedi-track.com/familia` da `301` a `https://dev.pedi-track.com/familia` y el código fuente de cualquier página trae `<meta name="robots" content="noindex` (lo que evita que Google la indexe; `robots.txt` sí permite rastrear, para que Google vea esa etiqueta).

Los botones y las rutas de la app llevan a la app de DEV; nada de este proyecto toca la app ni el API. Al lanzar, el sitio de producción es otro proyecto (`peditrack-site`, paso 1 de abajo) y este se queda para revisar los cambios antes de pasarlos a `master`.

**Pasos del dueño**, en este orden:

1. **Proyecto de Pages del sitio.** Cloudflare Pages, proyecto nuevo `peditrack-site`, conectado al repositorio: raíz `site`, comando `npm ci && npm run build`, salida `dist` (es decir, `site/dist`), rama de producción `master`. Variables de entorno: `NODE_VERSION=22`, `SITE_ENV=production` (en la vista previa de `develop` déjala **sin definir**: así todas las páginas llevan `noindex` y las legales la nota de borrador) y, solo si la app no está en `https://app.pedi-track.com`, `SITE_APP_ORIGIN` (en la vista previa conviene `https://dev.pedi-track.com` para que los botones lleven a DEV). Opcionalmente `SITE_ORIGIN` (por omisión `https://pedi-track.com`). **Con `SITE_ENV=production` el build se detiene hasta que no quede ningún pendiente de la lista de arriba.** Revisa la vista previa de `develop` antes de seguir.
2. **La app en `app.pedi-track.com`.** En el proyecto de Pages que ya existe (el de la app), agrega el dominio personalizado `app.pedi-track.com`. No cambia código: las ligas salen de `window.location.origin` y de variables.
3. **Railway (API de producción):** `FRONTEND_ORIGIN=https://app.pedi-track.com` (CORS, `back_url` de Mercado Pago, liga de los correos de invitación), `CLERK_AUTHORIZED_PARTIES=https://app.pedi-track.com` y `PAYMENTS_WEBHOOK_URL` con el dominio del API de producción.
4. **Clerk de producción:** el dominio y las redirecciones permitidas en `app.pedi-track.com`, y **Google OAuth** con credenciales propias y ese origen (Clerk no copia la configuración de desarrollo).
5. **Mercado Pago:** el aviso (webhook) de producción hacia el API de producción (ver «Cobro del plan completo»).
6. **Better Stack:** dos monitores de producción, `https://pedi-track.com/` (el sitio) y `https://app.pedi-track.com/` (la app), además del `/healthz` del API.
7. **DNS en Cloudflare:** `app` (CNAME al proyecto de la app) y la raíz y `www` (al proyecto `peditrack-site`), los tres **proxied**. Asigna `pedi-track.com` y `www.pedi-track.com` al proyecto `peditrack-site` **el día del lanzamiento**, no antes.
   - **`www` a la raíz (paso obligatorio):** `_redirects` de Pages no admite otro dominio como origen, así que se hace con una **Redirect Rule** de la zona en Cloudflare (Rules → Redirect Rules → Create rule): si el nombre de host es `www.pedi-track.com`, redirigir (dinámico) a `concat("https://pedi-track.com", http.request.uri.path)`, o en la plantilla «Redirect from WWW to root» `https://pedi-track.com/${1}` con `www.pedi-track.com/*`, estado `301` y **conservar la cadena de consulta**. Compruébalo con `curl -I https://www.pedi-track.com/planes?x=1` (debe dar `301` a `https://pedi-track.com/planes?x=1`).
   - **Mayúsculas (opcional):** el sitio redirige solo `/Planes` (primera letra en mayúscula) a `/planes`; Pages distingue mayúsculas y `_redirects` no puede pasar a minúsculas. Para cualquier otra combinación (`/PLANES`) crea una Redirect Rule de la zona con la expresión `lower(http.request.uri.path) ne http.request.uri.path` y destino dinámico `concat("https://pedi-track.com", lower(http.request.uri.path))`, `301`. Sin ella esas direcciones responden 404.
   - **Barra final:** no hay nada que configurar: cada página se publica como `<ruta>.html` y Pages manda `/planes/` y `/planes.html` a `/planes` (`308`).
   - Las rutas que eran de la app (`/familia/*`, `/hijo`, `/children/*`, `/planes/regreso`…) las manda el `_redirects` del sitio a `app.pedi-track.com` con `301` (el `#` con la ficha de las invitaciones se conserva). `/planes` es del sitio; la de la app es `app.pedi-track.com/planes`.
8. **Analítica:** solo las **estadísticas de tráfico de la zona en Cloudflare** (Analytics, del lado del servidor, con las peticiones que ya pasan por el DNS *proxied*). **No actives «Web Analytics» ni nada que inserte un script**: el sitio no carga terceros y su CSP (`site/dist/_headers`) no lo permitiría. Declara «estadísticas de visitas agregadas, sin cookies» en el aviso de privacidad.
9. **Search Console:** da de alta `pedi-track.com` (propiedad de dominio, con un registro TXT en Cloudflare) y manda `https://pedi-track.com/sitemap.xml`. Revisa «Inspección de URLs» del inicio y de un artículo, y pega `/planes` y `/preguntas-frecuentes` en la prueba de resultados enriquecidos de Google.

**Revisión del sitio:** `cd site && npm run build && npx vite preview --port 4173`; las pruebas (`npx vitest run --coverage`, `npx playwright test`) y la guía de validación están en `specs/080-sitio-publico/quickstart.md`. Las imágenes para compartir se rehacen con `npm run build && npm run og` cuando cambia un título y se guardan en `site/public/og/`.
