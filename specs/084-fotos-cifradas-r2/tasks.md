---
description: "Tareas de la spec 084: fotos cifradas en R2"
---

# Tareas: Fotos cifradas fuera de la base

**Entrada**: `specs/084-fotos-cifradas-r2/` (spec.md, plan.md, research.md, data-model.md, contracts/api.md, quickstart.md)

**Pruebas**: obligatorias (constitución, Principio VI): unitarias > 90 % de lo tocado en Go y React y E2E del guardado y del
`503` a 390 y 1280 px. Cada tarea de código lleva sus pruebas en el mismo cambio, primero en rojo (ub-mode).

**Organización**: por historia de usuario (US1–US4 de spec.md).

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- Rutas relativas a la raíz del repositorio

---

## Fase 1: Configuración

- [X] T001 Crear `backend/migrations/0043_photo_objects.sql` (cabecera `-- specs/084: …`) exactamente como `data-model.md`: en `consultations`, `vaccine_card_photos` y `medicine_cabinet_items` las columnas `photo_object TEXT NULL UNIQUE`, `photo_size INTEGER NULL` y `photo_type TEXT NULL CHECK (photo_type IN ('jpeg','png','gif','webp','heic'))`; el CHECK «las tres nulas o las tres no nulas»; `consultations`: `CHECK (photo_object IS NULL OR octet_length(photo) = 0)`; `vaccine_card_photos`: reemplazar el CHECK `octet_length(photo) > 0` por «bytea con contenido y sin objeto, o objeto y bytea vacío»; `medicine_cabinet_items`: `CHECK (photo_object IS NULL OR photo IS NULL)`; tablas `photo_object_deletions (object_key TEXT PRIMARY KEY, due_at TIMESTAMPTZ NOT NULL DEFAULT now(), attempts INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())` y `photo_backup_copies (object_key TEXT PRIMARY KEY, copied_at TIMESTAMPTZ NOT NULL, missing_since TIMESTAMPTZ NULL)`. Aplicarla en la base local y en la de E2E.

---

## Fase 2: Fundamental (bloquea todas las historias)

- [X] T002 Extraer el cliente de R2 de `backend/internal/backup/store.go` a `backend/internal/objectstore/` (+ pruebas): `Store` con `Put(ctx, key string, r io.Reader, size int64) error`, `Get(ctx, key) (io.ReadCloser, error)`, `Stat`, `Delete`, `List(ctx, prefix)`, `Copy(ctx, src Store, key, dstKey)`; `NewR2(accountID, accessKey, secret, bucket string, policy RetryPolicy)`; `MemoryStore` (con un modo «caído» para las pruebas). `backup` lo usa con su política de hoy (3 intentos, 5 s) y **sus pruebas siguen pasando sin cambios de comportamiento**.
- [X] T003 [P] Crear `backend/internal/photos/crypt.go` (+ prueba): `Seal(plain []byte, recipient age.Recipient) ([]byte, error)` y `Open(sealed []byte, ids []age.Identity) ([]byte, error)` con `filippo.io/age`; un objeto alterado o cifrado con una identidad desconocida falla; `ParseIdentities("AGE-SECRET-KEY-1…,…")` (la primera cifra).
- [X] T004 [P] Crear `backend/internal/photos/config.go` (+ prueba): lee `PHOTOS_R2_BUCKET`, `PHOTOS_R2_ACCESS_KEY_ID`, `PHOTOS_R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`, `PHOTO_AGE_IDENTITIES` y `PHOTOS_DRIVER` (`memory` solo si `FRONTEND_ORIGIN` es localhost, como el driver falso de pagos); `Enabled()`; sin configurar, un mensaje una vez en la consola («fotos en la base: falta …»).
- [X] T005 Crear `backend/internal/photos/store.go` y `ref.go` (+ pruebas con `MemoryStore`): `Ref{Object, Size, Type}`; `Save(ctx, img []byte) (Ref, error)` → detecta el tipo con `imagecheck`, nombre `p/<uuid v4>`, cifra y sube (falla → `ErrStorageUnavailable`); `Load(ctx, ref) ([]byte, error)` (timeout 10 s, un reintento corto); `Enqueue(ctx, tx, objectKey)` inserta en `photo_object_deletions`; las expresiones SQL «tiene foto» por tabla (`HasPhotoSQL`).
- [X] T006 Crear `backend/internal/photos/deleter.go` (+ prueba): `RunDeleter(ctx, pool, store, reporter)` cada minuto, lotes de 100 con `FOR UPDATE SKIP LOCKED`, borra en R2 y la fila; si falla, `attempts+1` y `due_at` con espera creciente (máx. 1 h); fallas como `job:photos` (`internal/jobreport`, mensajes fijos, sin nombres de objetos).
- [X] T007 Crear `backend/internal/photos/sweeper.go` (+ prueba): una vez al día lista el bucket y encola los objetos de más de 24 h que ninguna de las tres tablas nombra (FR-011).
- [X] T008 Cablear en `backend/cmd/api/main.go`: `photos.NewService` si `Enabled()`, `RunDeleter` y el barrido con el apagado limpio de los demás procesos.

**Punto de control**: `go test ./internal/objectstore/... ./internal/photos/... ./internal/backup/...` pasa; los respaldos no cambian.

---

## Fase 3: Historia 1 - Guardar y ver una foto como siempre (P1) 🎯 MVP

- [X] T009 [US1] Recetas, lectura doble en `backend/internal/consultation/` (+ pruebas): `GetByID`, `Photo` (PDF) y el detalle sirven de `photo_object` (vía `photos.Load`) o del bytea; si R2 falla al leer, el detalle sale sin foto con `photoUnavailable: true` y `GET …/photo` responde `503 photo_storage_unavailable`. Reemplazar los `octet_length(photo) > 0` (`repository.go` `checkPhotoCap`, `edit.go`, `historyexport/repository.go`, `export_batch.go`) por `HasPhotoSQL`.
- [X] T010 [US1] Recetas, escritura en `consultation/handler.go`, `edit_handler.go`, `repository.go` y `edit.go` (+ pruebas): con fotos habilitadas, `photos.Save` **antes** de la transacción (falla → `503 photo_storage_unavailable`, nada guardado); `INSERT`/`UPDATE` con `photo = ''` y la `Ref`; al editar con foto nueva, el objeto anterior a la cola en la misma transacción; si la transacción falla después de subir (tope `photo_limit_exceeded`, `edit_conflict`, validación), `Enqueue` del objeto nuevo. Sin fotos habilitadas, todo como hoy.
- [X] T011 [P] [US1] Cartilla en `backend/internal/vaccination/photo.go` y `handler_photo.go` (+ pruebas): `AddPhoto` sube antes (503) y guarda la `Ref`; `GetPhoto` lectura doble; `DeletePhoto` en una transacción que encola el objeto; el tope de 10 por hijo igual.
- [X] T012 [P] [US1] Botiquín en `backend/internal/cabinet/` (+ pruebas): `Create` y `Update` (conservar / quitar / reemplazar) suben antes y encolan el objeto viejo en una transacción; `Delete` encola; `GetPhoto` lectura doble; `HasPhoto` con `photo_object IS NOT NULL OR photo IS NOT NULL`.
- [X] T013 [P] [US1] Frontend: el error `photo_storage_unavailable` en `features/consultations/` (formulario de nueva y de editar), `features/vaccinations/` (subir foto) y `features/medicineCabinet/` (formulario) muestra «No se pudo guardar. Intenta de nuevo.» (aviso neutral, sin rojo) y **no pierde** lo escrito ni la foto elegida; `photoUnavailable` en `ConsultationDetailPage.tsx` muestra «No se pudo cargar la foto.». Pruebas de cada uno; textos en sus `*Text.ts`.

**Punto de control**: con `PHOTOS_DRIVER=memory`, guardar y ver una foto en los tres lugares funciona y la base no tiene bytes.

---

## Fase 4: Historia 2 - Mudanza de las fotos existentes (P1)

- [X] T014 [US2] Crear `backend/internal/photos/migrate.go` (+ prueba con Postgres real y `MemoryStore`): por tabla y por lotes, filas con bytea y sin `photo_object`: `Save`, volver a `Load` y comparar SHA-256, luego `UPDATE … SET photo_object, photo_size, photo_type, photo = ''/NULL WHERE id = $1 AND photo_object IS NULL AND sha256(photo) = $hash`; si la fila cambió, `Enqueue` del objeto; interrumpible y repetible; devuelve conteos por tabla (migradas, pendientes, fallidas). Prueba de interrupción a la mitad y de una subida que falla (la foto sigue en la base).
- [X] T015 [US2] Crear `backend/internal/photos/rekey.go` (+ prueba): vuelve a cifrar cada objeto con la primera identidad (baja, abre con cualquiera, sella, sube con el mismo nombre, comprueba).
- [X] T016 [US2] Crear `backend/cmd/photos/main.go` con la forma de `cmd/accounts` (`run(args, stdout, stderr) int`, `flag`, sin `--apply` solo cuenta, `signal.NotifyContext`): `migrate [--apply] [--batch N]`, `rekey [--apply]`, `keygen` (imprime la identidad y su destinatario una vez). Salida solo con conteos.

---

## Fase 5: Historia 3 - Respaldo propio de las fotos (P2)

- [X] T017 [US3] Crear `backend/internal/backup/photos.go` (+ prueba con dos `MemoryStore`): `CopyPhotos` lista el bucket de fotos (token de solo lectura, `PHOTOS_SOURCE_BUCKET`/`PHOTOS_READ_*`) y copia a `photos/<entorno>/<key>` en `peditrack-backups` lo que no esté en `photo_backup_copies`; marca `missing_since` de lo que ya no existe y borra la copia y la fila a los 183 días. Fallas en `error_logs` como `job:backup` con mensajes fijos.
- [X] T018 [US3] Llamar `CopyPhotos` al final de `backup run` (después del dump, solo si las variables de fotos están) en `backend/cmd/backup/main.go`; prueba de que `ApplyRetention` **nunca** toca `photos/`.
- [X] T019 [US3] Agregar `backup restore-photos [--apply]` en `backend/cmd/backup/main.go` y `internal/backup/photos.go` (+ prueba): con la base restaurada, copia de `photos/<entorno>/` al bucket de fotos los `photo_object` que falten y reporta cuántos no tienen copia (FR-018).

---

## Fase 6: Historia 4 - Borrar la cuenta borra sus fotos (P2)

- [X] T020 [US4] En `backend/internal/accountdeletion/purge.go` (+ prueba): antes de los `DELETE` de `consultations`, `vaccine_card_photos` y `medicine_cabinet_items`, `INSERT INTO photo_object_deletions SELECT photo_object …` de la cuenta en la misma transacción.
- [X] T021 [P] [US4] En `backend/internal/dataexport/collect.go` y `handler.go` (+ pruebas): «tiene foto» con `HasPhotoSQL`; la extensión sale de `photo_type` (o de los 16 bytes del bytea durante la mudanza); la foto de una fila con objeto se lee con `photos.Load`; si R2 falla a mitad del ZIP, el mismo manejo de `Stream` de hoy.
- [X] T022 [P] [US4] En `backend/internal/childmerge/repository.go` (+ prueba): los conteos de fotos con `HasPhotoSQL`; la unión mueve la referencia sin tocar el objeto (prueba de que el `photo_object` sigue igual y la foto se ve en el hijo de la familia).

---

## Fase 7: Pulido y transversal

- [X] T023 Crear `frontend/e2e/fotos-r2.spec.ts` (390 y 1280 px, API con `PHOTOS_DRIVER=memory`): guardar y ver la foto de una consulta, de la cartilla y del botiquín; con el almacén «caído» (variable de prueba del driver en memoria) guardar falla con «No se pudo guardar. Intenta de nuevo.» y el formulario conserva lo escrito; `expectNoA11yViolations`. Que `scripts/e2e-local.sh` arranque el API con `PHOTOS_DRIVER=memory` y una identidad de prueba generada en la corrida.
- [X] T024 Correr `go test ./... -cover`, `npx vitest run --coverage`, `scripts/e2e-local.sh` de `fotos-r2`, `botiquin`, `cartilla`, `nueva-consulta*`, `exportar*`, `eliminar-cuenta` y `unir-hijos*` (Chromium y WebKit), y `govulncheck`; crapper/dryer/mutator (ub-mode) sobre `internal/photos` y `internal/objectstore`.
- [X] T025 Documentación: `RESPALDOS.md` (crear el bucket y los dos tokens, `keygen` y **guardar la identidad fuera de los sistemas**, variables, mudanza, `restore-photos`), `DEPLOY.md` (variables del API y de `backup` en DEV y producción), `CLAUDE.md`, `backend/CLAUDE.md` (`internal/photos`, `internal/objectstore`, `cmd/photos`) y `frontend/CLAUDE.md`; `BACKLOG.md`: quitar las columnas `photo` cuando producción esté mudada y comprobada, y el aviso de privacidad (R2 guarda las fotos cifradas).

---

## Dependencias

- Fase 1 → Fase 2 → Fase 3 (MVP) → Fases 4, 5 y 6 (independientes entre sí, salvo que T021 y T022 usan `HasPhotoSQL` de T005) → Fase 7.
- T011, T012 y T013 son paralelas entre sí después de T009–T010 (archivos distintos).

## Paralelo

- T003 y T004 a la vez; T011, T012 y T013 a la vez; T021 y T022 a la vez.

## Estrategia

MVP = Fases 1–3: las fotos nuevas van cifradas a R2 y todo se sigue viendo. Luego la mudanza (US2), el respaldo (US3) y la purga y
exportaciones (US4). **Antes del merge**: el dueño aplica la `0043` en DEV. Producción se activa por variables: sin ellas todo
sigue en la base.
