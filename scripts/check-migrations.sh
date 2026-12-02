#!/usr/bin/env bash
# Revisión «Migraciones» del CI (specs/091, contracts/ci-check.md): mira qué cambió en backend/migrations/ respecto de <base>
# y rechaza lo que el aplicador automático no soporta: editar o borrar una migración ya publicada, nombres fuera de formato,
# números repetidos o con hueco y BEGIN/COMMIT dentro del archivo (el aplicador ya usa una transacción por migración).
#
#   scripts/check-migrations.sh origin/develop
#
# En GitHub (hay GITHUB_STEP_SUMMARY) escribe anotaciones ::notice / ::error y el aviso en el resumen del job; fuera de GitHub,
# los mismos mensajes en texto plano. Código 0 si todo está bien, 1 si hay un problema, 2 si se usa mal.
set -euo pipefail

BASE="${1:-}"
[ -n "$BASE" ] || { echo "uso: scripts/check-migrations.sh <base>   (p. ej. origin/develop)" >&2; exit 2; }
DIR="backend/migrations"

FAILED=0

# say <notice|error> <archivo> <mensaje>
say() {
  local level="$1" file="$2" msg="$3"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    echo "::$level file=$file::$msg"
  elif [ "$level" = error ]; then
    echo "error: $file: $msg"
  else
    echo "$msg"
  fi
  if [ "$level" = error ]; then FAILED=1; fi
}

summary() { if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$1" >> "$GITHUB_STEP_SUMMARY"; fi; return 0; }

# El último número de la base (0 si no tiene migraciones).
LAST=0
while IFS= read -r path; do
  name="$(basename "$path")"
  if [[ "$name" =~ ^([0-9]{4})_.*\.sql$ ]]; then
    n=$((10#${BASH_REMATCH[1]}))
    if [ "$n" -gt "$LAST" ]; then LAST=$n; fi
  fi
done < <(git ls-tree --name-only "$BASE" -- "$DIR/")

NEW=()
while IFS=$'\t' read -r status p1 p2; do
  [ -n "$status" ] || continue
  case "${status:0:1}" in
    A) [[ "$p1" == *.sql ]] && NEW+=("$p1") ;;
    # Modificada, borrada o renombrada: la migración que existe en la base ya no se toca.
    M | D | R | T)
      if [[ "$p1" == *.sql ]]; then
        stem="$(basename "$p1" .sql)"
        say error "$p1" "La migración $stem ya está publicada: no se edita ni se borra; agrega una nueva."
      fi
      ;;
    # Copiada (C): el origen sigue igual; el destino es una migración nueva.
    C) [[ "$p2" == *.sql ]] && NEW+=("$p2") ;;
  esac
done < <(git diff --name-status -M "$BASE...HEAD" -- "$DIR/")

if [ "${#NEW[@]}" -gt 0 ]; then
  mapfile -t NEW < <(printf '%s\n' "${NEW[@]}" | LC_ALL=C sort)
fi

EXPECTED=$((LAST + 1))
for path in "${NEW[@]+"${NEW[@]}"}"; do
  name="$(basename "$path")"
  stem="${name%.sql}"
  if ! [[ "$name" =~ ^([0-9]{4})_[a-z0-9_]+\.sql$ ]]; then
    say error "$path" "Nombre inválido: $name (debe ser NNNN_nombre.sql, con el nombre en minúsculas, dígitos y _)."
    continue
  fi
  got=$((10#${BASH_REMATCH[1]}))
  if [ "$got" -ne "$EXPECTED" ]; then
    printf -v msg 'La siguiente migración debe ser la %04d (llegó la %04d).' "$EXPECTED" "$got"
    say error "$path" "$msg"
    continue
  fi
  EXPECTED=$((EXPECTED + 1))

  content="$(git show "HEAD:$path" | tr -d '\r')"
  if printf '%s\n' "$content" | grep -Eiq '^[[:space:]]*(begin|commit|rollback)[[:space:]]*;'; then
    say error "$path" "Las migraciones no llevan BEGIN/COMMIT: el aplicador ya usa una transacción."
    continue
  fi

  msg="Este PR trae la migración $stem; se aplica sola al desplegarse."
  if [ "$(printf '%s\n' "$content" | head -n 1)" = "-- peditrack:manual" ]; then
    msg="$msg Es MANUAL: el dueño la aplica con go run ./cmd/migrate apply --include-manual."
  fi
  say notice "$path" "$msg"
  summary "$msg"
done

exit "$FAILED"
