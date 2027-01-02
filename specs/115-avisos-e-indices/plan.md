# Plan: avisos e índices

**Spec**: [spec.md](spec.md) · Solo backend. Sin cambios en el API, la app ni los textos.

## Decisiones

- **Destinatarios por identificador.** En las tres consultas, `JOIN accounts a ON dueña OR familiar OR permiso propio` se cambia por
  `CROSS JOIN LATERAL (dueña UNION familiares activos UNION quien pidió avisos de una consulta propia) rec JOIN accounts a ON a.id = rec.id`.
  `UNION` (no `UNION ALL`) quita a quien entra por dos caminos. Las condiciones de cada rama se copian sin cambiarlas, y las de
  después (`WHERE`: aparato activo, cuenta en borrado, hijo oculto, silenciado, ya avisado) quedan igual.
- **Una sola definición.** El fragmento de destinatarios se comparte entre medicamentos y citas; suplementos usa el mismo sin la
  rama de consulta propia, que hoy no tiene.
- **Índices** en `0051_supplement_routines_indexes.sql`: `(child_id, kind) WHERE child_id IS NOT NULL` y `(account_id, kind)`.
  Sin `CONCURRENTLY`: el migrador corre cada archivo en una transacción y la tabla es chica. Los parciales que ya existen se
  quedan; quitarlos sería otra migración.
- **No se toca** el tope de 500, los 30 s, los 8 envíos a la vez ni `dose_reminders`.

## Archivos

`backend/internal/reminder/{repository,supplement,appointment,candidates}.go`, `backend/migrations/0051_*.sql`, sus pruebas,
`backend/MAP.md`, `FEATURES.md`.

## Riesgos

| Riesgo | Cómo se cubre |
|---|---|
| Que alguien reciba de más o de menos | Prueba que corre la consulta anterior (copiada en la prueba) y la nueva sobre los mismos datos y compara los pares |
| Que Postgres elija otra vez recorrer la tabla | Prueba con `EXPLAIN` sobre una base con miles de cuentas |
| Volver atrás | El código anterior funciona con los índices nuevos |

**Constitución**: no interpreta datos médicos (I); no cambia qué se guarda ni quién lo ve (II); cobertura mayor a 90 % (VI).
