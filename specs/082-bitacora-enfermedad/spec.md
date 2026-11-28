# Especificación de Funcionalidad: Bitácora de temperatura y síntomas durante la enfermedad

**Rama de la Funcionalidad**: `feature/082-bitacora-enfermedad`

**Creado**: 2026-11-28

**Estado**: Borrador

**Entrada**: Descripción del usuario: "082 Registro de temperatura y síntomas durante la enfermedad (idea del BACKLOG, «Ideas de la revisión de la app» › Producto). Hoy los síntomas se marcan una sola vez, al crear la consulta (spec 012). Queremos una bitácora con hora durante la enfermedad: el padre anota en cualquier momento la temperatura («38.5 °C a las 03:00»), síntomas del catálogo de la spec 012 y/o una nota libre («vomitó»), para un hijo o para el titular (/yo, spec 058). Se ve como lista de lo anotado y como gráfica de la temperatura en el tiempo, SIN umbrales de fiebre, sin colores de alerta, sin juicios ni consejos (Principio I). Entra en el PDF del historial (spec 050), en «Descargar todos mis datos» (spec 070), en la purga de la cuenta y en la unión de hijos (spec 074). Dos diseños (useIsDesktop), sin mock todavía: sistema visual (design-tokens.md)."

## Decisiones del dueño (2026-11-28)

1. **La bitácora es del hijo** (o del titular, en `/yo`), no de una consulta ni de un «episodio»: cada anotación lleva su fecha y hora y, **si el padre quiere**, se liga a una consulta de esa misma persona. No hay entidad «episodio de enfermedad»: la lista y la gráfica se recorren por periodo. Así se puede anotar la fiebre de la madrugada antes de ir al médico.
2. **Plan**: anotar, corregir, borrar y ver la lista es de **cualquier plan**; **la gráfica de temperatura es del plan completo** y la decide el servidor (como la gráfica de crecimiento, spec 063): el plan gratuito nunca recibe los datos de la gráfica, pero sí ve todo lo anotado en la lista.
3. **Un Cuidador puede anotar** y corrige o borra **solo sus propias anotaciones** (como las marcas de tomas: «por Ana»); la dueña y un Tutor de familia de pago corrigen o borran cualquiera.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Anotar la temperatura y lo que pasó (Prioridad: P1)

Mateo tiene fiebre en la madrugada. Su mamá abre su detalle, toca «Anotar» en la sección «Bitácora», escribe «38.5», deja la hora que la app propone (la de ahora, editable), marca «Tos» y escribe en la nota «vomitó una vez». Guarda. La anotación aparece arriba de la lista: «3 dic · 03:10 · 38.5 °C · axilar · Tos · vomitó una vez · por Ana».

**Por qué esta prioridad**: es el núcleo: sin poder anotar no hay bitácora, y la lista sola ya le sirve al padre para contarle al pediatra qué pasó.

**Prueba Independiente**: crear una anotación con temperatura, otra solo con un síntoma y otra solo con nota, y verlas en la lista en orden de la más reciente a la más antigua.

**Escenarios de Aceptación**:

1. **Dado** un hijo sin anotaciones, **Cuando** la dueña anota 38.5 °C a las 03:10 de hoy, **Entonces** la lista muestra esa anotación con la fecha, la hora, «38.5 °C» y «por Ana», sin ningún color, icono ni palabra que la califique (ni «fiebre», ni «alta», ni «normal»).
2. **Dado** el formulario vacío, **Cuando** el padre intenta guardar sin temperatura, sin síntoma y sin nota, **Entonces** no se guarda y se le dice «Anota la temperatura, un síntoma o una nota.».
3. **Dado** el formulario, **Cuando** el padre escribe una hora posterior a la de ahora, **Entonces** no se guarda y se le dice que la hora no puede ser futura.
4. **Dado** el formulario, **Cuando** el padre escribe «385» o «3.85», **Entonces** no se guarda y se le pide una temperatura entre 30.0 y 45.0 °C con un decimal (es solo una revisión de captura, nunca un umbral médico).
5. **Dado** un hijo con una consulta con tratamiento activo, **Cuando** el padre anota, **Entonces** puede ligar la anotación a esa consulta (o a otra consulta del mismo hijo, o a ninguna); por omisión queda **sin ligar**.

---

### Historia de Usuario 2 - Ver la gráfica de temperatura (Prioridad: P2)

La mamá de Mateo, con el plan completo, abre la bitácora y ve una gráfica con la temperatura anotada en el tiempo de los últimos 3 días: un punto por cada anotación con temperatura, unidos por una línea, con el eje de horas abajo. Toca un punto y lee «3 dic · 03:10 · 38.5 °C · axilar». Puede cambiar a 7 días, 30 días o «Todo», y moverse a periodos anteriores con ‹ ›.

**Por qué esta prioridad**: le da al padre (y al pediatra) una vista rápida de cómo fue la temperatura, pero la lista ya cubre lo esencial.

**Prueba Independiente**: con varias anotaciones de temperatura en días distintos, abrir la gráfica con plan completo y comprobar los puntos, la lectura al tocar y el cambio de periodo; con plan gratuito, comprobar que no hay gráfica sino la tarjeta del plan.

**Escenarios de Aceptación**:

1. **Dado** anotaciones de temperatura en los últimos 3 días y plan completo, **Cuando** el padre abre la gráfica, **Entonces** ve un punto por anotación con temperatura en su hora, sin líneas de umbral, sin bandas ni zonas de color y sin rótulos como «fiebre»; el eje vertical se ajusta a lo anotado.
2. **Dado** anotaciones sin temperatura (solo síntoma o nota), **Cuando** se dibuja la gráfica, **Entonces** no aparecen como puntos; siguen en la lista.
3. **Dado** el plan gratuito, **Cuando** el padre abre la bitácora, **Entonces** ve la lista completa y, en lugar de la gráfica, la tarjeta «Ver la gráfica» que abre el aviso único del plan; el servidor no le entrega los datos de la gráfica.
4. **Dado** un periodo sin anotaciones de temperatura, **Cuando** el padre lo elige, **Entonces** la gráfica dice «No hay temperaturas anotadas en estos días.».
5. **Dado** la gráfica, **Cuando** alguien usa un lector de pantalla, **Entonces** la lista de anotaciones es la alternativa accesible y la gráfica tiene un nombre que dice cuántas temperaturas muestra y de qué fechas.

---

### Historia de Usuario 3 - Corregir y borrar una anotación (Prioridad: P2)

El papá anotó 39.5 por error en lugar de 38.5. Abre la anotación, toca «Corregir», cambia el número y guarda; la anotación dice «Corregida el 3 dic por Luis». Otra anotación repetida la borra con «Eliminar» tras confirmar.

**Por qué esta prioridad**: un error de captura en un dato de salud no puede quedarse, y es lo que permite que el registro sea fiel.

**Prueba Independiente**: corregir una anotación propia y borrar otra; comprobar que un Cuidador no puede corregir ni borrar la anotación de otra persona.

**Escenarios de Aceptación**:

1. **Dado** una anotación, **Cuando** su autora o quien tiene nivel Full la corrige, **Entonces** se guardan los datos nuevos y se muestra «Corregida el … por <nombre de pila>»; guardar sin cambios no cuenta como corrección.
2. **Dado** una anotación, **Cuando** se elimina tras la confirmación neutral («Se eliminará esta anotación. No se puede deshacer.»), **Entonces** desaparece de la lista, de la gráfica, del PDF y de la descarga de datos.
3. **Dado** un Cuidador, **Cuando** abre una anotación hecha por la dueña, **Entonces** no ve «Corregir» ni «Eliminar»; en las suyas sí.
4. **Dado** dos personas que corrigen la misma anotación a la vez, **Cuando** la segunda guarda, **Entonces** se le avisa que otra persona la cambió y puede ver la versión nueva sin perder lo que escribió.

---

### Historia de Usuario 4 - La bitácora del titular (Prioridad: P3)

La mamá también se enfermó. En su perfil `/yo` tiene su propia sección «Bitácora», igual que la de un hijo, donde anota sus temperaturas y síntomas.

**Por qué esta prioridad**: amplía lo de la spec 058 (consultas del titular) con el mismo comportamiento, pero el caso principal es el de los hijos.

**Prueba Independiente**: anotar en `/yo` y comprobar que la anotación no aparece en ningún hijo ni en el teléfono de un hijo.

**Escenarios de Aceptación**:

1. **Dado** el titular, **Cuando** anota en su bitácora, **Entonces** la anotación es solo suya y puede ligarla a una de sus consultas propias.
2. **Dado** que el titular tiene encendido «Compartir mis consultas con los Tutores de mi familia» (spec 058), **Cuando** un Tutor abre su perfil compartido, **Entonces** ve su bitácora en solo lectura (no anota, no corrige, no borra); con el interruptor apagado no la ve.
3. **Dado** el plan del titular (el de lo propio, spec 058), **Cuando** no lo tiene, **Entonces** anota y ve la lista pero no la gráfica.

---

### Historia de Usuario 5 - La bitácora viaja con los datos (Prioridad: P3)

Al exportar el historial de Mateo a PDF, el padre puede incluir «Bitácora» y el PDF trae la tabla de anotaciones del periodo elegido. «Descargar todos mis datos» la incluye, y al unir un hijo duplicado (spec 074) sus anotaciones pasan al hijo de la familia.

**Por qué esta prioridad**: lo anotado tiene que poder llevarse al pediatra y llevarse fuera de la app, pero depende de que ya exista la bitácora.

**Prueba Independiente**: generar el PDF con «Bitácora» y comprobar la tabla; descargar los datos y comprobar el archivo de la bitácora; unir dos hijos y comprobar que las anotaciones quedan en el de la familia con sus autores.

**Escenarios de Aceptación**:

1. **Dado** anotaciones en el periodo del PDF, **Cuando** se genera con «Bitácora» marcada (activada de inicio), **Entonces** el PDF lleva una sección «Bitácora» con fecha, hora, temperatura, lugar de toma, síntomas, nota y autor de cada anotación, de la más reciente a la más antigua, sin colores ni calificativos.
2. **Dado** «Descargar todos mis datos», **Cuando** se descarga, **Entonces** el ZIP incluye las anotaciones de la bitácora de cada hijo y del titular, con sus síntomas.
3. **Dado** una unión de hijos, **Cuando** se confirma, **Entonces** todas las anotaciones del hijo propio pasan al de la familia conservando fechas, autores y correcciones, y el resumen de la unión dice cuántas anotaciones pasan.
4. **Dado** una cuenta que se purga al terminar su eliminación (spec 070), **Cuando** se purga, **Entonces** sus anotaciones se borran con todo lo demás; lo que otra persona anotó sobre un hijo que queda en la familia queda sin autor.

---

### Casos Límite

- **Hora en otra zona horaria**: la hora se anota y se muestra en la hora local de quien anota; la anotación guarda el instante exacto para que se ordene bien entre dispositivos.
- **Hora muy anterior**: se permite anotar hacia atrás (p. ej. lo de ayer), pero nunca antes del nacimiento del hijo.
- **Muchas anotaciones**: hasta 5000 por hijo (o por titular), un tope contra abuso, no por uso; pasado el tope se dice con un aviso neutral. La lista se carga por páginas.
- **Liga a una consulta**: solo a una consulta de la misma persona; si la consulta se une a otro hijo (spec 074) la liga se conserva.
- **Sin conexión** (spec 067): la bitácora se ve con la última copia; anotar, corregir y borrar dicen «necesita conexión».
- **Teléfono del hijo** (spec 047): no ve la bitácora ni puede anotar.
- **Plan vencido**: lo anotado se sigue viendo y anotando; solo deja de verse la gráfica.
- **Cuenta en pausa** (spec 070): no se puede anotar; sí descargar.
- **Síntoma retirado del catálogo**: las anotaciones que lo tienen lo siguen mostrando con su nombre.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Cada hijo y el titular DEBEN tener una bitácora de anotaciones; cada anotación tiene **fecha y hora** (obligatoria, no futura, no antes del nacimiento del hijo), y **al menos uno** de: temperatura, síntomas o nota.
- **FR-002**: La temperatura DEBE anotarse en **°C con un decimal**, entre 30.0 y 45.0 (revisión de captura). Se PUEDE anotar **dónde se tomó** (axilar, oral, rectal, oído, frente), opcional.
- **FR-003**: Los síntomas DEBEN elegirse del catálogo de la spec 012 (las mismas pastillas por categoría); la nota es texto libre de hasta 500 caracteres.
- **FR-004**: Una anotación PUEDE ligarse a una consulta de la misma persona (de un hijo o propia); por omisión no se liga. El detalle de esa consulta DEBE mostrar las anotaciones ligadas.
- **FR-005**: La lista DEBE mostrar las anotaciones de la más reciente a la más antigua con fecha, hora, temperatura, lugar, síntomas, nota, autor («por Ana») y, si aplica, «Corregida el … por …», y la consulta ligada.
- **FR-006**: La gráfica DEBE mostrar las temperaturas anotadas como puntos en el tiempo (periodos 3 días, 7 días, 30 días y Todo, con ‹ › para periodos anteriores) y una lectura al tocar un punto.
- **FR-007**: Ni la lista, ni la gráfica, ni el PDF, ni ningún texto DEBEN calificar los datos: nada de umbrales, líneas de referencia, bandas de color, colores de alerta, iconos de advertencia, palabras como «fiebre», «alta», «normal», «preocupante», promedios ni consejos (Principio I). Una prueba de redacción lo vigila.
- **FR-008**: Anotar, corregir, borrar y ver la lista DEBE estar disponible en **cualquier plan**; la gráfica es del **plan completo** y el servidor DEBE negar sus datos a quien no lo tiene, mostrando el aviso único del plan.
- **FR-009**: Permisos en un hijo: la dueña y un Tutor de familia de pago (nivel Full) anotan, corrigen y borran cualquier anotación; un Cuidador (nivel Mark) y un Tutor de familia vencida ven, anotan y corrigen o borran **solo las suyas**; el teléfono del hijo no tiene acceso.
- **FR-010**: Permisos en el titular: solo el titular anota, corrige y borra; con el interruptor de la spec 058 encendido, los Tutores de su familia ven en solo lectura.
- **FR-011**: Corregir DEBE guardar quién y cuándo corrigió; dos ediciones simultáneas DEBEN detectarse sin perder lo escrito. Borrar es real y pide confirmación.
- **FR-012**: Las secciones de bitácora DEBEN estar en el detalle del hijo (una sección del índice) y en `/yo`, cada una con «Anotar», en los dos diseños (teléfono y web).
- **FR-013**: El PDF del historial (spec 050) DEBE ofrecer la sección «Bitácora» (activada de inicio) con las anotaciones del periodo.
- **FR-014**: «Descargar todos mis datos» (spec 070), la purga de la cuenta (spec 070) y la unión de hijos (spec 074) DEBEN incluir la bitácora.
- **FR-015**: La bitácora DEBE verse sin conexión con la última copia (spec 067) y no permitir escribir sin conexión.
- **FR-016**: Los textos de la nota y los síntomas NUNCA DEBEN viajar en la dirección de una petición ni quedar en el registro de errores.

### Entidades Clave

- **Anotación de la bitácora**: pertenece a un hijo o al titular; instante de la anotación, temperatura opcional (°C, un decimal), lugar de toma opcional, nota opcional, consulta ligada opcional, autor, fecha de creación y de la última corrección con su autor.
- **Síntoma de la anotación**: un síntoma del catálogo de la spec 012 marcado en una anotación.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Un padre anota una temperatura con la hora de ahora en menos de 20 segundos desde el detalle del hijo, en el teléfono.
- **SC-002**: El 100 % de las pantallas, el PDF y los textos de la bitácora pasan la prueba de redacción sin palabras de juicio ni colores de alerta.
- **SC-003**: Lo anotado en un dispositivo aparece en la lista de otra persona de la familia en la siguiente actualización (máximo 60 s).
- **SC-004**: Ninguna anotación del titular aparece en un hijo, en el teléfono del hijo ni en un perfil compartido con el interruptor apagado (pruebas).
- **SC-005**: El plan gratuito nunca recibe los datos de la gráfica (prueba del servidor) y siempre ve toda su lista.
- **SC-006**: Las pantallas pasan el contraste 4.5:1 y funcionan a 390 px y 1280 px.

## Supuestos

- Solo °C (México); no se ofrece °F.
- El rango 30.0–45.0 °C es una revisión de captura, no un umbral médico, y no se muestra como referencia.
- La lista se actualiza como el resto de la app (al abrir, al jalar hacia abajo y cada 60 s); no hay avisos push por anotaciones.
- No se anotan medicamentos dados en la bitácora (eso es el medicamento PRN del BACKLOG); el padre puede escribirlo en la nota.
- Las anotaciones no generan recordatorios ni cambian tomas ni tratamientos.
- Sin mock: las pantallas siguen `specs/005-identidad-visual-front-end/design-tokens.md`; si el dueño pide un diseño a Claude Design, ese manda.
- **Pendiente del dueño**: mencionar la bitácora en el aviso de privacidad (dato de salud nuevo).
- Fuera de esta spec (BACKLOG): anotar sin conexión, «episodios de enfermedad», gráfica en el PDF, avisos para tomar la temperatura.
