# Modelo de datos: Documentos y estudios (spec 103)

La migración es `backend/migrations/0046_documents.sql`. Es solo aditiva, sin `BEGIN`/`COMMIT`, y la aplica el API al arrancar
(spec 091). Agrega tres tablas y no cambia ningún dato existente.

## `documents`

Un documento de un hijo (`child_id` con valor) o del titular (`child_id` nulo y `account_id` = la persona). Se modela como
`illness_log_entries` (spec 082).

| Columna | Tipo | Regla |
|---|---|---|
| `id` | UUID PK | `gen_random_uuid()` |
| `account_id` | UUID NOT NULL → `accounts` | Cuenta dueña del hijo, o la persona titular |
| `child_id` | UUID NULL | `FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id)`: la base rechaza otro hijo u otra cuenta |
| `title` | TEXT NOT NULL | 1–120 caracteres (`char_length`), sin espacios solo; la app recorta los extremos |
| `doc_type` | TEXT NOT NULL | CHECK `IN ('lab_test','imaging','insurance','certificate','medical_summary','other')` (FR-003) |
| `study_date` | DATE NOT NULL | No futura en Ciudad de México y, en un hijo, no anterior al nacimiento (revisado en la transacción, R11) |
| `place` | TEXT NULL | 1–120 caracteres |
| `note` | TEXT NULL | 1–1 000 caracteres |
| `created_by_account_id` | UUID NULL → `accounts` | Nulable: la purga deja sin autor lo hecho en hijos de otra familia |
| `created_at` | TIMESTAMPTZ NOT NULL | `now()` |
| `corrected_by_account_id` | UUID NULL → `accounts` | «Corregido … por Ana» |
| `corrected_at` | TIMESTAMPTZ NULL | CHECK: si es nula, también lo es `corrected_by_account_id` |
| `version` | INTEGER NOT NULL | Empieza en 1 y sube en cada edición con cambios (R10) |

**Índices**:

- `idx_documents_child (child_id, study_date DESC, created_at DESC, id DESC) WHERE child_id IS NOT NULL`
- `idx_documents_person (account_id, study_date DESC, created_at DESC, id DESC) WHERE child_id IS NULL`

**Orden de la lista** (FR-001): `study_date DESC, created_at DESC, id DESC`.

**Al menos un archivo o una liga**: lo revisa el servicio dentro de la transacción. La base no puede expresarlo entre tablas.

## `document_files`

Un archivo **adjunto** a un documento o **en espera**, recién subido y aún sin documento (R3).

| Columna | Tipo | Regla |
|---|---|---|
| `id` | UUID PK | También es el `uploadId` mientras espera |
| `document_id` | UUID NULL → `documents (id) ON DELETE CASCADE` | `NULL` = en espera |
| `account_id` | UUID NOT NULL → `accounts` | El sujeto, igual que en `documents` |
| `child_id` | UUID NULL | `FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id)` |
| `uploaded_by_account_id` | UUID NULL → `accounts` | Quién lo subió; solo esa persona lo adjunta mientras espera |
| `file_kind` | TEXT NOT NULL | CHECK `IN ('jpeg','png','webp','pdf')` (detectado por firma, R4) |
| `original_name` | TEXT NOT NULL | 1–120 caracteres, sin `/`, `\` ni caracteres de control (el servidor los quita antes de guardar); por omisión «Foto» / «Documento.pdf» |
| `photo_object` | TEXT NOT NULL | Nombre opaco `p/<uuid>` en el bucket (el mismo nombre de columna que la spec 084, para el barrido y el rekey) |
| `photo_size` | INTEGER NOT NULL | Bytes antes de cifrar; CHECK `BETWEEN 1 AND 10485760` |
| `sort_order` | SMALLINT NULL | Orden en el documento; CHECK: `NULL` si y solo si `document_id` es `NULL` |
| `created_at` | TIMESTAMPTZ NOT NULL | `now()`; los que esperan más de 24 h los borra el proceso `job:documents` |

**Índices y restricciones**:

- `UNIQUE (document_id, sort_order)`.
- `idx_document_files_pending (uploaded_by_account_id, created_at) WHERE document_id IS NULL`.
- `UNIQUE (photo_object)`.

## `document_links`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | UUID PK | |
| `document_id` | UUID NOT NULL → `documents (id) ON DELETE CASCADE` | |
| `url_sealed` | BYTEA NOT NULL | La dirección `https://` cifrada con age (R5); en claro tiene 1–2 000 caracteres y pasa `httpsurl.CheckLink` |
| `name` | TEXT NULL | 1–80 caracteres |
| `sort_order` | SMALLINT NOT NULL | `UNIQUE (document_id, sort_order)` |

**No se guarda** el dominio: se deriva de la dirección descifrada al leer (`host`, en punycode).

## Topes (revisados en la transacción, R9)

| Tope | Valor | Error |
|---|---|---|
| Documentos por sujeto | 300 | 422 `document_limit_exceeded` |
| Archivos por documento | 10 | 422 `file_limit_exceeded` |
| Ligas por documento | 5 | 422 `link_limit_exceeded` |
| Archivos en espera por persona | 20 | 422 `pending_upload_limit_exceeded` |
| Foto | 8 MiB | 400 `file` `too_large` |
| PDF | 10 MiB | 400 `file` `too_large` |

## Ciclo de vida de un archivo

```text
subido (document_id NULL) ──adjuntar al crear/editar──▶ adjunto ──quitar en la edición / eliminar documento──▶ fila borrada
      │                                                                                 │
      └──24 h sin adjuntar (job:documents)──▶ fila borrada ──────────────────────────────┴──▶ objeto en photo_object_deletions
                                                                                               (en la misma transacción)
```

El objeto se sube **antes** de insertar la fila. Si la inserción falla, `photos.Service.Discard` lo encola, y el barrido diario
atrapa lo que se escape.

## Lo que cambia en tablas y paquetes existentes

| Dónde | Cambio |
|---|---|
| `photos/sweeper.go` | `NOT EXISTS` también en `document_files.photo_object` |
| `photos/rekey.go` | Recorre los objetos de `document_files` y vuelve a cifrar `document_links.url_sealed` |
| `childprofile.conflicts()` | Cuenta `documents.study_date < nueva fecha` del hijo |
| `childmerge` | Mueve `documents` y `document_files` (`child_id`, `account_id`) |
| `accountdeletion/purge.go` | Encola objetos, borra los documentos del sujeto y deja sin autor lo de otras familias |
| `dataexport` | Tablas `documentos`, `documentos_archivos` y `documentos_ligas`, la carpeta `documentos/` del ZIP y `writeCSV` neutralizado para todas las tablas |

## Tipos de documento (catálogo cerrado)

| Código | Texto en la app |
|---|---|
| `lab_test` | Análisis de laboratorio |
| `imaging` | Estudio de imagen |
| `insurance` | Póliza o seguro |
| `certificate` | Certificado o constancia |
| `medical_summary` | Indicaciones o resumen médico |
| `other` | Otro |

Ampliar el catálogo es una migración nueva que cambia el CHECK y la lista de la app. No es parte de esta entrega.
