# Modelo de datos: Medicamento «en caso de»

Migración **`backend/migrations/0044_as_needed_medications.sql`** (sin `BEGIN;`/`COMMIT;`, aditiva; la aplica el API al arrancar, spec 091).

## `medications` (existente, cambia)

| Columna | Antes | Ahora |
|---|---|---|
| `kind` | — | `TEXT NOT NULL DEFAULT 'scheduled'`, CHECK `kind IN ('scheduled','as_needed')` |
| `indication` | — | `TEXT NULL` |
| `frequency_hours` | `INTEGER NOT NULL` | `INTEGER NULL` |
| `duration_days` | `INTEGER NOT NULL` | `INTEGER NULL` |
| `start_time` | `TIME NULL` | sin cambio |
| `ended_at` | `TIMESTAMPTZ NULL` | sin cambio; en `as_needed` = «Ya no se usa» |

CHECK `medications_kind_shape`:

```text
(kind = 'scheduled' AND frequency_hours IS NOT NULL AND duration_days IS NOT NULL AND indication IS NULL)
OR
(kind = 'as_needed' AND frequency_hours IS NULL AND duration_days IS NULL AND start_time IS NULL
 AND indication IS NOT NULL AND char_length(indication) BETWEEN 1 AND 200)
```

- Las filas existentes quedan `scheduled` por el `DEFAULT` y cumplen el CHECK sin relleno (todas tienen frecuencia y duración).
- **Invariante**: un medicamento `as_needed` nunca tiene filas en `doses` ni en `medication_extensions` (lo garantiza el servicio; una prueba de repositorio lo vigila).
- El tipo no cambia después de insertar (lo garantiza el servicio de edición: 400 `kind_change`).

## `as_needed_doses` (nueva)

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `medication_id` | `UUID NOT NULL REFERENCES medications (id)` | el medicamento debe ser `as_needed` (servicio, con la fila bloqueada) |
| `given_at` | `TIMESTAMPTZ NOT NULL` | ≤ ahora + 2 min; su fecha local ≥ la fecha de la consulta |
| `note` | `TEXT NULL` | CHECK `note IS NULL OR char_length(note) BETWEEN 1 AND 200` |
| `recorded_by_account_id` | `UUID NULL REFERENCES accounts (id)` | quien la registró; nulo solo tras purgar su cuenta |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ NULL` | se fija al corregir hora o nota |

Índice: `as_needed_doses_medication_given (medication_id, given_at DESC, id)`.

Límite: 500 filas por `medication_id`, revisado en la transacción de registrar con `medications … FOR UPDATE`.

## Reglas de acceso (sin columnas nuevas)

| Acción | Nivel | Además |
|---|---|---|
| Ver medicamento y tomas | Mark (`seesConsultation`) | |
| Registrar | Mark | `as_needed`, no finalizado, consulta no `record_only`, < 500 |
| Corregir / borrar | Mark | autor de la toma **o** Full |
| «Ya no se usa» | Full (`fullConsultation`) | |
| Bloque del hijo | Mark sobre el hijo (`seesChild`) | |
| Bloque propio | `seesPerson` | lo propio compartido: Tutor de familia de pago mientras comparte (spec 058) |

Ninguna depende del plan. El teléfono del hijo no alcanza nada de esto.

## Estados y transiciones

```text
Medicamento as_needed:  activo ──«Ya no se usa»──► finalizado (ended_at)   [irreversible]
                        activo: registrar, corregir, borrar
                        finalizado: corregir, borrar (no registrar)

Toma registrada:        creada ──corregir──► corregida (updated_at)
                        creada/corregida ──borrar──► (no existe)
```

No hay estados derivados (pendiente, sin registrar, cancelada) para una toma registrada.

## Lo que cubre la purga, la descarga y la unión

- **Purga** (`accountdeletion/purge.go`): borrar `as_needed_doses` de los medicamentos de la cuenta antes de `medications`; poner `recorded_by_account_id = NULL` en las tomas que la cuenta registró en medicamentos de otras cuentas.
- **Descarga** (`dataexport`): `medicamentos.tipo` (`con horario`/`en caso de`), `medicamentos.indicacion`, CSV `tomas_en_caso_de` (`medicamento_id`, `fecha_hora`, `nota`, `registrada_por`).
- **Unión de hijos** (`childmerge`): se mueve con su consulta sin `UPDATE` propio; la tabla entra en el inventario de la prueba.
