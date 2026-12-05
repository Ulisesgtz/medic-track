# Modelo de datos: Directorio de doctores de la familia

Migración `backend/migrations/0045_family_doctors.sql` (sin `BEGIN;`/`COMMIT;`, solo agrega; la aplica el API al arrancar, spec 091).

## Tabla `family_doctors`

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `account_id` | `UUID NOT NULL REFERENCES accounts(id)` | la cuenta **dueña de la familia** (R1) |
| `name` | `TEXT NOT NULL` | `CHECK (char_length(btrim(name)) BETWEEN 1 AND 200)` |
| `specialty` | `TEXT NULL` | `CHECK (char_length(specialty) <= 80)` |
| `phone1` | `TEXT NULL` | `CHECK (char_length(phone1) <= 30)` |
| `phone1_label` | `TEXT NULL` | `CHECK (char_length(phone1_label) <= 30)`; solo con `phone1` |
| `phone2` | `TEXT NULL` | `CHECK (char_length(phone2) <= 30)`; solo con `phone1` |
| `phone2_label` | `TEXT NULL` | `CHECK (char_length(phone2_label) <= 30)`; solo con `phone2` |
| `place` | `TEXT NULL` | consultorio u hospital, `<= 200` |
| `address` | `TEXT NULL` | `<= 300` |
| `maps_url` | `TEXT NULL` | `<= 500`; https validado en la aplicación (`validateLocationURL`) |
| `note` | `TEXT NULL` | `<= 500` |
| `created_by_account_id` | `UUID NULL REFERENCES accounts(id)` | nulable: queda sin autor si se purga la cuenta (spec 070) |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |
| `updated_by_account_id` | `UUID NULL REFERENCES accounts(id)` | CHECK: si hay `updated_by_account_id` hay `updated_at` (al purgar la cuenta de quien editó queda la fecha sin nombre, como el botiquín) |
| `updated_at` | `TIMESTAMPTZ NULL` | |

- Índice `idx_family_doctors_account (account_id)`.
- Los textos vacíos se guardan como `NULL` (la aplicación los normaliza).
- **Tope**: 200 por `account_id`, revisado en `Create` con `SELECT … FROM accounts WHERE id = $1 FOR UPDATE`.

## Columnas nuevas

| Tabla | Columna | Regla |
|---|---|---|
| `consultations` | `doctor_id UUID NULL REFERENCES family_doctors(id) ON DELETE SET NULL` | índice parcial `WHERE doctor_id IS NOT NULL` |
| `consultation_appointments` | `doctor_id UUID NULL REFERENCES family_doctors(id) ON DELETE SET NULL` | índice parcial igual |

`doctor_name` de las dos tablas **no cambia** ni se reescribe: es lo que se escribió.

## Reglas derivadas (no se guardan)

- **Cuenta del directorio** de una cuenta `x`: `coalesce((SELECT family_account_id FROM family_members WHERE account_id = x AND
  status = 'active'), x)`.
- **Enlace válido** de una consulta `k`: `k.doctor_id IS NOT NULL AND d.account_id = directoryAccount(k.account_id)`; igual para una
  cita con su `account_id` (el del hijo o de la persona). Un enlace no válido se lee como «sin doctor del directorio».
- **Nombre para mostrar**: siempre `doctor_name` de la consulta o la cita; del doctor solo salen `id`, `specialty` y el primer
  teléfono (para «Llamar»).
- **Clave de orden**: quitar `^(dra?\.?)\s+` sin distinguir mayúsculas, `fold` (minúsculas y sin acentos), desempate por nombre e id.

## Estados

Un doctor no tiene estados: existe o se quitó (borrado real; los enlaces pasan a `NULL` por la llave).

## Fuera de la tabla

- El directorio sin conexión vive en IndexedDB (`peditrack-offline`, raíces `doctors` y `doctor`, 7 días; spec 067).
- `unlinked-names` no se guarda: se calcula al pedirlo.
