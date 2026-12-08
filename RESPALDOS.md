# Respaldos de la base (spec 069)

Guía para activar y usar los respaldos diarios de la base. El código está en `backend/cmd/backup` y
`backend/internal/backup`; el diseño, en `specs/069-respaldos-base/`.

> **Estado (2026-11-29): activo en DEV.** El servicio `backup` corre en Railway todos los días a las 03:00 de Ciudad de
> México y el primer respaldo quedó en R2 (`dev/2026-11-29T220405Z.dump.age`, 48 tablas). Falta: probar la comprobación
> semanal, una restauración de prueba desde la computadora del dueño, `BACKUPS_ENABLED=true` en el API (paso 6), el aviso
> de privacidad (paso 8) y, al lanzar, lo mismo en producción con `BACKUP_ENV=prod`.
>
> **Sin la infraestructura nada falla.** Mientras el servicio `backup` no exista en un ambiente, nada corre cada noche ahí,
> y el API no lee ni menciona los respaldos mientras no tenga **`BACKUPS_ENABLED=true`** (el interruptor del paso 6).
>
> No hace falta una base de datos nueva en Railway: las copias van a un bucket de R2 (otro proveedor) y en Railway solo se
> agrega un **servicio** que corre cada noche. Si se creó una base Postgres para esto, no la usa nada y se puede borrar.


**Qué, cuándo y dónde.** Todos los días a las **03:00 de Ciudad de México** (`0 9 * * *` UTC) un servicio aparte de Railway, `backup`, copia **toda** la base con `pg_dump`, la **cifra antes de que salga del proceso** y la sube a **Cloudflare R2** (bucket `peditrack-backups`) como `dev/AAAA-MM-DDThhmmssZ.dump.age` (hora UTC). El nombre solo tiene el ambiente y la hora: ningún dato de las familias. Nada se escribe en disco. Se guardan las 7 copias diarias, las 4 semanales y las 6 mensuales (como máximo 17); la más reciente nunca se borra. Solo cuentan las copias que `backup_runs` registra como terminadas: un objeto sin registro (una corrida que murió después de subir) nunca ocupa el lugar de una copia buena y la retención no lo toca. Los **lunes**, después del respaldo, la **comprobación** restaura la copia nueva en un PostgreSQL desechable dentro del mismo contenedor y revisa que estén las mismas tablas con los mismos conteos. Si no se puede restaurar o los conteos no cuadran, esa copia deja de ser «la última buena»: `restore --object latest` y la siguiente comprobación toman la anterior. Cada corrida queda en `backup_runs`; una falla deja una fila `job:backup` en `error_logs` (mensaje fijo, sin direcciones ni llaves) y el resumen del lunes trae la línea «Respaldos: último el … · comprobación el …».

**Dos llaves.** Cada copia se cifra (age, X25519) para **dos** destinatarios:

- **La tuya.** La privada **no vive en ningún sistema**: ni en Railway, ni en el repositorio, ni en R2, ni en el chat. Solo tú la tienes, en tu gestor de contraseñas y en una segunda ubicación segura (por ejemplo, impresa en un sobre o en una memoria USB guardada aparte).
- **La de comprobación.** Su privada vive **solo** en la variable `BACKUP_CHECK_IDENTITY` del servicio `backup`. La usa la comprobación semanal. Nunca la copies a tu computadora ni al servicio del API.

### Pasos del dueño (una vez por ambiente)

1. **Bucket y token de R2.** En Cloudflare → *R2* → *Create bucket* `peditrack-backups` (sin acceso público ni dominio). Después *Manage R2 API Tokens* → *Create API token* con permiso **Object Read & Write** y **limitado a ese bucket**. Anota el *Account ID*, el *Access Key ID* y el *Secret Access Key* (este último solo se muestra una vez). Para restaurar desde tu computadora conviene un **segundo token de solo lectura** (*Object Read only*) del mismo bucket.
2. **Tus dos llaves**, en tu computadora (con Go instalado), desde `backend/`:

   ```bash
   go run ./cmd/backup keygen
   ```

   La primera vez es **tu** llave: guarda la línea `AGE-SECRET-KEY-1…` en tu gestor de contraseñas y en la segunda ubicación. Anota la línea `age1…` (pública).

   ```bash
   go run ./cmd/backup keygen
   ```

   La segunda vez es la **de comprobación**: su línea `AGE-SECRET-KEY-1…` va directo a Railway (paso 4) y no se guarda en otro lado. La pública no hace falta: se deriva sola.
3. **Migración `0036`** (`backup_runs`) en la base de DEV, con el mismo método de las anteriores (script de `node`/`pg`, no `psql`). Sin ella el respaldo falla al registrar la corrida; el API no la necesita.
4. **El servicio `backup` en Railway** (no una base de datos). En el proyecto: *New* → *GitHub Repo* → el mismo repositorio. Railway ya **no** deja usar «Config as Code» en un servicio nuevo e **ignora `RAILWAY_DOCKERFILE_PATH`** (2026-12-01): siempre construye `backend/Dockerfile`, la imagen del API (la consola dice entonces `CLERK_SECRET_KEY is not set`). Por eso ese mismo `Dockerfile` construye las dos imágenes según la variable `PEDITRACK_IMAGE`. Todo se pone a mano:
   - *Settings* → *Source*: rama `develop` (en producción, la que se despliegue) y *Root Directory* `/backend`;
   - *Variables*: `PEDITRACK_IMAGE` = `backup` (el servicio del API no la tiene y construye `api`; un valor inválido hace fallar la construcción);
   - *Settings* → *Deploy*: *Cron Schedule* `0 9 * * *`, *Restart Policy* `Never`, sin *Custom Start Command* ni *Healthcheck Path*;
   - sin dominio público (no atiende peticiones). Con el horario puesto aparece la pestaña *Cron Runs*.

   Variables:

   | Variable | Valor |
   |---|---|
   | `PEDITRACK_IMAGE` | `backup` |
   | `DATABASE_URL` | Una **referencia**: *New Variable* → escribe `${{` y elige *Postgres* → **`DATABASE_URL`** (no `DATABASE_PUBLIC_URL`). Queda `${{Postgres.DATABASE_URL}}` y el lienzo dibuja una línea de `backup` a `Postgres`; si arriba de las variables sigue el aviso «Trying to connect a database?», no quedó ligada |
   | `BACKUP_ENV` | `dev` (en producción, `prod`) |
   | `R2_ACCOUNT_ID` | El *Account ID* de la página principal de R2 («Account Details»): solo el número, no la dirección `https://….r2.cloudflarestorage.com` |
   | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Los del token de lectura y escritura del paso 1 (el «Token value» que también muestra Cloudflare **no** se usa) |
   | `R2_BUCKET` | Opcional; por omisión `peditrack-backups` |
   | `BACKUP_OWNER_RECIPIENT` | Tu llave **pública** (`age1…`, la de la primera corrida de `keygen`) |
   | `BACKUP_CHECK_IDENTITY` | La llave **privada de comprobación** (`AGE-SECRET-KEY-1…`, la de la segunda corrida) |
   | `BACKUP_CHECK_WEEKDAY` | Opcional: el día de la comprobación, 0 = domingo … 6 = sábado (por omisión 1, lunes) |

   Después de cambiar variables o ajustes, despliega con la barra *Apply changes* / *Deploy* de arriba del lienzo, **no** con *Redeploy* de un despliegue del historial (repite la configuración de ese despliegue). En los *Build Logs* debe verse `FROM postgres:18-alpine` y `go build ... ./cmd/backup` (si ves `./cmd/api`, la variable no llegó).

   Si falta una variable, la corrida termina con código 2, la consola dice **cuáles** faltan (nunca sus valores) y queda una fila `job:backup` «The backup configuration is incomplete».
5. **Probarlo.** En el servicio, *Cron Runs* → **Run now** (o espera a las 03:00); la corrida se abre en *Recent Executions* → *Deploy Logs*. La consola dice «respaldo dev listo: dev/…, N MB, N tablas»; en R2 aparece el objeto y en `backup_runs` una fila `backup` `ok`. Para forzar la comprobación, cambia temporalmente `BACKUP_CHECK_WEEKDAY` al día de hoy **en UTC** (a las 18:00 de México ya es el día siguiente en UTC) y vuelve a correrlo; después borra la variable.

   Si una corrida termina «Crashed» **sin texto en la consola**, la configuración estaba completa y falló un paso del respaldo: el paso queda en la base, no en la consola. Consulta `select kind, status, failure, started_at from backup_runs order by started_at desc limit 5;` y `select message, created_at from error_logs where endpoint = 'job:backup' order by created_at desc limit 5;`. Las dos vacías = no alcanzó la base (revisa la referencia de `DATABASE_URL`).
6. **Encender el aviso en el resumen semanal.** En el servicio del **API** (`medic-track`, no en `backup`) agrega `BACKUPS_ENABLED=true`. Desde el siguiente lunes el correo de errores trae «Respaldos: último el … · comprobación el …», o «ninguno en los últimos 2 días» si el respaldo dejó de correr. Ponlo solo cuando los pasos 1 a 5 estén hechos: antes, la línea solo diría que no hay respaldos.
7. **Una restauración de prueba** (abajo), para saber que tu llave abre las copias y cuánto tarda (debe ser menos de una hora).
8. **Aviso de privacidad**: mencionar que hay copias cifradas de la base en Cloudflare R2.

### Restaurar, paso a paso

Se restaura **siempre en una base nueva y vacía**: `restore` se niega si la base destino tiene alguna tabla. Nunca sobre la base viva.

Hace falta tu computadora con **Go** y las herramientas de **PostgreSQL 18** (`pg_restore` debe ser igual o más nuevo que el servidor de la copia), y el archivo de **tu llave privada** (un `.txt` con la línea `AGE-SECRET-KEY-1…`; las líneas con `#` se ignoran). Borra ese archivo al terminar.

1. **Crea la base destino.** Para producción o un incidente, un Postgres **nuevo** en Railway (*New* → *Database* → *PostgreSQL*) y su URL pública. Para practicar, una local:

   ```bash
   createdb -h localhost -U root -E UTF8 -T template0 peditrack_restore_test
   ```

2. **Variables en tu terminal** (las de R2, de preferencia con el token de solo lectura). `DATABASE_URL` de la base **viva** es opcional: con ella `latest` es la última copia buena (terminada y sin una comprobación fallida) y al final se comparan los conteos; sin ella (por ejemplo, si lo que se perdió es la base) `latest` es la copia más nueva de R2, aunque nada la haya registrado, y no se compara nada.

   ```bash
   export BACKUP_ENV=dev R2_ACCOUNT_ID='…' R2_ACCESS_KEY_ID='…' R2_SECRET_ACCESS_KEY='…'
   ```

   La base destino va en `BACKUP_RESTORE_TARGET`, **nunca en la línea del comando**: así su clave no queda en el historial de la terminal ni a la vista de otros programas. Con `read -rs` se pega sin que se vea ni se guarde:

   ```bash
   read -rs BACKUP_RESTORE_TARGET && export BACKUP_RESTORE_TARGET
   ```

   Pega la URL completa de la base nueva (`postgres://usuario:clave@host:puerto/base`) y pulsa Enter. `restore` le pasa la clave a `pg_restore` por su entorno, no por sus argumentos.

3. **Ver las copias**, desde `backend/`:

   ```bash
   go run ./cmd/backup list
   ```

   Cada copia dice `ok`, «la comprobación falló: no la uses» o «sin registro de éxito: no la uses».

4. **Restaurar** (la última, u otra por su nombre en lugar de `latest`):

   ```bash
   go run ./cmd/backup restore --key ~/peditrack-backup-owner.txt --object latest
   ```

   Lo esperado: «restauración completa: dev/…, N tablas, conteos iguales». Si dice que hay tablas que no cuadran, **no la uses** y prueba con la copia anterior.
5. **Revisar** la base restaurada: entra con `psql`, cuenta un par de tablas que conozcas y, si puedes, apunta un API de prueba a ella.
   **Migraciones (spec 091)**: la copia trae también `schema_migrations`, es decir, sabe hasta qué migración llegó. Si el código de hoy trae migraciones más nuevas que la copia, el API **las aplica solo al arrancar** contra la base restaurada; no hay que hacer nada a mano. Para ver qué faltaría antes de apuntarlo: `go run ./cmd/migrate status` con `DATABASE_URL` puesta en la base restaurada (solo lee; `DEPLOY.md`, «Migraciones»). El paso 6 (`cmd/accounts`) y `cmd/photos` se niegan a correr si a la base le falta una migración: antes de ellos, con esa base, corre `go run ./cmd/migrate apply`.
6. **Volver a borrar las cuentas eliminadas después de la copia** (spec 070). Una cuenta que alguien eliminó entre la copia y hoy ya no existe en Clerk, pero la copia la trae de vuelta con sus datos. Desde `backend/`, con la base **restaurada** en `DATABASE_URL` (igual que arriba, con `read -rs`, nunca en la línea del comando) y la `CLERK_SECRET_KEY` **del mismo ambiente** (la de DEV para DEV):

   ```bash
   export DATABASE_URL="$BACKUP_RESTORE_TARGET"
   read -rs CLERK_SECRET_KEY && export CLERK_SECRET_KEY
   go run ./cmd/accounts reconcile-deleted
   ```

   **Sin `--apply` solo lista** cuántas cuentas y sus ids, sin borrar nada. Revisa que sean pocas y que correspondan a cuentas que se eliminaron después de la hora de la copia; entonces repítelo con `--apply` para borrarlas de nuevo. Si son más del 20 % de las cuentas vinculadas a Clerk (o de `--max N`) se detiene sin borrar nada: casi seguro la `CLERK_SECRET_KEY` es de otra instancia; revísala antes de subir el límite.
7. **Solo después**, en el servicio del API de Railway, cambia `DATABASE_URL` a la base nueva y vuelve a desplegar. Cambia también la referencia del servicio `backup`.
8. Lo que pasó entre la copia (03:00) y el incidente **no está** en la copia: se pierde como máximo un día.
9. Cierra la terminal (o `unset BACKUP_RESTORE_TARGET DATABASE_URL CLERK_SECRET_KEY`) y borra el archivo de tu llave.

### Cambiar una llave

- **La tuya**: genera otra con `keygen`, pon su pública en `BACKUP_OWNER_RECIPIENT` y **conserva la privada anterior** hasta que la retención borre la última copia cifrada con ella (6 meses), o hasta que ya no la necesites. Las copias viejas no se vuelven a cifrar.
- **La de comprobación**: genera otra, pon su privada en `BACKUP_CHECK_IDENTITY` y corre **Run now** para que haya una copia cifrada con ella antes de la siguiente comprobación. Una comprobación manual de una copia anterior al cambio fallará.

### Si se pierde o se filtra una llave

- **Perdiste la tuya**: las copias siguen protegidas y la comprobación las sigue abriendo. Genera una nueva **ya** y cambia `BACKUP_OWNER_RECIPIENT`. Las copias anteriores solo las abre la llave de comprobación. Si en ese tiempo necesitaras restaurar una, es una emergencia: copia esa llave de Railway a un archivo en tu computadora solo para usarla en `restore --key`, bórrala al terminar y **cámbiala** después (como abajo). Desde la siguiente corrida hay copias con tu llave nueva.
- **Se filtró una llave** (la tuya o la de comprobación): quien la tenga **todavía necesita acceso a R2** para leer una copia. Cámbiala como arriba, rota también el token de R2 y, si sospechas que alguien tuvo las dos cosas, trátalo como un incidente de datos (aviso de privacidad / LFPDPPP).
- **Perdiste las dos**: las copias existentes ya no se pueden abrir. Genera llaves nuevas; desde la siguiente corrida hay copias útiles.

### Las fotos (spec 084): bucket aparte, cifradas, con su propia copia

Desde la spec 084 las fotos de las recetas, de la cartilla y del botiquín **no viven en la base**: cada una se cifra en el API con **age** (llave del servidor, `PHOTO_AGE_IDENTITIES`) y se guarda como un objeto opaco `p/<uuid>` en un bucket de R2 **por ambiente** (`peditrack-photos-dev`, `peditrack-photos`); la base solo guarda su referencia. Por eso el respaldo de la base (arriba) **ya no las lleva** y tienen su **propia copia**: cada día, después del dump, el servicio `backup` copia el bucket de fotos tal cual (ya cifrado) a `peditrack-backups/photos/<ambiente>/p/<uuid>`; si una foto se borra, **su copia se conserva 183 días** (lo que dura la copia mensual más vieja de la base), así que restaurar cualquier copia de la base encuentra las fotos que nombra. El API **nunca** tiene acceso al bucket de respaldos, y el servicio `backup` solo **lee** el bucket de fotos.

**Pasos del dueño (una vez por ambiente):**

1. **Migración `0043`** (`photo_object`/`photo_size`/`photo_type` en las tres tablas, `photo_object_deletions` y `photo_backup_copies`) en la base de DEV, **antes** de desplegar el backend. Es aditiva: no cambia ningún dato.
2. **Bucket y dos tokens de R2.** Crea `peditrack-photos-dev` (sin acceso público ni dominio) y dos tokens limitados a **ese** bucket: uno **Object Read & Write** (para el API) y uno **Object Read only** (para el servicio `backup`).
3. **La llave de las fotos**, en tu computadora, desde `backend/`:

   ```bash
   go run ./cmd/photos keygen
   ```

   La línea `AGE-SECRET-KEY-1…` va a la variable `PHOTO_AGE_IDENTITIES` del **API** (nunca a la base, al bucket ni al repositorio) y **guarda una copia fuera de todo sistema** (gestor de contraseñas y una segunda ubicación segura, como la de los respaldos): **si se pierde, las fotos no se recuperan**. Se pueden poner varias separadas por comas: la **primera** cifra lo nuevo y **todas** abren; así se rota (abajo).
4. **Variables.** En el **API**: `R2_ACCOUNT_ID` (la misma), `PHOTOS_R2_BUCKET`, `PHOTOS_R2_ACCESS_KEY_ID`, `PHOTOS_R2_SECRET_ACCESS_KEY` (el token de lectura y escritura) y `PHOTO_AGE_IDENTITIES`. En el servicio **`backup`**: `PHOTOS_SOURCE_BUCKET` (el mismo bucket), `PHOTOS_READ_ACCESS_KEY_ID` y `PHOTOS_READ_SECRET_ACCESS_KEY` (el token de solo lectura). **Sin** las del API todo sigue en la base como hoy (la consola dice cuáles faltan, nunca un valor); sin las de `backup` solo falta la copia de las fotos. `PHOTOS_DRIVER=memory` es solo para las pruebas y el desarrollo (se niega con un `FRONTEND_ORIGIN` que no sea `localhost`): **nunca en DEV ni en producción**.
5. **Probar.** Guarda una consulta con foto: se ve igual que antes y en R2 aparece `p/<uuid>`; si lo descargas desde el panel de Cloudflare **no abre como imagen** (está cifrado).
6. **Mudar las fotos que ya están en la base.** Desde `backend/`, con las mismas variables del API y `DATABASE_URL`:

   ```bash
   go run ./cmd/photos migrate                 # solo cuenta, no mueve nada
   go run ./cmd/photos migrate --apply --account <id>  # (opcional) una corrida chica, de una sola cuenta
   go run ./cmd/photos migrate --apply         # mueve todo; se puede interrumpir y volver a correr
   ```

   Cada foto se sube, se **vuelve a bajar, descifrar y comparar (SHA-256)** y solo entonces se vacía de la base; mientras tanto la app sirve de donde esté. Al terminar, otra corrida debe decir 0 pendientes. Si algo «falló» (el almacén no respondió o los bytes no eran una imagen reconocible) esa foto sigue en la base, intacta. **Las columnas `photo` de las tres tablas se quedan** (vacías) hasta que producción esté mudada y comprobada: quitarlas es una migración posterior (`BACKLOG.md`).
7. **La copia.** Corre **Run now** en el servicio `backup`: en la consola aparece «fotos: N copiadas…» y en `peditrack-backups` los objetos `photos/dev/p/…`.
8. **Una restauración de prueba** de las fotos (abajo).
9. **Aviso de privacidad**: Cloudflare R2 guarda también las fotos, **cifradas** (y su copia), no solo los respaldos de la base.

**Restaurar las fotos.** Después de restaurar la base (arriba, pasos 1 a 6), en una computadora con las variables de R2 de los respaldos (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `BACKUP_ENV`; solo lectura basta) y las del bucket de fotos **con escritura** (`PHOTOS_R2_BUCKET`, `PHOTOS_R2_ACCESS_KEY_ID`, `PHOTOS_R2_SECRET_ACCESS_KEY`), con `DATABASE_URL` apuntando a la base **restaurada**:

```bash
go run ./cmd/backup restore-photos            # cuenta: cuántas fotos nombra la base, cuántas ya están, cuántas se restaurarían, cuántas no tienen copia
go run ./cmd/backup restore-photos --apply    # las copia de photos/<ambiente>/ al bucket de fotos
```

Cuenta también los archivos de los documentos de la familia (`document_files`, spec 103), los que esperan su documento incluidos. Termina con código 1 si alguna **no tiene copia** (más de 183 días borrada) o falló. No necesita tu llave de los respaldos: las fotos se copian cifradas, y el API las abre con `PHOTO_AGE_IDENTITIES`.

**Rotar la llave de las fotos.** Pon la llave nueva **al inicio** de `PHOTO_AGE_IDENTITIES` (separada por coma de la vieja) y despliega; corre `go run ./cmd/photos rekey` (cuenta) y luego `--apply` (cifra de nuevo, con el mismo nombre, y comprueba leyéndola); cuando todo diga «ya con la llave nueva» y **ninguna falló**, **todavía no retires la vieja**. Hay tres lugares que la siguen necesitando: (1) las copias de la **base** hechas antes de la rotación (y las ligas de los documentos que llevan); (2) la **copia de las fotos** en `peditrack-backups/photos/<ambiente>/`: el respaldo diario **no vuelve a copiar un objeto que ya copió** mientras siga vivo (`copyNew` en `internal/backup/photos.go` se salta lo que `photo_backup_copies` ya conoce), así que esa copia **conserva el texto cifrado con la llave vieja** aunque `rekey` haya reescrito el objeto vivo, y una restauración con `restore-photos` lo devolvería tal cual; (3) las fotos ya borradas, cuya copia se conserva 183 días. Para dejar la copia de las fotos con la llave nueva, **después de `rekey --apply` sin fallas**, corre **Run now** en el servicio `backup` con la variable `PHOTOS_RECOPY_BEFORE` puesta en la hora actual (RFC 3339, por ejemplo `2026-12-08T09:00:00Z`): esa corrida copia **otra vez, encima de la copia vieja**, cada foto viva que se copió antes de esa hora, **sin borrar ninguna fila de `photo_backup_copies`** (nunca hagas `DELETE` de esa tabla: una foto borrada del bucket antes de la siguiente corrida perdería su fila y su copia ya no vencería a los 183 días). La consola dice «fotos: N copiadas, M copiadas de nuevo…»; M cuenta solo lo de **esa** corrida (una que reintenta no vuelve a contar lo ya recopiado), así que no sirve para saber si terminó. Si algo falla (la consola lo dice) la fila se queda y se reintenta en la siguiente corrida mientras la variable siga puesta. **Para saber si terminó**, después de una corrida sin fallas, consulta lo que falta: `SELECT count(*) FROM photo_backup_copies WHERE missing_since IS NULL AND copied_at < '<la hora de PHOTOS_RECOPY_BEFORE>';` debe dar **0**. Cuando dé 0, **quita la variable**. Las fotos que se borraron del bucket siguen su cuenta de 183 días con su fila de siempre y conservan la llave vieja (por eso esa llave se retira hasta el final). Retira la llave vieja solo cuando se cumplan **las tres**: la copia de las fotos ya se rehizo y lo **comprobaste con una restauración de prueba** (abajo), la última copia de la base anterior a la rotación salió de la retención (la mensual más vieja, unos **6 meses**) y pasaron 183 días desde la rotación (las copias de fotos borradas antes de ella). **La restauración de prueba** tiene que correr en un entorno aislado: `restore-photos` **omite las fotos que ya existen en el bucket de destino** (`restoreOne` las cuenta como «presentes»), así que se hace sobre un **bucket de fotos vacío** (uno de prueba), con `PHOTO_AGE_IDENTITIES` de **solo la llave nueva** (sin la vieja) en el API o la herramienta con que abras una foto; si la vieja sigue configurada, una foto que abre no demuestra nada. Ante la duda, **no retires la llave vieja**: guardarla no cuesta nada y perderla vuelve ilegibles esas copias. Si se **filtra** la llave: es un incidente de datos (aviso de privacidad / LFPDPPP); rótala así y rota también los tokens de R2.



**Restaurar con el programa de la misma versión que la copia, o una más nueva.** Un programa `backup` anterior a la spec 103 no conoce `document_files`: restauraría las fotos y diría que todo quedó bien sin contar los archivos de los documentos. Corre siempre `restore` y `restore-photos` con el binario de la versión que hizo la copia o una posterior (desde el repositorio en esa misma rama o más nueva). Si el binario es **más nuevo** que la copia, la base restaurada no tiene las tablas nuevas (por ejemplo `document_files`, migración `0046`) y `restore-photos` se detiene con un error al leerlas: **antes de `restore-photos`**, aplica las migraciones a esa base restaurada con `go run ./cmd/migrate apply` (desde `backend/`, con `DATABASE_URL` apuntando a ella) y luego corre `restore-photos`.

**Las ligas de los documentos (spec 103).** Las ligas que la familia guarda en «Documentos y estudios» (`document_links.url_sealed`) **se cifran en la base con la misma llave** `PHOTO_AGE_IDENTITIES`: sin esa llave no se pueden leer, también en una copia de la base. Quien rota la llave con `go run ./cmd/photos rekey --apply` rota también los archivos de los documentos y sus ligas (se informa como `document_files` y `document_links`); no retires la llave vieja hasta que el informe diga que todo quedó en la nueva **y** hayan salido de la retención las copias de la base anteriores a la rotación (arriba). Los archivos de los documentos viven en el mismo bucket de fotos y su copia diaria los incluye.

### Espacio y costo

Una copia comprimida y cifrada de DEV pesa hoy decenas de MB (la base local de pruebas, 70 MB); con 17 copias como máximo se mantiene muy por debajo de los **10 GB gratuitos** de R2, y R2 no cobra la salida de datos. El uso se ve en Cloudflare → *R2* → *peditrack-backups* → *Metrics*. Las fotos (`bytea`) eran lo que más pesaba: desde la spec 084 viven en su propio bucket (arriba) y el respaldo de la base ya no las lleva. El bucket de fotos y su copia cuestan alrededor de 1.7 USD al mes cada uno con 10,000 familias (unos 120 GB; R2 da 10 GB gratis y no cobra la salida). En Railway el servicio `backup` solo cobra los minutos que corre cada noche.

### Si algo falla

`GET /ops/error-logs?endpointPrefix=job:backup` (mensajes fijos: configuración incompleta, candado, instantánea, volcado, cifrado, subida, registro en la base, retención, descarga, descifrado, restauración o conteos distintos) y la consola de la corrida en Railway. Una corrida que no consigue el candado porque otra sigue en curso termina sin hacer nada y sin falla.
