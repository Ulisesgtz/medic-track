# Modelo de datos: Aceptar los Términos y el Aviso de privacidad

## Versiones (en el código, no en la base)

`backend/internal/legal/texts/versions.json`: tres listas en orden de publicación, `terms`, `privacy` y `consent`.

| Campo | Significado | Regla |
|---|---|---|
| `version` | Identificador: `AAAA-MM-DD`, con `-2`, `-3`… si se repite el día | Único en su lista, orden creciente |
| `draft` | Aún no lo revisa el abogado | Solo la última puede ser borrador |
| `material` | Cambio importante: obliga a aceptar de nuevo | La primera siempre lo es |
| `summary` | Qué cambió, en lenguaje sencillo | Obligatorio desde la segunda; hasta 300 caracteres |
| `sha256` | Huella del archivo | Obligatoria si no es borrador |

Archivos: `terms/<version>.md`, `privacy/<version>.md` y `consent/<version>.json` (los textos de las tres casillas:
`documents`, `healthData`, `declaration`).

**Vigente**: la última de cada lista. **Bastan**: desde la última importante hasta la vigente.

## Tabla `legal_acceptances` (migración `0048`)

| Columna | Tipo | Regla |
|---|---|---|
| `id` | `uuid` | Llave primaria |
| `account_id` | `uuid` | No nulo, → `accounts` |
| `terms_version` | `text` | No nulo |
| `privacy_version` | `text` | No nulo |
| `consent_version` | `text` | No nulo |
| `accepted_at` | `timestamptz` | No nulo, `now()` del servidor |

- Única por (`account_id`, `terms_version`, `privacy_version`, `consent_version`): repetir conserva la primera fecha. Ese
  índice empieza por la cuenta y sirve también para la guarda.
- **Una fila significa las tres cosas**: documentos aceptados, consentimiento de salud y declaraciones. El servidor no la crea
  si falta una; no hay aceptaciones parciales.
- **Solo se agregan filas.** Ningún código las modifica; la única salida es el borrado de la cuenta.
- No guarda IP, navegador ni camino de registro (FR-017).

## Columna `accounts.legal_notice_seen` (misma migración)

`text`, nula. El juego de versiones cuyo aviso de cambio menor ya cerró la persona. No es evidencia.

## Estado de una cuenta (derivado, no se guarda)

| Estado | Cuándo | Qué ve |
|---|---|---|
| `never` | No tiene ninguna aceptación | La solicitud completa |
| `outdated` | Ninguna de sus aceptaciones basta | La solicitud con el resumen de los cambios |
| `accepted` | Alguna basta | Nada |

Con `accepted` y versiones posteriores sin importancia que no ha cerrado, además ve el aviso. `never` y `outdated` son
«pendiente» para la guarda.

```text
cuenta nueva ──crear con aceptación──▶ accepted ──versión importante──▶ outdated ──aceptar──▶ accepted
cuenta anterior a esta función ──────▶ never ───────────────aceptar──────────────────────────▶ accepted
```

## Borrado y descarga

- **Borrado** (`purge.go`): un paso `DELETE` antes de borrar la cuenta. **Provisional**, pendiente del abogado (FR-020;
  opciones en [research.md](research.md), R9).
- **Descarga** (`dataexport`): tabla `aceptaciones` con `terminos_version`, `aviso_version`, `casillas_version` y
  `aceptado_el`. Solo en la descarga propia, no en la de los hijos de una familia.
- «Antes de empezar» y su tabla `disclaimer_acceptances` no cambian y nunca cuentan como aceptación (FR-026).
