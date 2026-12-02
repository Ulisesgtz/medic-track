# Modelo de Datos: Migraciones automáticas (spec 091)

## Tabla `schema_migrations` (nueva; la crea el aplicador, no una migración numerada)

| Columna | Tipo | Regla |
|---|---|---|
| `version` | `integer` PRIMARY KEY | El número del archivo (`44` para `0044_x.sql`). Único. |
| `name` | `text NOT NULL` | Nombre del archivo sin el número ni `.sql` (`x`). |
| `checksum` | `text NOT NULL` | SHA-256 en hexadecimal (64 caracteres) del contenido, con `\r\n` normalizado a `\n`. |
| `applied_at` | `timestamptz NOT NULL DEFAULT now()` | Cuándo se aplicó o se reconoció. |
| `how` | `text NOT NULL` CHECK `how IN ('executed','baseline')` | `executed` la aplicó el aplicador; `baseline` ya estaba (reconocida en la adopción, de la `0001` a la `0043`). |

- Se crea con `CREATE TABLE IF NOT EXISTS` al inicio de cada `Up`, `Status` o `RequireCurrent` (`Status` y `RequireCurrent` solo la leen si existe y no la crean).
- No guarda datos de nadie. Entra en el respaldo diario (spec 069) como cualquier tabla y en la comprobación de conteos.
- No se borra ni se edita: solo se agregan filas.

## Migración (en memoria, desde el `embed.FS`)

| Campo | Origen |
|---|---|
| `Version` | Los 4 dígitos del nombre (`0044` → 44). Un archivo que no sea `NNNN_nombre.sql` es un error de compilación de la lista (y lo rechaza el CI). |
| `Name` | Lo que sigue al `_`, sin `.sql`. |
| `SQL` | El contenido. Para la ejecución, en la `0032` (y en cualquier archivo ≤ línea base) se quitan las líneas que son exactamente `BEGIN;` o `COMMIT;`. |
| `Checksum` | El de la tabla (se calcula sobre el contenido **original**, no sobre el limpio). |
| `Manual` | `true` si la primera línea es exactamente `-- peditrack:manual`. |

**Reglas al comparar con el registro**:
- una versión del registro que no está en los archivos significa que la base es más nueva que el código: el API arranca y deja una línea en la consola (FR-010);
- una versión que sí está en los archivos pero con otra huella hace que el API no arranque (FR-009);
- son **pendientes** los archivos sin fila en el registro, en orden ascendente.

## Línea base (constante en `baseline.go`)

- **`BaselineVersion = 43`**.
- **`baselineObjects`**: una lista inmutable de `{version, kind: table|column, table, column}`, **un elemento por versión** de la 1 a la 43. Por ejemplo `{1, table, accounts}`, `{29, table, child_device_links}`, `{31, column, consultations, utc_offset_minutes}` y `{43, column, consultations, photo_object}`. La lista exacta se saca de leer cada archivo en la implementación.
- **Detectar «base de la aplicación sin registro»**: `schema_migrations` vacía o inexistente, y `to_regclass('public.accounts') IS NOT NULL`.
- **Si todos los objetos existen**: se insertan las 43 filas con `how = 'baseline'`, cada una con la huella de su archivo, en una sola transacción y con el candado tomado.
- **Si falta alguno**: error `ErrBaselineMismatch`, que lista las versiones y los objetos que faltan. No se inserta nada.

## Estados de una migración (para `status`)

```text
pending ──(Up / apply)──▶ executed
pending (manual) ──(apply --include-manual)──▶ executed
(adopción de DEV) ──▶ baseline
```

No hay transición de vuelta: deshacer algo es una migración nueva.

## Fila en `error_logs` al fallar el arranque

| Campo | Valor |
|---|---|
| `endpoint` | `job:startup` |
| `message` | Fijo: `no se aplicó la migración 0044_nombre`, `la base no coincide con la línea base (0029)`, `migración 0044_nombre es manual y está pendiente`, `la huella de la 0012 cambió` u `otra copia está migrando (tiempo agotado)`. |
| `http_status` | nulo |
| `file`, `line` | Los del llamador (como `jobreport`). |
| `account_id` | nulo |

Solo si `error_logs` existe; si no existe, el error va solo a la consola.
