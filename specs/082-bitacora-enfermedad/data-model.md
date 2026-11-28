# Modelo de datos: Bitácora de temperatura y síntomas (spec 082)

Migración `backend/migrations/0042_illness_log.sql` (cabecera `-- specs/082: …`). **Aplicarla en DEV antes del merge.**

## `illness_log_entries`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `UUID` PK | `gen_random_uuid()` |
| `account_id` | `UUID NOT NULL` → `accounts(id)` | cuenta dueña del sujeto (la del hijo, o el titular) |
| `child_id` | `UUID NULL` | con valor: del hijo; nulo: del titular. FK compuesta `(child_id, account_id)` → `children(id, account_id)` (la base no deja un hijo de otra cuenta) |
| `recorded_at` | `TIMESTAMPTZ NOT NULL` | no más de 5 min en el futuro; su fecha local (con `utc_offset_minutes`) no antes de `children.birth_date` |
| `utc_offset_minutes` | `SMALLINT NOT NULL` | `CHECK BETWEEN -840 AND 840` |
| `temperature_tenths` | `SMALLINT NULL` | `CHECK BETWEEN 300 AND 450` (30.0–45.0 °C) |
| `measure_site` | `TEXT NULL` | `CHECK IN ('axillary','oral','rectal','ear','forehead')`; solo con temperatura (`CHECK measure_site IS NULL OR temperature_tenths IS NOT NULL`) |
| `note` | `TEXT NULL` | `CHECK char_length(note) BETWEEN 1 AND 500` (el servicio recorta y guarda nulo si queda vacía) |
| `consultation_id` | `UUID NULL` → `consultations(id)` | misma persona: para un hijo `consultations.child_id = child_id`; para el titular `consultations.account_id = account_id AND child_id IS NULL`. Lo revisa el servicio en la transacción |
| `created_by_account_id` | `UUID NULL` → `accounts(id)` | autor; nulo tras purgar a la autora (spec 070) |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |
| `corrected_by_account_id` | `UUID NULL` → `accounts(id)` | |
| `corrected_at` | `TIMESTAMPTZ NULL` | `CHECK (corrected_at IS NOT NULL OR corrected_by_account_id IS NULL)` (no hay autor de corrección sin fecha; la fecha sí queda sola tras purgar a quien corrigió) |
| `version` | `INTEGER NOT NULL DEFAULT 1` | sube en cada corrección con cambios |

Índices: `(child_id, recorded_at DESC, id DESC) WHERE child_id IS NOT NULL`; `(account_id, recorded_at DESC, id DESC) WHERE child_id IS NULL`; `(consultation_id) WHERE consultation_id IS NOT NULL`.

**Regla «al menos uno»** (servicio): `temperature_tenths` o `note` o al menos un síntoma.

**Tope**: 5000 por sujeto, contado en la transacción del alta con la fila del sujeto bloqueada.

## `illness_log_symptoms`

| Columna | Tipo | Regla |
|---|---|---|
| `entry_id` | `UUID NOT NULL` → `illness_log_entries(id) ON DELETE CASCADE` | |
| `symptom_code` | `TEXT NOT NULL` → `symptoms(code)` | al escribir, solo síntomas activos |

PK `(entry_id, symptom_code)`. Corregir reemplaza el conjunto en la misma transacción.

## Ciclo de vida

```
alta (cualquier plan, nivel Mark en un hijo / el titular en lo propio)
  → corrección (autora o Full; expectedVersion; version+1, corrected_by/at)
  → baja (autora o Full; expectedVersion; DELETE real, síntomas en cascada)
```

No hay estados. Unir hijos (spec 074) mueve `child_id`/`account_id` y conserva todo lo demás. Purgar la cuenta (spec 070) borra sus anotaciones y deja sin autor lo que su persona anotó en hijos de otra cuenta.

## Lectura derivada (no se guarda)

- `temperature` = `temperature_tenths / 10.0` (un decimal).
- `createdByName` / `correctedByName`: nombre de pila de la cuenta, o nulo.
- `canEdit`: `actor.Full OR created_by_account_id = actor` (en lo propio: solo el titular).
