# Modelo de Datos: Liga de solo lectura para el pediatra

Migración nueva: `backend/migrations/0047_doctor_links.sql` (aditiva, sin `BEGIN;`/`COMMIT;`, nunca se edita una vez
publicada). Solo una tabla; los datos del hijo **no** se copian: la vista los lee al día (research R3).

## Tabla `doctor_links`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `UUID` PK | `DEFAULT gen_random_uuid()` |
| `child_id` | `UUID NOT NULL` | Hijo de la liga |
| `account_id` | `UUID NOT NULL` | Cuenta dueña del hijo (la familia); FK compuesta `(child_id, account_id)` → `children (id, account_id)` `ON DELETE CASCADE`, como `child_device_links` (0029) |
| `token_hash` | `BYTEA NOT NULL UNIQUE` | SHA-256 del identificador (32 bytes); el identificador nunca se guarda |
| `sections` | `TEXT[] NOT NULL` | Subconjunto no vacío y sin repetidos de `consultations`, `record`, `vaccinations`, `growth` (CHECK: `cardinality(sections) BETWEEN 1 AND 4 AND sections <@ ARRAY[...]`; los repetidos los rechaza el handler) |
| `note` | `TEXT NULL` | ≤ 60 caracteres (CHECK `char_length(note) <= 60`); solo la ve la familia |
| `expires_at` | `TIMESTAMPTZ NOT NULL` | `created_at` + 24 h / 7 días / 30 días, calculado en el servidor |
| `created_by` | `UUID NULL` | Cuenta del Tutor que la creó (FK `accounts(id)` `ON DELETE SET NULL`, ver nota) |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |
| `last_opened_at` | `TIMESTAMPTZ NULL` | Última apertura válida; `NULL` = «Aún no se abre» |
| `revoked_at` | `TIMESTAMPTZ NULL` | Cuándo se cortó |
| `revoked_by` | `UUID NULL` | Cuenta del Tutor que la cortó |

**Nota sobre `created_by` / `revoked_by`**: ambas `UUID NULL` con FK a `accounts(id)` `ON DELETE SET NULL`. Si un Tutor que
sale de la familia o borra su cuenta creó una liga, la liga sigue siendo de la familia (caso límite de la spec) y la lista
muestra «Alguien de la familia».

**Índices**

- `UNIQUE (token_hash)` — búsqueda de `view`.
- `(child_id, created_at DESC)` — lista de la familia.

**CHECKs**

- `revoked_at IS NULL OR revoked_at >= created_at`
- `expires_at > created_at`

## Estados (derivados, no guardados)

```text
vigente  = revoked_at IS NULL AND expires_at > now()
cortada  = revoked_at IS NOT NULL
vencida  = revoked_at IS NULL AND expires_at <= now()
```

- `vigente → cortada` (un Tutor la corta; `revoked_at`, `revoked_by`).
- `vigente → vencida` (pasa el tiempo; nada se escribe).
- `cortada` y `vencida` son finales: no hay transición de regreso (FR-009).

**Abre** solo si es vigente **y** el hijo no está oculto **y** la cuenta dueña no está en eliminación **y** el plan de la
familia es de pago (research R5). Lo último no se guarda en la liga: por eso al volver a pago abre otra vez (FR-025).

## Reglas de creación

- Plan completo (`consultation.RequirePaid(…, "doctor_link")`), en la misma transacción con `FOR UPDATE` sobre el hijo.
- Como máximo 5 ligas **vigentes** por hijo → 409 `doctor_link_limit`.
- Vigencia de la lista cerrada `24h | 7d | 30d`; secciones de la lista cerrada, al menos una.

## Lista de la familia

- **Vigentes**: todas las vigentes del hijo, la más nueva primero.
- **Anteriores**: cortadas o vencidas con `coalesce(revoked_at, expires_at) > now() - interval '90 days'`, la más
  reciente primero. Las más viejas no se muestran (no hay purga en esta entrega).

## Relación con otras tablas

- `children` (spec 001): dueño de la liga; borrar el hijo (unión de la spec 074, purga de la 070) borra sus ligas.
- `consultations`, `child_records`, `vaccinations`, medidas de crecimiento (specs 004, 073, 046, 063): solo lectura.
- `accounts` / familia (specs 032, 045): plan y estado de eliminación al abrir.
