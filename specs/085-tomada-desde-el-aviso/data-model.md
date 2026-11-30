# Modelo de datos: «Tomada» al tocar el aviso

**Sin migración.** No se agrega ninguna tabla ni columna: se leen y marcan las tomas que ya existen (`doses`, `supplement_doses`) con
el permiso del aviso (`reminder_devices` + token HMAC, spec 011).

## Estado de la toma del aviso (respuesta, no se guarda)

| Campo | Tipo | Notas |
|---|---|---|
| `status` | `pending` \| `due` \| `taken` \| `unregistered` \| `canceled` | Derivado por el servidor con su reloj (specs 013, 016), igual que en el detalle. |
| `kind` | `medication` \| `supplement` \| `activity` | Decide «Tomada» o «Realizado». |
| `scheduledAt` | fecha y hora (UTC) | La hora de la toma. |
| `takenBy` | `{ name, at }` o `null` | Solo si `status = taken`: nombre de pila de la cuenta o del teléfono del hijo y la hora de la marca. |
| `mine` | booleano | `true` si la marca la hizo el mismo dispositivo/persona del aviso («Marcada a las 08:02» frente a «Ya está marcada · por Luis»). |

Nunca trae el medicamento, el hijo, la consulta ni la rutina.

## Aviso guardado para la pantalla (solo en el teléfono)

Entrada de `Cache Storage` `peditrack-notice`, llave `/__aviso/<id>` (id aleatorio de 16 bytes en base64url), cuerpo = el
`ReminderPayload` del aviso más `savedAt`. Vive hasta que la pantalla la lee (y la borra) o 24 h; nunca sale del teléfono.
