# Plan de Implementación: Fotos cifradas fuera de la base

**Rama**: `feature/084-fotos-cifradas-r2` | **Fecha**: 2026-11-30 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `specs/084-fotos-cifradas-r2/spec.md`

## Resumen

Las fotos de recetas, cartillas y botiquín pasan de columnas bytea a un bucket de R2 por entorno, **cifradas con age** para una
identidad del servidor (rotable). La base guarda solo `photo_object`/`photo_size`/`photo_type`; las rutas y los JSON no cambian
(la foto sigue saliendo en base64 del API, que revisa permisos y descifra). Se sube **antes** de la transacción: si R2 falla,
`503` y no se guarda nada. Los borrados van por una cola en la misma transacción (outbox) y un proceso del API los aplica; un
barrido borra huérfanas. Un comando muda las fotos existentes con verificación por hash; el servicio de respaldos copia el bucket
a `peditrack-backups/photos/` y conserva las copias de fotos borradas 183 días. Sin las variables nuevas, todo sigue en el bytea.

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27.4 (backend), TypeScript + React 19 (frontend PWA)

**Dependencias Principales**: chi, pgx, `filippo.io/age` y `minio-go/v7` (ya en el proyecto por los respaldos). Sin nuevas.

**Almacenamiento**: PostgreSQL (`0043_photo_objects.sql`, [data-model.md](data-model.md)) + Cloudflare R2 (bucket de fotos por
entorno; copia en `peditrack-backups`)

**Pruebas**: `go test` con Postgres real y un almacén en memoria; Vitest; Playwright (Chromium y WebKit, 390 y 1280 px) con
`scripts/e2e-local.sh` y `PHOTOS_DRIVER=memory`

**Plataforma Objetivo**: API y servicio `backup` en Railway; PWA sin cambios salvo el aviso del `503`

**Tipo de Proyecto**: aplicación web (backend + frontend)

**Objetivos de Rendimiento**: ver una foto ≤ 1 s más que hoy (SC-003); guardar con foto ≤ 1 s más que hoy

**Restricciones**: nada de salud en nombres de objetos ni en `error_logs`; el API nunca tiene acceso al bucket de respaldos;
nunca se borra un bytea sin comprobar la copia; las fotos ≤ 8 MiB caben en memoria

**Escala/Alcance**: 3 tablas, ~10 rutas tocadas, 1 paquete nuevo (`internal/photos`) + 1 extraído (`internal/objectstore`),
2 comandos, 1 paso del servicio de respaldos, 1 aviso nuevo en 3 formularios

## Verificación de la Constitución

| Principio | Revisión | Estado |
|---|---|---|
| I. Registra, nunca interpreta | No toca contenido ni textos médicos | ✅ |
| II. Privacidad | Fotos cifradas antes de salir del servidor; nombres opacos; sin liga pública; la llave solo en la configuración y en la copia fuera de línea del dueño; purga con cola; copias borradas a los 183 días. **Pendiente del dueño**: el aviso de privacidad dice que R2 guarda también las fotos cifradas | ✅ |
| III. Stack fijo | Go, PostgreSQL, React PWA; R2 ya se usa para los respaldos; sin librerías nuevas | ✅ |
| IV. Freemium | Sin cambios de plan; los topes siguen iguales | ✅ |
| V. Simplicidad | Reusa age y el cliente de R2; las rutas y el frontend no cambian; las columnas viejas se quitan en una migración posterior | ✅ |
| VI. Cobertura | > 90 % en `internal/photos` y `internal/objectstore`; E2E del guardado y del `503` en los dos anchos | ✅ |

**Re-verificación tras el diseño**: sin violaciones.

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/084-fotos-cifradas-r2/
├── spec.md
├── plan.md              # este archivo
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Código Fuente

```text
backend/
├── migrations/0043_photo_objects.sql
├── internal/objectstore/          # extraído de backup/store.go: Put, Get, Stat, Delete, List, Copy, MemoryStore
├── internal/photos/               # nuevo
│   ├── config.go                  # PHOTOS_*, PHOTO_AGE_IDENTITIES; Enabled()
│   ├── crypt.go                   # age: Seal / Open con la lista de identidades
│   ├── store.go                   # Save (cifra+sube, devuelve Ref), Load (baja+descifra), Forget (encola)
│   ├── ref.go                     # Ref {Object, Size, Type}; SQL «tiene foto» por tabla
│   ├── deleter.go                 # RunDeleter: cola photo_object_deletions (job:photos)
│   ├── sweeper.go                 # huérfanas de > 24 h
│   └── migrate.go / rekey.go      # lógica de los comandos
├── cmd/photos/main.go             # migrate, rekey, keygen
├── internal/backup/photos.go      # copia diaria, retención 183 días, restore-photos
├── internal/consultation/…        # crear, editar, leer, PDF con photos
├── internal/vaccination/photo.go
├── internal/cabinet/…
├── internal/dataexport/collect.go, handler.go
├── internal/childmerge/repository.go   # conteo «tiene foto»
├── internal/accountdeletion/purge.go   # encola los objetos antes del DELETE
└── cmd/api/main.go                # cablea photos, RunDeleter, sweeper

frontend/src/
├── features/consultations/ (formulario), features/vaccinations/, features/medicineCabinet/
│   └── el error photo_storage_unavailable → «No se pudo guardar. Intenta de nuevo.» sin perder lo escrito
└── features/consultations/ConsultationDetailPage.tsx  # photoUnavailable → «No se pudo cargar la foto.»
```

**Decisión de estructura**: un paquete `photos` que todos los dueños de fotos usan, para que el cifrado, los nombres y la cola
vivan en un solo lugar; `objectstore` se comparte con `backup`.

## Orden de entrega

1. `objectstore` (extraer sin cambiar el comportamiento de los respaldos) y `photos` con almacén en memoria.
2. Migración `0043` y lectura doble (objeto o bytea) en las tres tablas.
3. Escritura nueva con `503` y cola de borrados; purga y unión.
4. Descarga de datos y PDF.
5. Mudanza (`cmd/photos`).
6. Respaldo y restauración de fotos en el servicio `backup`.
7. Frontend (los dos avisos) y E2E.
8. Documentación: `RESPALDOS.md`, `DEPLOY.md`, `CLAUDE.md` (x3), BACKLOG (quitar las columnas `photo` después de la mudanza en
   producción).

## Al terminar

- **Pasos del dueño** ([quickstart.md](quickstart.md)): aplicar la `0043` en DEV antes del merge, crear el bucket y los dos tokens,
  generar la identidad y guardar su copia, variables, correr la mudanza y la restauración de prueba, actualizar el aviso de
  privacidad.

## Seguimiento de Complejidad

Sin violaciones de la constitución que justificar.
