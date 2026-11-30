# Modelo de datos: fotos cifradas en R2

Migración **`0043_photo_objects.sql`** (aplicarla en DEV **antes** del merge, como siempre).

## Columnas nuevas (en `consultations`, `vaccine_card_photos` y `medicine_cabinet_items`)

| Columna | Tipo | Regla |
|---|---|---|
| `photo_object` | `TEXT NULL` | Nombre del objeto en el bucket de fotos: `p/<uuid v4>`. `UNIQUE` en cada tabla. |
| `photo_size` | `INTEGER NULL` | Bytes de la imagen **sin cifrar**; obligatorio si hay `photo_object`. |
| `photo_type` | `TEXT NULL` | `jpeg` \| `png` \| `gif` \| `webp` \| `heic`; obligatorio si hay `photo_object`. |

Restricciones:
- `consultations`: `photo` sigue `NOT NULL`; `CHECK (photo_object IS NULL OR octet_length(photo) = 0)`.
- `vaccine_card_photos`: el `CHECK (octet_length(photo) > 0)` se reemplaza por
  `CHECK ((photo_object IS NULL AND octet_length(photo) > 0) OR (photo_object IS NOT NULL AND octet_length(photo) = 0))`.
- `medicine_cabinet_items`: `CHECK (photo_object IS NULL OR photo IS NULL)`.
- En las tres: `CHECK ((photo_object IS NULL) = (photo_size IS NULL) AND (photo_object IS NULL) = (photo_type IS NULL))`.

«Tiene foto»: `photo_object IS NOT NULL OR octet_length(photo) > 0` (receta y cartilla) y
`photo_object IS NOT NULL OR photo IS NOT NULL` (botiquín), en un solo lugar del código por tabla.

## `photo_object_deletions` (cola de borrados)

| Columna | Tipo | Regla |
|---|---|---|
| `object_key` | `TEXT PRIMARY KEY` | Nombre a borrar en el bucket de fotos. |
| `due_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | Siguiente intento (espera creciente). |
| `attempts` | `INTEGER NOT NULL DEFAULT 0` | |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |

Se inserta en la **misma transacción** que reemplaza, quita o borra la foto (incluida la purga, spec 070). Sin datos de la cuenta.

## `photo_backup_copies` (lo escribe solo el servicio de respaldos)

| Columna | Tipo | Regla |
|---|---|---|
| `object_key` | `TEXT PRIMARY KEY` | Nombre en el bucket de fotos. |
| `copied_at` | `TIMESTAMPTZ NOT NULL` | Cuándo se copió a `peditrack-backups/photos/<entorno>/`. |
| `missing_since` | `TIMESTAMPTZ NULL` | Primera corrida en que ya no estaba en el bucket de fotos; a los 183 días se borra la copia y la fila. |

## Configuración

| Variable | Quién | Uso |
|---|---|---|
| `PHOTOS_R2_BUCKET`, `PHOTOS_R2_ACCESS_KEY_ID`, `PHOTOS_R2_SECRET_ACCESS_KEY` | API | Lectura y escritura del bucket de fotos. `R2_ACCOUNT_ID` se comparte. |
| `PHOTO_AGE_IDENTITIES` | API (y `cmd/photos`) | Identidades age separadas por comas; la primera cifra. **Nunca** en la base, el bucket ni el repositorio. |
| `PHOTOS_DRIVER` | API | `memory` solo en E2E y desarrollo. |
| `PHOTOS_SOURCE_BUCKET`, `PHOTOS_READ_ACCESS_KEY_ID`, `PHOTOS_READ_SECRET_ACCESS_KEY` | servicio `backup` | Solo lectura del bucket de fotos para copiarlo. |

Sin las del API, todo se guarda en el bytea como hoy (FR-005).
