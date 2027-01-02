# 114 · Límites contra abuso y costos

**Nivel de riesgo: medio** (constitución 1.8.0). Agrega topes en la entrada del API. No cambia qué datos se guardan ni dónde, ni quién
entra, ni el plan, ni hay migración ni borrado nuevo.

## Qué se quiere

Hoy el único freno es de 240 peticiones por minuto por dirección IP. Con una sola cuenta se puede:

- **Agotar la memoria**: cada subida lee hasta 14 MB antes de revisar el plan, y no hay tope de subidas a la vez.
- **Generar tráfico cobrado**: bajar un archivo de 10 MB 240 veces por minuto son ~2.4 GB por minuto de salida de Railway; pedir
  20 exportaciones completas por minuto es peor.
- **Esquivar el límite por IP** con IPv6: cada casa recibe 2^64 direcciones y cada una cuenta aparte. Además, pasadas 100 000
  direcciones, la tabla en memoria sigue creciendo y se recorre entera, con el candado puesto, en cada dirección nueva.

## Reglas

1. **IP**: una dirección IPv6 cuenta por su red /64; una IPv4 (también la escrita como `::ffff:a.b.c.d`), entera.
2. **Memoria del límite**: la tabla nunca pasa de 100 000 entradas y se limpia como mucho una vez por segundo. Si está llena de
   ventanas vigentes, una dirección nueva pasa sin contarse (un ataque de ese tamaño se frena en Cloudflare, no aquí).
3. **Por persona** (el usuario de la sesión, no la cuenta de la ruta ni la IP), con 429 `too_many_requests` y `Retry-After`:

   | Qué | Por hora | Por día |
   |---|---|---|
   | Rutas que reciben una foto o un archivo | 120 | 400 |
   | Rutas que entregan una foto o un archivo | 600 | 4 000 |
   | Exportar todos los datos (las dos rutas) | 3 | 6 |

4. **A la vez**: máximo 3 subidas simultáneas por persona (429) y 40 en todo el proceso (503 `server_busy`, con `Retry-After`); en
   descargas, 12 por persona (la cartilla pide hasta 10 fotos) y 60 en el proceso. El lugar se aparta antes de leer el cuerpo y se libera
   siempre, también si el handler entra en pánico.
   **Además, 1 GiB por persona y día** en los cuerpos de las rutas de subida (429), para que una cuenta no gaste el tope de todos: se
   suma el `Content-Length` declarado; sin él, cuenta como 14 MiB.
5. **Tope diario de toda la app** para lo que entra al bucket: 50 GB por día. Al llegar, la foto no se guarda y responde el 503
   `photo_storage_unavailable` que ya existe; `error_logs` recibe un aviso (`job:photos`) sin nombres de objetos ni de personas.
   Una subida cortada por plazo o por cancelación puede haber llegado: sus bytes no se devuelven y el objeto se encola para borrarse.
6. **No subir lo que se va a rechazar**: antes de mandar nada al bucket se revisan el tope de la cartilla (10 por hijo), el plan y
   después el tope de la consulta (100 por cuenta), la versión de una edición (409), y en el botiquín el plan, el tope de 200 y que el
   medicamento que se edita exista. La transacción lo vuelve a revisar con su candado, como hoy.
7. Todo tope se cambia con una variable de entorno y `0` lo apaga. Una conexión local (loopback) **directa, sin `X-Forwarded-For`**,
   no se limita. Ningún 429 ni 503 de estos se escribe en `error_logs` (cualquiera podría llenar la tabla).
8. **Cuerpos chicos**: marcar una toma admite 4 KiB y las dos búsquedas del historial 64 KiB (antes 11 MiB).
9. Terminar o extender un tratamiento no lee la foto de la receta del bucket.

Variables: `UPLOADS_PER_HOUR`, `UPLOADS_PER_DAY`, `UPLOAD_MB_PER_DAY_PER_PERSON`, `UPLOADS_AT_ONCE_PER_PERSON`, `UPLOADS_AT_ONCE`,
`FILE_DOWNLOADS_PER_HOUR`, `FILE_DOWNLOADS_PER_DAY`, `DOWNLOADS_AT_ONCE_PER_PERSON`, `DOWNLOADS_AT_ONCE`, `DATA_EXPORTS_PER_HOUR`,
`DATA_EXPORTS_PER_DAY`, `PHOTO_UPLOAD_GB_PER_DAY`.

## Fuera de alcance

- **Tope de espacio total por cuenta**: cambia lo que el producto ofrece; lo decide el dueño.
- **Tokens con una llave inventada** que obligan a consultar a Clerk: toca el inicio de sesión, es riesgo alto y lleva su propia spec.
- Límites compartidos entre réplicas: con N copias del API cada tope vale N veces (`BACKLOG.md`, «Escalar a muchos usuarios»).

## Criterios de aceptación

- Dos direcciones de la misma /64 comparten el límite; dos de /64 distintas, no.
- Con la tabla llena de ventanas vigentes, una dirección nueva pasa y la tabla no crece; 1 000 direcciones nuevas en el mismo segundo la
  recorren una sola vez.
- La subida 121 de una hora responde 429 y la de otra persona en la misma IP pasa; lo mismo con descargas y exportaciones.
- Cada ruta que recibe o entrega archivos tiene su tope: una prueba recorre la lista del router, para que una ruta nueva sin tope falle.
- La cuarta subida simultánea de una persona responde 429; al terminar una, la siguiente entra.
- Con el tope diario alcanzado, guardar una foto responde 503, no se escribe nada en el bucket ni en la base, y al día siguiente funciona.
- Con 10 fotos en la cartilla o 100 en la cuenta, otra foto se rechaza sin ninguna llamada al bucket.
- Cobertura mayor a 90 % en los paquetes tocados.
