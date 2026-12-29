# Modelo de datos: Tocar en la foto el dato que se quiere leer (spec 113)

Sin cambios en la base de datos, la API ni el almacenamiento del aparato. Todo vive en memoria mientras el formulario está
abierto. Los nombres son los del código.

## Tipos

| Tipo | Campos | Reglas |
|---|---|---|
| `Box` | `left`, `top`, `width`, `height` | Píxeles de la foto derecha (`BoxPhoto`), nunca de la pantalla; siempre dentro de la foto |
| `BoxPhoto` | `image`, `url`, `width`, `height` | La foto derecha, lado largo ≤ 3000 px; `url` se libera al cambiar o cerrar |
| `DetectedWord` | `id`, `text`, `confidence`, `line`, `box` | Un número o al menos 2 letras, y confianza ≥ 40 |
| `Target` | `'name' \| 'strength' \| 'expires'` | En ese orden (FR-007) |
| `Selection` | `{ kind: 'words', ids }` o `{ kind: 'region', box }` | Una u otra, nunca ambas; lo último señalado reemplaza a lo anterior |
| `Reading` | `target`, `text`, `expires?` | `text` se puede corregir; `expires` solo si hay una fecha posible |

Una zona de menos de 10 px de pantalla por lado se trata como un toque.

## Estados de la pantalla de la foto

```text
detecting ──► choosing ──► reading ──► reviewing ──► (acepta) siguiente dato, o cierra
    │            ▲            │            │
    └─ zona ─────┼────────────┤            └─ señala otra cosa ──► reading
                 └─ unreadable ◄┘
```

- **detecting**: ya se ve la foto y ya se puede marcar una zona; la lectura espera su turno.
- **choosing**: hay palabras marcadas, o ninguna y se pide marcar la zona.
- **reading**: lee lo señalado. Señalar otra cosa invalida la lectura en curso.
- **unreadable**: no se leyó nada útil para ese dato. No propone nada.
- **reviewing**: la lectura se puede corregir, aceptar o cambiar.
- **Saltar** y **cerrar** están disponibles en todos los estados.

Girar la foto o cambiarla descarta palabras, selección y lectura, y vuelve a `detecting`; lo aceptado queda en el formulario.

## Efecto en el formulario

| Acción | `CabinetValues` | `proposed` |
|---|---|---|
| Elegir la foto | sin cambios | sin cambios |
| Aceptar nombre o concentración | reemplaza el campo, cortado a 120 o 60 caracteres | agrega el dato |
| Aceptar caducidad | reemplaza mes, año y día (vacío si no hay) | agrega `expires` |
| Saltar o cerrar | sin cambios | sin cambios |
| Editar el campo a mano | lo escrito | quita el dato |

El corte de longitud se aplica antes de mostrar la lectura. `quantity`, `unit` y `note` nunca cambian desde la foto.
