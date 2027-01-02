# Especificación: avisos e índices para crecer

**Rama**: `feature/115-avisos-e-indices` · **Creado**: 2027-01-01 · **Estado**: Propuesta, espera el visto bueno del dueño

**Nivel de riesgo: alto**, porque lleva una migración y toca a quién le llega un aviso. No cambia ninguna regla: cambia cuánto tarda.

## Problema (medido el 2027-01-01)

Base desechable con 200 mil familias, 220 mil hijos y 3 M de tomas; API limitado a 4 núcleos; Postgres en el mismo equipo.

1. **Los avisos de tomas no crecen.** `ClaimDueDoses` (`backend/internal/reminder/repository.go`) une las tomas por avisar con
   **todas** las cuentas, mediante un `OR`. El trabajo es tomas × cuentas:

   | Cuentas | Tomas por avisar | Hoy | Consulta reescrita |
   |---|---|---|---|
   | 3 000 | 300 | 17 s | — |
   | 200 000 | 2 | 14 s | — |
   | 200 000 | 100 | más de 80 s (cortada) | — |
   | 200 000 | 300 | — | 0.3 s |

   La vuelta corre cada 30 s. Con unas 3 000 familias activas, los avisos empiezan a atrasarse y Postgres se queda sin CPU
   para lo demás. `supplement.go` y `appointment.go` tienen la misma forma (no se midieron).
2. **La lista de rutinas recorre la tabla entera.** `supplement_routines` solo tiene índices parciales de las rutinas
   activas, y el inicio pide también las pausadas y terminadas: 120–140 ms por petición, contra 1–5 ms con índice. El inicio
   completo pasó de 200–300 a 4 400–4 500 peticiones por segundo al agregar dos índices.
3. **El envío tiene un tope fijo**: 500 avisos por vuelta y 8 a la vez, unos 1 000 por minuto. Lo que no sale en 60 minutos
   ya no se manda, y agregar réplicas no suma.

## Qué se quiere

- **RF-001**: el aviso de medicamentos, suplementos y citas llega **exactamente a las mismas personas** que hoy, una sola vez
  por toma y persona.
- **RF-002**: reclamar 500 avisos tarda menos de 1 s con 200 mil cuentas, en las tres consultas.
- **RF-003**: una vuelta reclama lotes hasta vaciar lo que toca, sin esperar 30 s entre lotes. El número de envíos a la vez se
  fija por variable de entorno y el servicio de avisos del navegador lento de una persona no detiene a los demás.
- **RF-004**: con 50 mil avisos a la misma hora, el 95 % sale en los primeros 5 minutos.
- **RF-005**: una migración que solo agrega dos índices a `supplement_routines`: por hijo y por cuenta, con su tipo.
- **RF-006**: el número de conexiones y el tiempo máximo de una consulta (`statement_timeout`) se fijan por variable de
  entorno, con valores por omisión seguros. Las migraciones y los respaldos no llevan ese tiempo máximo.

## Fuera de alcance

Cola externa de mensajes, proceso aparte para los avisos, límites compartidos entre réplicas y cambiar los textos de los avisos.

## Amenazas

| Qué se protege | Quién abusaría y cómo | Control que lo impide | Prueba que lo comprueba |
|---|---|---|---|
| Que nadie reciba avisos del hijo de otra familia | Un familiar que ya salió, o un error al reescribir la consulta | Las mismas condiciones de acceso, ahora por identificador | Comparar consulta vieja y nueva sobre los mismos datos: dueña, tutor, cuidador, hijo, persona que salió, cuenta en borrado, hijo oculto, consulta propia con y sin permiso |
| Un solo aviso por toma y persona | Dos réplicas a la vez | La llave única de `dose_reminders` | Dos reclamos al mismo tiempo no repiten ninguno |
| Que el API siga respondiendo a la hora pico | Muchas tomas a las 8:00 | Lotes con tope y envíos a la vez limitados | Prueba con 50 mil avisos y un servicio de envío simulado |

**Riesgo que se acepta**: crear los índices bloquea las escrituras de `supplement_routines` unos segundos en el despliegue; con
los datos de hoy es imperceptible.

## Criterios de éxito

- **CE-001**: las pruebas de quién recibe un aviso pasan sin cambiarlas.
- **CE-002**: una prueba revisa con `EXPLAIN` que las tres consultas y la lista de rutinas no recorren `accounts` ni
  `supplement_routines` enteras.
- **CE-003**: se repite la medición con 200 mil familias y se anotan aquí los números.

## Qué se sabe y qué no

La medición cubre las seis lecturas del inicio. No cubre la red, los teléfonos, Clerk, la subida de fotos ni Railway: eso queda
para la prueba de carga con k6 (`BACKLOG.md`, «Escalar a muchos usuarios»).
