# Contrato: revelado en orden

Piezas internas del frontend. No hay cambios en la API.

## `RevealRegion`

| Propiedad | Qué es |
|---|---|
| `label` | lo que se anuncia: «Cargando la ficha» |
| `slots` | secciones en orden: `id`, `track`, `optional`, `holdsBelow`, `skeleton`, `holdingSkeleton`, `content` y `settled` (solo si la página ya sabe que respondió) |

`track` es la columna: `top`, `main`, `side` o `bottom`. En teléfono todo va en `main`. `main` y `side` esperan a `top`; `bottom`
espera a las dos.

## Regla (función pura `revealState`)

Entrada: secciones en orden, cuáles respondieron, si venció el reloj. Salida, por sección:

| Respondió | Las anteriores respondieron | Reloj vencido | Resultado |
|---|---|---|---|
| sí | sí | – | contenido |
| sí | no | no | forma (nada, si es opcional) |
| no | – | no | forma (nada, si es opcional) |
| sí | no | sí | contenido |
| no | – | sí | forma |

- Lo mostrado no se vuelve a ocultar.
- Una sección con `holdsBelow` retiene lo de abajo: mientras no se muestra, nada de lo que sigue en la lista se dibuja (ni
  forma ni contenido), y ella dibuja `holdingSkeleton`. Al vencer el reloj deja de retener: vuelve a `skeleton` y lo demás
  sigue la tabla. En la ficha es «Hoy» en teléfono (decisión del dueño, 2026-12-27).
- El reloj (`STALL_MS = 3000`) se reinicia con cada sección que responde y se detiene cuando todas respondieron.
- Una sección que responde sin nada que dibujar no deja hueco ni separación.

## Las secciones de la ficha

- La lista es **fija**: tratamiento, «Se unió…» y los demás van siempre como sección, con contenido `null` si no hay nada.
- La primera es `cuenta`: opcional, sin forma ni contenido, respondida cuando respondió la cuenta. Así nada se muestra antes de
  saber quién es el niño y qué puede hacer la sesión, sin que cada sección tenga que preguntarlo.
- Columna derecha (web): `cita` **no** es opcional y su forma es la tarjeta de 100 px; `tratamiento` y `resumen` sí son
  opcionales. En teléfono `cita` es opcional.
- Los `id` de las secciones del índice son los de sus anclas (`consultas`, `suplementos`, …).
- «Ya respondió» se decide en un solo lugar: `hasAnswered(consulta)` (`shared/offline/queryView.ts`) = hay datos, o falló, o no
  puede pedirse por falta de conexión. Ninguna consulta de la ficha queda deshabilitada para siempre; la que solo espera a la
  sesión no cuenta como respondida.

## `useReportSettled(settled: boolean)`

Lo llama cada sección con su propia consulta. Fuera de una región no hace nada.

## Marcas para las pruebas

`data-reveal="content"` o `data-reveal="skeleton"`, y `data-slot="<id>"`.
