# Modelo de datos — Spec 104

No hay cambios en el servidor ni en la base. Todo se **deriva** en el frontend de lo que ya trae el detalle de la consulta
(`Medication.doses[].scheduledAt/status/taken`, `Medication.endedAt`, `Medication.kind`).

## Rango de un medicamento (cambia, R2)

| Campo | Regla |
|---|---|
| `start` | primer día con una toma no cancelada (sin cambio) |
| `end` | sin `endedAt`: último día con toma no cancelada (sin cambio). Con `endedAt`: el día local de `endedAt`, acotado a `[último día con toma no cancelada, último día con cualquier toma]` (ajuste de T002, ver R2: una toma marcada después del fin sigue dentro) |
| nulo | sin tomas no canceladas (finalizado antes de su primera toma) — sin cambio |

Los medicamentos «en caso de» (`kind = 'as_needed'`, spec 095) siguen fuera del calendario y de la numeración.

## Día dentro del tratamiento (cambia)

Un día lleva píldora si algún medicamento tiene tomas no canceladas ese día **o** si es el `end` de algún medicamento
(el día en que se finalizó puede no tener tomas: lleva píldora y etiqueta, sin punto de ese medicamento).

## Etiqueta del día (nueva, derivada)

```text
DayLabel {
  kind: 'start' | 'end' | 'one'     // Inicio, Fin, Un día
  numbers: number[]                 // medicamentos de ese tipo ese día, en orden 1..N (el de los puntos)
}
```

- `start`: `day == start && day != end`; `end`: `day == end && day != start`; `one`: `day == start == end`.
- Por día, en este orden: `start`, `end`, `one`; se omiten los tipos vacíos (0 a 3 etiquetas).
- Color: el de cada número (`--color-med-((n-1) % 6 + 1)`); con varios números, tiras iguales en ese orden.
- Texto: teléfono «Inicio» / «Fin» / «Un día»; web el mismo más `' ' + numbers.join('·')`.

## Alto de la fila (nuevo, derivado)

`k` = máximo de etiquetas de los 7 días de la fila (semana del teléfono o fila del mes).

| k | Teléfono | Web |
|---|---|---|
| 0 | 56 | 60 |
| 1 | 73 | 76 |
| 2 | 91 | 97 |
| 3 | 109 | 118 |

Fórmula del mock: `k = 0 → base`; `k ≥ 1 → 55 + 18·k` (teléfono) o `55 + 21·k` (web).

## Nombre accesible del día (cambia, R3)

`<fecha>[, hoy][, elegido][, inicio de A, B y C][, fin de D (finalizado)][, inicio y fin de E][ · 1 A (dada), 2 B (sin dar)…]`

- «hoy» solo si el día está dentro del tratamiento (como `ariaDia` del mock); «(finalizado)» si el medicamento tiene `endedAt`.
- La parte tras « · » es la de hoy sin prefijo de rol: un elemento por medicamento con tomas ese día.

## Día elegido (nuevo, derivado)

```text
SelectedDay {
  title: string            // «Lunes 19 oct»; si es hoy, «Hoy · lunes 19 oct»
  rows: { kind, text }[]   // kind en orden start, end, one; text «1 Amoxicilina, 2 Paracetamol y 3 Ambroxol»
}
```

## Leyenda del teléfono (nueva, derivada)

Por medicamento numerado: número, nombre y, si tiene `endedAt` y rango, «finalizado el <shortDay(end)>».
