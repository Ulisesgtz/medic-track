# Contrato: revisión «Migraciones» del CI

Es un job nuevo en `.github/workflows/ci.yml`:

```yaml
migrations-check:
  name: Migraciones
  if: github.event_name == 'pull_request'
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
      with: { fetch-depth: 0 }
    - run: scripts/check-migrations.sh "origin/${{ github.base_ref }}"
```

## `scripts/check-migrations.sh <base>`

Revisa `git diff --name-status <base>...HEAD -- backend/migrations/`. Ignora lo que no es `*.sql`, como `migrations.go`.

| Caso | Salida | Código |
|---|---|---|
| Ningún cambio en migraciones | (nada) | 0 |
| Agrega `0044_x.sql`, siguiente al último de la base, sin control de transacción | `::notice file=backend/migrations/0044_x.sql::Este PR trae la migración 0044_x; se aplica sola al desplegarse.` y la misma línea en `$GITHUB_STEP_SUMMARY` | 0 |
| Agrega una con `-- peditrack:manual` en la primera línea | El aviso anterior más ` Es MANUAL: el dueño la aplica con go run ./cmd/migrate apply --include-manual.` | 0 |
| Modifica, renombra o borra un `.sql` que existe en la base | `::error file=…::La migración 0031_… ya está publicada: no se edita ni se borra; agrega una nueva.` | 1 |
| Nombre fuera de `NNNN_nombre.sql` (`nombre` en minúsculas, dígitos y `_`) | `::error …::Nombre inválido: …` | 1 |
| Número repetido, que no sigue al último de la base o que deja un hueco | `::error …::La siguiente migración debe ser la 0044 (llegó la 0046).` | 1 |
| Una línea nueva `BEGIN;`, `COMMIT;` o `ROLLBACK;` (sin importar mayúsculas ni espacios) | `::error …::Las migraciones no llevan BEGIN/COMMIT: el aplicador ya usa una transacción.` | 1 |

Fuera de GitHub (sin `GITHUB_STEP_SUMMARY`), escribe los mismos mensajes en texto plano, así que también se puede correr en local.
