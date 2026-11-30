# Especificación de Funcionalidad: «Tomada» al tocar el aviso

**Rama de la Funcionalidad**: `feature/085-tomada-desde-el-aviso`

**Creado**: 2026-11-30

**Estado**: Borrador

**Entrada**: Descripción del usuario: "Al lanzar la notificación del recordatorio, que también se pueda registrar la toma ahí, con un botón que diga «Tomada» o algo así."

## Contexto

Desde la spec 011 el aviso de una toma trae el botón **«Tomada»** (y el de una actividad, **«Realizado»**, spec 035), que marca
la toma sin abrir la app. Funciona en Android y en la computadora, pero **el iPhone no muestra botones en las notificaciones** de
una app web instalada: ahí el padre solo puede tocar el aviso, que abre el detalle de la consulta (o del suplemento, la actividad
o `/hijo/hoy`), y tiene que buscar la toma entre las demás. Es justo el teléfono que más usan quienes prueban la app.

Esta spec hace que **tocar el aviso** abra una pantalla corta y enfocada en **esa** toma, con un botón grande para marcarla, en
todos los teléfonos y en la computadora. Los botones dentro del aviso, donde existen, siguen igual.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Marcar la toma tocando el aviso en un iPhone (Prioridad: P1)

A las 08:00 llega «Toma programada · Amoxicilina · 08:00 · Mateo». La mamá toca el aviso; se abre PediTrack directo en una pantalla
con esa toma y un botón grande **«Tomada»**. Lo toca, la pantalla confirma «Marcada a las 08:02» y desde ahí puede ir al detalle o
cerrar la app. Son dos toques en lugar de buscar la toma.

**Por qué esta prioridad**: es lo que pidió el dueño y el iPhone no tiene otra forma de marcar desde el aviso.

**Prueba Independiente**: enviar un aviso de una toma sin marcar, tocarlo, tocar «Tomada» y comprobar que la toma queda marcada
por esa persona a esa hora, igual que si se hubiera marcado en el detalle.

**Escenarios de Aceptación**:

1. **Dado** un aviso de una toma sin marcar, **Cuando** el padre toca el aviso, **Entonces** se abre la pantalla de esa toma con
   el botón «Tomada» (o «Realizado» si es una actividad) como única acción principal.
2. **Dado** la pantalla de la toma, **Cuando** toca «Tomada», **Entonces** la toma queda marcada con su nombre y la hora, la
   pantalla lo confirma y todas las demás pantallas lo muestran igual que una marca hecha en el detalle (specs 032 y 066).
3. **Dado** la pantalla de la toma, **Cuando** el padre toca «Ver detalle», **Entonces** va a donde iba antes el aviso (el detalle
   de la consulta, del suplemento, de la actividad o `/hijo/hoy`).
4. **Dado** un aviso en modo genérico (sin detalle, spec 011), **Cuando** se abre la pantalla, **Entonces** muestra solo lo que
   ese modo permite («Hay una toma programada · 08:00») y no el medicamento ni el hijo, salvo que el padre ya tenga sesión abierta
   en ese teléfono y la app pueda pedirlos al servidor.

---

### Historia de Usuario 2 - La toma ya cambió cuando se abre el aviso (Prioridad: P1)

El papá ya había dado la medicina y la marcó desde su teléfono; la mamá toca el aviso un minuto después. La pantalla no le ofrece
marcarla otra vez: le dice «Ya está marcada · por Luis, 08:01» y le ofrece «Ver detalle». Lo mismo si el tratamiento se finalizó,
la toma quedó «sin registrar» o ya no tiene acceso.

**Por qué esta prioridad**: sin esto, dos personas creerían haber dado dos dosis o la pantalla mostraría un error confuso.

**Prueba Independiente**: marcar la toma desde otra cuenta de la familia y luego abrir el aviso en el primer teléfono.

**Escenarios de Aceptación**:

1. **Dado** una toma ya marcada por otra persona, **Cuando** se abre su pantalla, **Entonces** dice quién y a qué hora la marcó y
   no muestra «Tomada».
2. **Dado** una toma cancelada (tratamiento finalizado, spec 016) o que la persona ya no ve, **Cuando** se abre su pantalla,
   **Entonces** muestra un texto neutral («Esta toma ya no está disponible.») y «Ir al inicio».
3. **Dado** que la toma se marcó entre que se abrió la pantalla y se tocó «Tomada», **Cuando** se toca, **Entonces** la
   respuesta dice quién la marcó primero (spec 066: «Ana ya había marcado…») y no se duplica nada.

---

### Historia de Usuario 3 - El teléfono del hijo y la computadora (Prioridad: P2)

En el teléfono del hijo (spec 047) tocar el aviso abre la misma pantalla con su toma y «Tomada»/«Realizado», marcando con su
nombre. En la computadora, tocar el cuerpo del aviso también abre la pantalla de la toma; el botón «Tomada» del aviso sigue
marcando sin abrir nada.

**Por qué esta prioridad**: misma experiencia en todos lados, pero el caso que dolía es el iPhone de los padres.

**Prueba Independiente**: aviso al teléfono del hijo, tocarlo y marcar; comprobar «por Mateo».

**Escenarios de Aceptación**:

1. **Dado** un aviso en el teléfono del hijo, **Cuando** lo toca, **Entonces** ve la pantalla de esa toma, la marca y queda «por
   Mateo»; nunca ve más de lo que ya ve en `/hijo/hoy`.
2. **Dado** un aviso con botón «Tomada» (Android, computadora), **Cuando** se toca el botón, **Entonces** pasa lo mismo que hoy
   (marca sin abrir); **Cuando** se toca el cuerpo, **Entonces** abre la pantalla de la toma.

### Casos Límite

- **Sin conexión al tocar «Tomada»**: la pantalla dice «Marcar necesita conexión.» (spec 067) y no muestra la toma como marcada.
- **El aviso es viejo** (más de 24 h, el permiso del aviso ya venció): la pantalla no marca con el aviso; si hay sesión, marca con
  la sesión; si no, ofrece «Abrir PediTrack».
- **La app no tenía sesión abierta en ese teléfono** (se cerró sesión después de activar los avisos): los avisos de esa cuenta ya
  no deberían llegar (spec 011); si llega uno, la pantalla marca solo con el permiso del propio aviso y no muestra más datos que el
  aviso.
- **Avisos de citas** (spec 033 parte 2): no tienen toma; tocar el aviso sigue abriendo lo mismo que hoy.
- **Varias tomas a la misma hora** (dos medicamentos a las 08:00): cada aviso abre su propia toma.
- **Lector de pantalla**: el foco empieza en el título de la toma y el botón tiene un nombre que empieza con su texto visible.
- **Datos de salud en la dirección**: la pantalla nunca lleva el medicamento, el hijo ni el permiso del aviso en la dirección que
  se ve o se guarda en el historial del navegador.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Tocar el cuerpo del aviso de una toma de medicamento, suplemento o actividad MUST abrir una pantalla de **esa toma**,
  en el teléfono de los padres, en el teléfono del hijo y en la computadora.
- **FR-002**: La pantalla MUST mostrar «Toma programada» (o «Actividad programada»), la hora y, solo si el aviso es con detalle o la
  persona tiene sesión, el nombre y el hijo; y una sola acción principal: «Tomada» (medicamento y suplemento) o «Realizado»
  (actividad), más «Ver detalle».
- **FR-003**: «Tomada»/«Realizado» MUST marcar la toma con las mismas reglas que la acción del aviso (spec 011) y que el detalle
  (spec 066): una sola marca por toma, la primera gana, queda el autor y la hora, y se ve al instante en todas las pantallas.
- **FR-004**: Antes de ofrecer «Tomada», la pantalla MUST mostrar el estado actual de la toma; si ya está marcada, cancelada, sin
  registrar o sin acceso, MUST decirlo con texto neutral y no ofrecer marcar (Principio I: sin «olvidaste», sin rojo ni ámbar).
- **FR-005**: «Ver detalle» MUST llevar a donde lleva hoy el aviso.
- **FR-006**: Los botones dentro del aviso (Android, computadora) MUST seguir funcionando igual.
- **FR-007**: La dirección de la pantalla MUST no llevar datos de salud ni el permiso del aviso de forma que quede en el historial
  del navegador o llegue a un servidor; ni el texto de la toma ni el permiso MUST llegar a `error_logs`.
- **FR-008**: Sin conexión, «Tomada» MUST decir «Marcar necesita conexión.» sin pintar la marca (spec 067).
- **FR-009**: La pantalla MUST tener sus dos diseños (teléfono y computadora, `useIsDesktop`) con el sistema visual del proyecto
  (sin mock: `design-tokens.md`), y pasar la revisión automática de accesibilidad de las E2E.
- **FR-010**: Los avisos de citas MUST no cambiar.

### Entidades Clave

- **Toma del aviso**: la toma (de medicamento, suplemento o actividad) que nombra el aviso; ya existe. La pantalla lee su estado y
  la marca; no se agrega ningún dato nuevo.
- **Permiso del aviso**: el permiso de un solo propósito y 24 h que ya trae el aviso para marcar esa toma (spec 011).

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: En un iPhone con la app instalada, marcar una toma desde el aviso toma **dos toques** (el aviso y «Tomada») y menos de
  5 segundos.
- **SC-002**: En el 100 % de los casos de prueba en que la toma ya cambió (marcada por otra persona, finalizada, sin acceso), la
  pantalla lo dice y no permite una segunda marca.
- **SC-003**: Ninguna dirección registrada por el navegador ni por el servidor durante las pruebas contiene el nombre de un
  medicamento, de un hijo ni el permiso del aviso.
- **SC-004**: El dueño marca una toma desde el aviso en un iPhone real sin ayuda (prueba del dueño, como en la spec 011).

## Supuestos

- Safari en iPhone no muestra botones de acción en las notificaciones de una app web instalada; por eso la solución es la pantalla
  al tocar el aviso y no un botón dentro del aviso.
- El permiso que ya trae el aviso (24 h, solo marca esa toma) basta para marcar desde la pantalla sin sesión; no se crea un permiso
  nuevo. Con sesión abierta, la app puede usar la sesión para leer el estado y los datos de la toma.
- Leer el estado de la toma con el permiso del aviso (sin sesión) devuelve solo lo mínimo para FR-004: marcada o no, por quién
  (nombre de pila) y a qué hora; nunca el medicamento ni el hijo.
- El texto «Tomada» se conserva (es el del botón del aviso desde la spec 011); en actividades, «Realizado».
- Fuera de esta spec: posponer un aviso («recordar en 10 min»), marcar varias tomas a la vez desde un aviso y avisos de citas con
  acción.
