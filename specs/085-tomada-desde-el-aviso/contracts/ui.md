# Contrato de la interfaz: pantalla de la toma (`/toma#<id>`)

Ruta **pública** (fuera de `RequireSession`, como `/hijo/hoy`): sirve al teléfono de los padres, al teléfono del hijo y a la
computadora. Dos diseños con `useIsDesktop` (sistema visual, `design-tokens.md`; sin mock): en el teléfono, una pantalla completa
con la tarjeta centrada y el botón abajo, fijo (`StickyActionBar`); en la web, una tarjeta de 480 px centrada.

## Contenido

- Encabezado (`PageHeader` sin «←»): «Toma programada» o «Actividad programada».
- Línea principal: la hora («08:00»). Con aviso detallado, además el nombre y el hijo («Amoxicilina · Mateo»); genérico: «Hay una
  toma programada».
- Según el estado (`POST /reminders/actions/status`):

| Estado | Texto | Acción principal | Secundaria |
|---|---|---|---|
| cargando | «Revisando la toma…» | — | — |
| `pending`, `due`, `unregistered` | (nada más) | **«Tomada»** / **«Realizado»** (sólido, `min-h-12`) | «Ver detalle» |
| `taken` y `mine` | «Marcada a las 08:02» | — | «Ver detalle» · «Ir al inicio» |
| `taken` de otra persona | «Ya está marcada · por Luis, 08:01» | — | «Ver detalle» |
| `canceled` o 409 | «Esta toma ya no está disponible.» | — | «Ir al inicio» |
| 403 | «Este aviso ya venció.» | — | «Abrir PediTrack» |
| sin la entrada del aviso | «No encontramos este aviso.» | — | «Abrir PediTrack» |
| sin conexión al marcar | «Marcar necesita conexión. Tu marca no se guardó.» (`MARK_NEEDS_CONNECTION`) | «Tomada» sigue | «Ver detalle» |

- Nunca rojo, ámbar ni «olvidaste» (Principio I). «Sin registrar» no se dice como reproche: se ofrece «Tomada» igual.
- «Ver detalle» = `targetUrl(payload)` (consulta, suplemento, actividad o `/hijo/hoy`). «Ir al inicio»/«Abrir PediTrack» = `/`
  (que manda al inicio o a `/hijo/hoy` según la credencial).

## Accesibilidad

- El foco empieza en el título; el botón se llama igual que lo que dice («Tomada»).
- El resultado se anuncia con `role="status"`.
- Pasa `expectNoA11yViolations` a 390 y 1280 px.

## Service worker

- Toque al **cuerpo** de un aviso con `doseId` y `actionToken` → `openNotice`: guarda el payload en `peditrack-notice` con un id
  aleatorio, borra las entradas de más de 24 h y abre o enfoca `/toma#<id>`.
- Toque al cuerpo de un aviso de **cita** o sin token → igual que hoy (`targetUrl`).
- Botón «Tomada»/«Realizado» del aviso → igual que hoy.
