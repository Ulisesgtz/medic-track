# Investigación: fotos cifradas en R2

Mapa del código leído el 2026-11-30 (rama `feature/084-fotos-cifradas-r2`, última migración `0042`).

## R0. Dónde están hoy las fotos

| Lugar | Columna | Escribe | Lee | Borra |
|---|---|---|---|---|
| Receta | `consultations.photo BYTEA NOT NULL` (0006); «sin foto» = bytea **vacío**; «tiene foto» = `octet_length(photo) > 0` en 6 lugares | `consultation/repository.go` `insert` (crear, hijo y propia, tope `checkPhotoCap` de 100 por cuenta, cuenta bloqueada); `edit.go` `saveConsultation` **sobrescribe** si llega foto | `GET /consultations/{id}` (detalle con `photoBase64`), `PUT` (responde el detalle), `GET /consultations/{id}/photo` (PDF) | solo la purga (`accountdeletion/purge.go:87`) |
| Cartilla | `vaccine_card_photos.photo BYTEA NOT NULL CHECK (>0)` (0028) | `vaccination/photo.go` `AddPhoto` (hijo bloqueado, tope 10) | `GET …/vaccine-card-photos/{photoId}` | `DeletePhoto` (un `DELETE`), purga |
| Botiquín | `medicine_cabinet_items.photo BYTEA NULL` (0033) | `cabinet/repository.go` `Create` / `Update` (conservar, quitar o reemplazar) | `GET …/medicine-cabinet/{itemId}/photo` | `Delete`, `Update` (quitar), purga |

Todas las fotos viajan al cliente como **base64 dentro de JSON** (`base64.StdEncoding`). Otras lecturas: `dataexport` (lee 16 bytes
para la extensión y una foto por id), `historyexport`/`export_batch` (solo si hay foto), `childmerge` (cuenta fotos y **mueve
filas con `UPDATE child_id/account_id`**, sin tocar bytes). Sin conexión (spec 067) ya quita `photoBase64`.

## R1. Cifrado: age con una identidad del servidor

**Decisión**: cifrar cada foto con **age** (`filippo.io/age`, ya en el proyecto por los respaldos, `backup/crypt.go`) para el
destinatario de una **identidad X25519 del servidor**. La configuración `PHOTO_AGE_IDENTITIES` lleva una o más identidades
(`AGE-SECRET-KEY-1…`, separadas por comas): la **primera** cifra lo nuevo y **todas** sirven para descifrar.

**Por qué**: age autentica el contenido (un objeto alterado falla al descifrar, FR-002), ya está auditado y en el proyecto, y la
lista de identidades da la rotación gratis (FR-007): se agrega la nueva al inicio, se corre `photos rekey` y se retira la vieja.
La llave del dueño de los respaldos **no sirve** aquí (su privada no vive en ningún sistema y el API tiene que descifrar al servir).

**Alternativas descartadas**: AES-GCM a mano con versiones de llave (más código propio de criptografía); el cifrado del lado del
servidor de R2 (Cloudflare tendría la llave, no cumple «ni Cloudflare ni quien tenga el token»).

La copia de la identidad fuera de los sistemas (FR-006) se guarda igual que la de los respaldos (`RESPALDOS.md`).

## R2. Nombre del objeto

**Decisión**: `p/<uuid v4>` en un bucket por entorno (`peditrack-photos-dev`, `peditrack-photos`). Sin cuenta, hijo, tipo ni fecha
(FR-003). Como la unión de hijos (spec 074) mueve la referencia con `UPDATE`, el nombre no cambia nunca.

## R3. Esquema: referencia junto a la columna vieja

**Decisión** (migración `0043_photo_objects.sql`): en las tres tablas, columnas nuevas `photo_object TEXT NULL` (el nombre),
`photo_size INTEGER NULL` y `photo_type TEXT NULL` (`jpeg`/`png`/`gif`/`webp`/`heic`, detectado al guardar con `imagecheck`;
lo usan la descarga y el PDF sin bajar la foto). Las columnas `photo` se quedan:
- `consultations.photo` sigue `NOT NULL` (se escribe vacío cuando hay `photo_object`);
- el `CHECK (octet_length(photo) > 0)` de `vaccine_card_photos` pasa a «bytea con contenido **o** `photo_object`»;
- un `CHECK` en cada tabla impide tener las dos cosas a la vez.

«Tiene foto» pasa a una sola expresión SQL por tabla (`photo_object IS NOT NULL OR octet_length(photo) > 0`), que reemplaza los 6
`octet_length` de recetas y los `photo IS NOT NULL` del botiquín.

Durante la mudanza (FR-009) la app sirve de donde esté: `photo_object` primero, si no el bytea. Una migración **posterior**, cuando
producción esté mudada y comprobada, quita las columnas `photo` (fuera de esta spec; queda en el BACKLOG).

## R4. Cola de borrados (outbox)

**Decisión**: tabla `photo_object_deletions (object_key TEXT PRIMARY KEY, due_at, attempts, created_at)`. Reemplazar, quitar o
borrar una foto, y la purga, **insertan el nombre viejo en la misma transacción** que cambia la fila; un proceso del API
(`photos.RunDeleter`, cada minuto, por lotes) borra el objeto en R2 y la fila de la cola. Si R2 falla, se reintenta con espera
creciente y se reporta como `job:photos` (spec 018). Así nunca queda una fila borrada con su objeto vivo para siempre (FR-012,
FR-013) y la purga no espera a R2.

## R5. Guardar con R2 caído (FR-010, opción B) y fotos huérfanas (FR-011)

- El manejador **cifra y sube primero**, y solo después abre la transacción. Si la subida falla: `503 photo_storage_unavailable`,
  no se guarda nada. El frontend (formulario de la consulta, cartilla, botiquín) muestra «No se pudo guardar. Intenta de nuevo.»
  sin perder lo escrito (los formularios ya conservan los datos ante un error; se agrega el texto).
- Si la transacción falla después de subir (tope, conflicto de versión, validación), el manejador mete el objeto en la cola de
  borrados (best effort). Como respaldo, un barrido diario del API lista el bucket y borra los objetos de **más de 24 h** que
  ninguna tabla nombra (FR-011).

## R6. Servir la foto

El API baja el objeto, lo descifra y responde **el mismo JSON con base64 de hoy**: el frontend no cambia para ver fotos (FR-020).
Un cliente de R2 propio de las fotos: timeout de 10 s, un reintento corto, sin las esperas de 5 s del de respaldos. Las fotos
caben en memoria (≤ 8 MiB).

## R7. Cliente de R2 compartido

`internal/backup/store.go` (minio-go, endpoint `<cuenta>.r2.cloudflarestorage.com`) recibe `backup.Config`. **Decisión**: extraer
el cliente a `internal/objectstore` (`Put` con tamaño conocido, `Get`, `Stat`, `Delete`, `List`, `Copy`) con su propia política de
reintentos; `backup` lo usa con la suya. `MemoryStore` pasa al mismo paquete para las pruebas.

## R8. Respaldo de las fotos (FR-016, FR-017)

**Decisión**: un paso nuevo del servicio `backup` (`backup photos`, en la misma corrida diaria después del de la base):
1. lista el bucket de fotos y copia a `peditrack-backups` bajo `photos/<entorno>/p/<uuid>` lo que no esté ya copiado (los
   objetos ya van cifrados: se copian tal cual);
2. lleva en la tabla `photo_backup_copies (object_key, copied_at, missing_since)` cuándo dejó de existir cada objeto en el
   bucket de fotos;
3. borra la copia cuando lleva **más de 183 días** sin existir (lo mismo que la copia mensual más vieja de la base, decisión del
   dueño).

El servicio `backup` necesita **solo lectura** del bucket de fotos (un token aparte) y conserva su escritura en `peditrack-backups`;
el API **no** tiene acceso al bucket de respaldos.

La retención de la base (`ApplyRetention`) solo debe tocar `<entorno>/…dump.age`: se agrega una prueba de que nunca toca `photos/`.

## R9. Restaurar

`backup restore-photos [--apply]`: con la base ya restaurada, recorre los `photo_object` de las tres tablas, copia de
`photos/<entorno>/…` al bucket de fotos lo que falte y reporta cuántos no tienen copia (FR-018). Se documenta en `RESPALDOS.md`.

## R10. Mudanza

`cmd/photos migrate [--apply] [--batch 50]`, con la forma de `cmd/accounts` (sin `--apply` solo cuenta). Por cada fila con
bytea y sin `photo_object`: cifra, sube, **vuelve a bajar y descifra y compara SHA-256**, y en una transacción hace
`UPDATE … SET photo_object, photo_size, photo_type, photo = '' (o NULL) WHERE id = $1 AND photo_object IS NULL AND
sha256(photo) = $hash` (si la fila cambió mientras tanto, se deja y el objeto va a la cola de borrados). Interrumpible y
repetible (FR-008). Reporta conteos por tabla. `cmd/photos rekey [--apply]` vuelve a cifrar con la primera identidad.

## R11. Sin configurar (FR-005)

Sin `PHOTOS_R2_*` o sin `PHOTO_AGE_IDENTITIES`, el API guarda en el bytea como hoy y lo dice una vez en la consola. Las E2E y el
desarrollo local corren así por omisión; un `PHOTOS_DRIVER=memory` (solo E2E y desarrollo, como `PAYMENTS_DRIVER=fake`) usa un
almacén en memoria para probar el camino nuevo de punta a punta.

## R12. Costo

R2: 0.015 USD/GB-mes (10 GB gratis), sin cobro por descarga; operaciones dentro de la capa gratuita. Con 10,000 familias × 30
fotos × 0.4 MB ≈ 120 GB: ~1.7 USD/mes el bucket de fotos y otro tanto la copia (SC-007 < 5 USD).
