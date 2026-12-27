# Contrato: revelado en orden

Piezas internas del frontend. No hay cambios en la API.

## `RevealRegion`

| Propiedad | Qué es |
|---|---|
| `label` | lo que se anuncia: «Cargando la ficha» |
| `slots` | secciones en orden: `id`, `track`, `optional`, `skeleton`, `content` y `settled` (solo si la página ya sabe que respondió) |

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
- El reloj (`STALL_MS = 3000`) se reinicia con cada sección que responde y se detiene cuando todas respondieron.
- Una sección que responde sin nada que dibujar no deja hueco ni separación.

## `useReportSettled(settled: boolean)`

Lo llama cada sección con su propia consulta. Fuera de una región no hace nada.

## Marcas para las pruebas

`data-reveal="content"` o `data-reveal="skeleton"`, y `data-slot="<id>"`.
