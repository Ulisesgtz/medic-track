# Especificación de Funcionalidad: Aceptar una invitación a una familia sin doble cobro ni invitados sin aviso

**Rama de la Funcionalidad**: `feature/096-familia-doble-cobro`

**Creado**: 2026-12-04

**Estado**: Borrador

**Entrada**: Descripción del usuario: "096 Aceptar una invitación a una familia sin doble cobro ni dejar invitados sin aviso (BACKLOG «Familia: quien ya paga o ya es dueña de una familia acepta otra invitación», anotado 2026-11-18; specs 032, 045, 074). Una persona con su propio plan pagado que acepta la invitación a una familia con plan vigente sigue pagando sin que nadie se lo diga; la dueña de una familia con invitados puede aceptar otra invitación y sus invitados quedan sin aviso."

## Decisiones del dueño (2026-12-04)

1. **Quien ya paga su propio plan y acepta una familia que ya paga**: **antes** de aceptar, la pantalla de la invitación le dice con palabras neutras que su plan se sigue cobrando y que la familia ya la cubre; **al aceptar** le ofrece «Cancelar mi renovación» ahí mismo. Si cancela, conserva su plan hasta la fecha ya pagada, sin reembolso. Si no cancela, lo puede hacer después en Planes. **La renovación nunca se cancela sola.**
2. **La dueña de una familia con invitados activos o invitaciones pendientes no puede aceptar la invitación a otra familia.** El servidor lo rechaza y la pantalla le dice que antes quite a sus invitados y cancele sus invitaciones pendientes. Una dueña **sin** invitados ni invitaciones pendientes sí puede aceptar.

## Contexto

- La spec 045 (caso límite) ya pedía que a una persona con suscripción vigente que acepta una familia con plan vigente se le mostrara, con palabras neutras, que ya tiene cobertura de la familia, para que decida si cancela su renovación. Nunca se construyó: hoy aceptar no mira la suscripción de quien acepta.
- La spec 074 (casos límite) supone que la dueña de una familia con invitados no puede aceptar otra; hoy sí puede, porque al aceptar solo se revisa si la persona ya es **integrante** de otra familia, no si es **dueña** de una. Al hacerlo, la app la trata como integrante de la otra familia y deja de mostrarle la gestión de la suya, mientras sus invitados siguen viendo a sus hijos sin que nadie les avise.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Saber que la familia ya me cubre antes de aceptar y poder cancelar mi renovación (Prioridad: P1)

Laura pagó su plan completo hace cuatro meses y su renovación sigue activa. Ana, la mamá de sus sobrinos, la invita como Tutora a su familia, que también tiene el plan completo. Al abrir la invitación, Laura ve, antes del botón «Aceptar», que su plan se sigue cobrando cada año y que la familia de Ana ya la cubre. Acepta y la app le ofrece «Cancelar mi renovación»: si la toca y confirma, su plan sigue hasta la fecha pagada y no se vuelve a cobrar; si elige «Ahora no», entra a la familia y su renovación sigue igual.

**Por qué esta prioridad**: es dinero real del usuario. Sin esto, una persona paga dos veces por algo que ya le cubre la familia y se entera hasta ver el cargo.

**Prueba Independiente**: con una cuenta con suscripción vigente y renovación activa, abrir una invitación de una familia con plan vigente, ver el aviso, aceptar, cancelar la renovación desde ahí y comprobar en Planes que el plan sigue vigente hasta su fecha y que la renovación está cancelada.

**Escenarios de Aceptación**:

1. **Dado** que Laura tiene una suscripción vigente con renovación activa, **Cuando** abre la invitación de una familia con plan vigente, **Entonces** antes de aceptar ve un aviso neutral que dice que su plan se sigue cobrando, la fecha de su próxima renovación y que la familia ya la cubre.
2. **Dado** que Laura aceptó, **Cuando** la app le ofrece «Cancelar mi renovación» y ella confirma, **Entonces** su renovación queda cancelada, su plan sigue vigente hasta la fecha pagada, no hay reembolso y la app se lo dice con esa fecha.
3. **Dado** que Laura aceptó, **Cuando** elige «Ahora no», **Entonces** queda en la familia, su renovación sigue activa y puede cancelarla después desde Planes.
4. **Dado** que Laura aceptó y no canceló, **Cuando** abre Planes, **Entonces** ve su propia suscripción con su renovación y la opción de cancelarla, como hoy.
5. **Dado** que cancelar falla con el proveedor de pagos, **Cuando** Laura confirma, **Entonces** ya es integrante de la familia (la aceptación no se deshace), la app le dice con palabras neutras que no se pudo cancelar y que lo puede intentar de nuevo o desde Planes, y su renovación sigue activa.
6. **Dado** que Laura no tiene plan propio, o su renovación ya está cancelada, **Cuando** abre la invitación, **Entonces** no ve el aviso ni la oferta de cancelar.

---

### Historia de Usuario 2 - Una dueña con invitados no puede irse a otra familia sin avisarles (Prioridad: P1)

Ana es dueña de su familia: invitó a su mamá como Cuidadora y tiene una invitación pendiente para su pareja. Su hermana la invita a su propia familia. Al abrir la invitación, Ana ve que no puede aceptarla mientras tenga invitados o invitaciones pendientes, con lo que tiene que hacer antes (quitar a sus invitados y cancelar sus invitaciones pendientes) y un enlace a su pantalla «Familia». El botón «Aceptar» no se ofrece. Si lo intentara de todos modos (otra pestaña, otro teléfono), el servidor se lo rechaza.

**Por qué esta prioridad**: hoy sus invitados se quedan sin aviso y ella pierde la gestión de su familia en la app; es un estado que nadie eligió y que no se puede deshacer fácilmente.

**Prueba Independiente**: con una dueña que tiene una invitada activa, abrir una invitación de otra familia: no se ofrece aceptar; la petición directa al servidor se rechaza con el código nuevo; tras quitar a la invitada y cancelar las invitaciones pendientes, la misma invitación sí se puede aceptar.

**Escenarios de Aceptación**:

1. **Dado** que Ana es dueña de una familia con al menos una persona invitada activa, **Cuando** abre la invitación de otra familia, **Entonces** ve el aviso de que antes debe quitar a sus invitados y cancelar sus invitaciones pendientes, con un enlace a «Familia», y no se le ofrece «Aceptar».
2. **Dado** que Ana solo tiene invitaciones pendientes (ningún invitado activo), **Cuando** abre la invitación, **Entonces** ve el mismo aviso.
3. **Dado** cualquiera de los dos casos anteriores, **Cuando** se pide aceptar directamente al servidor, **Entonces** se rechaza con un código propio, no se crea ninguna membresía y la invitación sigue pendiente.
4. **Dado** que Ana ya no tiene invitados activos ni invitaciones pendientes, **Cuando** abre la invitación, **Entonces** puede aceptarla como cualquier persona.
5. **Dado** que Ana abrió la invitación y en otra pestaña invita a alguien, **Cuando** acepta en la primera, **Entonces** el servidor decide con lo que haya en ese momento: una invitación creada antes de aceptar bloquea la aceptación y, al revés, si aceptó primero ya no puede invitar como dueña de su familia anterior (lo que ya pasa hoy al ser integrante de otra familia).

---

### Historia de Usuario 3 - Aceptar dos veces a la vez no da un error del servidor (Prioridad: P3)

Si la misma persona acepta al mismo tiempo dos invitaciones de familias distintas (dos pestañas, doble toque), una entra y la otra recibe el mismo «ya perteneces a una familia» de siempre, no un error genérico.

**Por qué esta prioridad**: es raro y no pierde datos, pero hoy produce un error 500 y una fila en el registro de errores.

**Prueba Independiente**: lanzar dos aceptaciones simultáneas de la misma persona a familias distintas: una responde con éxito y la otra con «ya perteneces a una familia»; no queda ningún error del servidor registrado.

**Escenarios de Aceptación**:

1. **Dado** dos invitaciones pendientes para la misma persona en familias distintas, **Cuando** las acepta al mismo tiempo, **Entonces** exactamente una queda aceptada y la otra recibe «ya perteneces a una familia» y sigue pendiente.

---

### Casos Límite

- **Plan dado a mano** (sin suscripción, solo marcado como pagado por el equipo): no hay renovación que cancelar; la pantalla de la invitación le dice, con las mismas palabras neutras, que la familia la cubre, sin hablar de cobros ni ofrecer cancelar.
- **Suscripción en periodo de gracia** (el último cobro falló y aún tiene días): cuenta como renovación activa; se muestra el aviso y la oferta de cancelar.
- **Renovación ya cancelada** (sigue con plan hasta su fecha): no hay aviso de cobro ni oferta de cancelar; puede decir que la familia la cubre.
- **Suscripción pendiente** (empezó a pagar y no terminó): no hay cobro recurrente todavía; no se muestra la oferta de cancelar. Si el pago llega después de aceptar, se queda como cualquier suscripción y se cancela desde Planes.
- **La familia que invita no tiene plan vigente**: la invitación ya no se puede aceptar hoy (la dueña necesita plan); esta spec no lo cambia.
- **La persona es dueña sin invitados pero con su propia suscripción**: puede aceptar (decisión 2) y aplica la Historia 1.
- **Invitaciones pendientes vencidas**: no cuentan como pendientes; solo bloquean las vigentes.
- **La persona invitada es integrante (no dueña) de otra familia**: se rechaza como hoy con «ya perteneces a una familia».
- **Cuenta en pausa por eliminación** (spec 070): no puede aceptar; no cambia.
- **Unir hijos (spec 074)**: después de aceptar sigue igual; al no poder aceptar una dueña con invitados, el caso límite de la spec 074 queda cierto y se corrige su texto si hace falta.
- **Aceptación vuelta a abrir**: si la persona ya había aceptado esa misma invitación, la respuesta sigue siendo la misma membresía (hoy es idempotente); la oferta de cancelar se muestra solo si su renovación sigue activa.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Antes de aceptar, la pantalla de la invitación DEBE mostrar a la persona con sesión iniciada si tiene **renovación activa** de su propio plan (suscripción vigente o en gracia, sin cancelar) y la familia que invita tiene plan vigente: un aviso neutral con la fecha de su próxima renovación, que su plan se sigue cobrando y que la familia ya la cubre. Leer el plan propio **nunca bloquea «Aceptar»**: si la persona acepta antes de que termine esa lectura, la app la espera (hasta 5 s) antes de decidir y, si resulta en renovación activa, muestra el paso de FR-003, que dice lo mismo que el aviso y ofrece cancelar; así, cuando la lectura responde en ese plazo, nadie con renovación activa termina sin saberlo. Si la lectura falla o tarda más, no se muestra nada (como sin plan propio) y la renovación se puede cancelar después en Planes.
- **FR-002**: Para mostrar FR-001, la vista previa de la invitación DEBE incluir, solo para la persona con sesión iniciada cuyo correo coincide con el invitado, el estado de su propio plan necesario (si tiene renovación activa y su fecha, o si su plan es dado a mano); nunca datos del plan de otra persona.
- **FR-003**: Después de aceptar, si la persona tiene renovación activa, la app DEBE ofrecer «Cancelar mi renovación» con su confirmación (que conserva el plan hasta la fecha pagada, sin reembolso) y una opción para no hacerlo ahora.
- **FR-004**: Cancelar desde ahí DEBE hacer exactamente lo mismo que cancelar la renovación desde Planes (spec 045): mismo resultado, mismas reglas, sin reembolso.
- **FR-005**: La renovación NUNCA DEBE cancelarse sin que la persona lo confirme.
- **FR-006**: Si cancelar falla, la membresía DEBE conservarse, la renovación DEBE seguir activa y la app DEBE decirlo con palabras neutras y ofrecer intentarlo de nuevo o hacerlo desde Planes.
- **FR-007**: Con un plan dado a mano, la app DEBE mostrar solo que la familia la cubre, sin hablar de cobros ni ofrecer cancelar.
- **FR-008**: El servidor DEBE rechazar con un código propio (409, distinto de «ya perteneces a una familia») la aceptación de una persona que es dueña de una familia con al menos un invitado activo o una invitación pendiente vigente, sin crear membresía ni cambiar la invitación.
- **FR-009**: La pantalla de la invitación DEBE mostrar a esa dueña, antes de aceptar, por qué no puede aceptar y qué hacer (quitar a sus invitados y cancelar sus invitaciones pendientes), con un enlace a su pantalla «Familia», y no ofrecer «Aceptar».
- **FR-010**: La revisión de FR-008 DEBE ser atómica con la aceptación y con la creación de invitaciones de esa dueña: una invitación creada antes de aceptar bloquea la aceptación, y no puede quedar una dueña con invitaciones o invitados que además sea integrante de otra familia.
- **FR-011**: Una dueña sin invitados activos ni invitaciones pendientes vigentes DEBE poder aceptar como cualquier persona.
- **FR-012**: Dos aceptaciones simultáneas de la misma persona DEBEN dejar exactamente una membresía; la otra DEBE recibir «ya perteneces a una familia» (409), nunca un error del servidor, y no escribir en el registro de errores como falla del servidor.
- **FR-013**: Los textos DEBEN ser neutrales e informativos: sin presión de venta ni culpa, sin decir «estás pagando de más»; deben decir la fecha y que no hay reembolso.
- **FR-014**: Ningún aviso, correo ni registro de errores DEBE incluir datos de los hijos ni de salud; los textos solo hablan del plan y de la familia (el nombre de pila de quien invita, como hoy).
- **FR-015**: Los dos diseños (teléfono y web) DEBEN mostrar los avisos y la oferta de cancelar, cada uno en el diseño de la pantalla de la invitación que ya existe.

### Entidades Clave

- **Invitación a la familia**: ya existe; su vista previa gana el estado del plan propio de quien la abre (FR-002) y si esa persona, como dueña, tiene invitados o invitaciones pendientes.
- **Suscripción**: ya existe (spec 045); se lee su estado (activa, en gracia, cancelada, pendiente) y su próxima renovación; cancelar usa la acción que ya existe.
- **Integrante de una familia**: ya existe; la regla nueva impide que una dueña con invitados se vuelva integrante de otra.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Cuando la lectura de su plan responde en 5 s o menos, el 100 % de las personas con renovación activa que abren una invitación de una familia con plan vigente ven el aviso antes de aceptar o, si aceptan antes de que su plan termine de leerse, el paso de cancelar justo después (FR-001). Si la lectura falla o vence el plazo, no se garantiza el aviso.
- **SC-002**: Una persona puede aceptar y cancelar su renovación en menos de 1 minuto y con no más de 3 toques desde la invitación.
- **SC-003**: Ninguna renovación se cancela sin una confirmación explícita (0 cancelaciones automáticas en las pruebas).
- **SC-004**: 0 dueñas con invitados activos o invitaciones pendientes quedan como integrantes de otra familia, también con peticiones simultáneas.
- **SC-005**: 0 errores del servidor por aceptaciones simultáneas de la misma persona.
- **SC-006**: Los textos pasan una prueba de redacción que impide palabras de presión de venta o culpa.

## Supuestos

- «Renovación activa» = suscripción propia en estado activa o en gracia (spec 045); una cancelada, terminada o pendiente no lo es.
- La cancelación es la misma de la spec 045 (con el proveedor primero; sin reembolso ni facturación); esta spec no agrega reembolsos.
- La oferta de cancelar se muestra una sola vez, justo después de aceptar; si la persona la deja pasar, Planes ya muestra su suscripción y la opción de cancelar. No se agregan recordatorios ni correos.
- Hoy una integrante de otra familia ya no puede invitar a su familia propia (la app la trata como integrante); el plan lo confirma y, si no fuera así, FR-010 lo cubre.
- Sin migración nueva salvo que el plan la necesite; sin cambios en el modelo de familias.
- Fuera de esta spec (BACKLOG): reembolsos parciales, cancelar automáticamente, avisar por correo, y que una dueña con invitados pueda «mudar» su familia a otra.
