# Especificación: avisos e índices para crecer

**Rama**: `feature/115-avisos-e-indices` · **Creado**: 2027-01-01 · **Estado**: Aprobada por el dueño el 2027-01-01, recortada

**Nivel de riesgo: alto**, porque lleva una migración y toca a quién le llega un aviso. No cambia ninguna regla: cambia cuánto tarda.

**Meta (dueño, 2027-01-01)**: unos **5 000 usuarios**, no 500 mil, y conservar la mejora de rendimiento que ya se midió. Lo que
solo hace falta a gran escala (repartir el envío, conexiones, cola) queda en `BACKLOG.md`.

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

Con 5 000 familias los avisos ya se atrasarían: el trabajo de una vuelta pasaría de los 30 s. El envío (unos 1 000 avisos por
minuto) sí alcanza para esa meta: unos 500 a la misma hora salen en el primer minuto.

## Qué se quiere

- **RF-001**: el aviso de medicamentos, suplementos y citas llega **exactamente a las mismas personas** que hoy, una sola vez
  por toma y persona.
- **RF-002**: reclamar 500 avisos tarda menos de 1 s con 200 mil cuentas, en las tres consultas.
- **RF-003**: una migración que solo agrega dos índices a `supplement_routines`: por hijo y tipo, y por cuenta y tipo.

## Fuera de alcance

Cambiar cuántos avisos se reclaman o se envían a la vez, conexiones y `statement_timeout`, cola externa, límites compartidos
entre réplicas y los textos de los avisos.

## Amenazas

| Qué se protege | Quién abusaría y cómo | Control que lo impide | Prueba que lo comprueba |
|---|---|---|---|
| Que nadie reciba avisos del hijo de otra familia | Un familiar que ya salió, o un error al reescribir la consulta | Las mismas condiciones de acceso, ahora por identificador | Comparar consulta vieja y nueva sobre los mismos datos: dueña, tutor, cuidador, hijo, persona que salió, cuenta en borrado, hijo oculto, consulta propia con y sin permiso |
| Un solo aviso por toma y persona | Dos réplicas a la vez | La llave única de `dose_reminders` | Dos reclamos al mismo tiempo no repiten ninguno |
| Que el API siga respondiendo a la hora pico | Muchas tomas a las 8:00 | La consulta ya no recorre todas las cuentas; sigue el tope de 500 por vuelta | `EXPLAIN` en una prueba, y la medición repetida |

**Riesgo que se acepta**: crear los índices bloquea las escrituras de `supplement_routines` unos segundos en el despliegue; con
los datos de hoy es imperceptible.

## Criterios de éxito

- **CE-001**: las pruebas de quién recibe un aviso pasan sin cambiarlas.
- **CE-002**: con `EXPLAIN`, una prueba revisa que las tres consultas no recorren `accounts` entera y otra, que las listas de
  rutinas (por hijo y por cuenta) no recorren `supplement_routines` entera.
- **CE-003**: se repite la medición de los avisos con 5 000 y con 200 mil cuentas y se anotan aquí los números.

  Medido el 2027-01-02 en la computadora del dueño, con el código real y 500 avisos a la misma hora (una vuelta cada 30 s):

  | Cuentas | Avisos | Antes | Ahora |
  |---|---|---|---|
  | 5 000 | Tomas | 19.8 s | 0.17 s |
  | 5 000 | Suplementos | 22.7 s | 0.08 s |
  | 5 000 | Citas | 18.5 s | 0.23 s |
  | 200 mil | Tomas | no terminó en 45 s (cortada) | 0.51 s |
  | 200 mil | Suplementos | no terminó en 45 s (cortada) | 0.26 s |
  | 200 mil | Citas | no terminó en 45 s (cortada) | 0.49 s |

  Las dos versiones se midieron con los índices de la `0051` ya creados, una sola corrida cada una.

## Qué se sabe y qué no

La medición cubre las seis lecturas del inicio. No cubre la red, los teléfonos, Clerk, la subida de fotos ni Railway: eso queda
para la prueba de carga con k6 (`BACKLOG.md`, «Escalar a muchos usuarios»).
