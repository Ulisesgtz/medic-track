# Especificación de Funcionalidad: Directorio de doctores de la familia

**Rama**: `feature/099-directorio-doctores`
**Creada**: 2026-12-04
**Estado**: Borrador
**Entrada**: `BACKLOG.md`, «Directorio de doctores» («el doctor es texto libre en cada consulta. Guardar una vez nombre, teléfono, especialidad y dirección; autocompletar en consultas y citas y un botón «Llamar»»). Decisiones del dueño del 2026-12-04: el directorio es **de toda la familia, como el botiquín**; **cualquier plan** (se descarta el estado H del mock); en «Agregar desde tus consultas», **una casilla desmarcada para ligar** las consultas anteriores con ese nombre exacto. Diseño entregado de Claude Design: `referencia/Directorio de doctores PediTrack.dc.html` (estados A–G en teléfono 390 px y web 1280 px, con 24 decisiones de diseño).

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Guardar a los doctores de la familia y llamarlos (Prioridad: P1)

Ana lleva a Mateo y a Sofía con la Dra. Laura Méndez, a Mateo con el Dr. Ricardo Salas (dentista) y ella misma va con la Dra. Sofía Ruiz. Abre «Doctores» desde «Lo demás» del inicio, agrega a cada uno una vez (nombre, especialidad, teléfonos, consultorio, dirección, nota) y desde la lista toca «Llamar». Luis, su pareja y Tutor de la familia, ve la misma lista.

**Por qué esta prioridad**: es la funcionalidad mínima completa: una lista compartida que se llena, se consulta y sirve para llamar.

**Prueba Independiente**: agregar un doctor a mano, verlo en la lista y en su detalle, tocar «Llamar» y abrir la misma lista desde la sesión de otro Tutor de la familia.

**Escenarios de Aceptación**:

1. **Dado** una familia sin doctores, **Cuando** Ana abre «Doctores», **Entonces** ve «Aún no hay doctores. Guarda a los de tu familia una vez y elígelos al anotar consultas y citas.» y un solo «+ Agregar doctor» dentro del bloque (no en el encabezado) (A2).
2. **Dado** el formulario «Agregar doctor», **Cuando** Ana escribe solo «Dra. Laura Méndez» y guarda, **Entonces** se guarda (solo el nombre es obligatorio) y aparece en la lista.
3. **Dado** el formulario sin nombre, **Cuando** Ana toca «Guardar», **Entonces** ve «Escribe el nombre del doctor.» debajo del campo; con un teléfono que no se puede marcar, «Revisa el teléfono.» debajo del teléfono (C2).
4. **Dado** cuatro doctores, **Cuando** se abre la lista, **Entonces** van en orden alfabético por nombre **sin contar «Dr.» ni «Dra.»** (Andrés Paz, Laura Méndez, Ricardo Salas, Sofía Ruiz), con el conteo «4 doctores» y cada fila con nombre, especialidad y consultorio (A).
5. **Dado** un doctor con teléfono, **Cuando** Ana toca «Llamar» en su fila, **Entonces** el teléfono marca el **primer** teléfono del doctor; tocar el resto de la fila abre el detalle. Un doctor sin teléfono no tiene «Llamar» y su fila mide lo mismo.
6. **Dado** el detalle de la Dra. Laura Méndez con dos teléfonos («Consultorio» y «Celular»), **Cuando** Ana lo abre, **Entonces** ve cada teléfono con su etiqueta y su propio «Llamar», el consultorio, la dirección con «Abrir en Maps» y la nota (B).
7. **Dado** el formulario con un teléfono, **Cuando** Ana toca «+ Agregar otro teléfono», **Entonces** aparece «Teléfono 2» con su etiqueta; con dos teléfonos el botón se cambia por «Son 2 teléfonos, el máximo.» (C3).
8. **Dado** el formulario con consultorio o dirección, **Cuando** se escriben, **Entonces** aparece el enlace «Buscar «nombre, consultorio, dirección» en Google Maps», que solo abre Maps si se toca; la «Liga de Maps» sigue siendo un campo aparte.
9. **Dado** nueve o más doctores, **Cuando** se abre la lista, **Entonces** aparece el buscador «Buscar por nombre o especialidad» arriba del conteo; con ocho o menos no aparece (A, A4). Si nada coincide, el buscador conserva lo escrito y dice «No hay doctores con «cardio»» y «Busca por nombre o por especialidad, por ejemplo «Pediatra».», sin otros botones (A5).
10. **Dado** un Tutor de la misma familia de pago, **Cuando** abre «Doctores», **Entonces** ve la misma lista y puede agregar, editar y quitar.

---

### Historia de Usuario 2 - Elegir al doctor al anotar una consulta o una cita (Prioridad: P1)

Al anotar la consulta de Mateo, Ana escribe «Dra» en el campo «Doctor» y la app le sugiere a la Dra. Laura Méndez y a la Dra. Sofía Ruiz con su especialidad. Elige a la primera. Si escribe un nombre que no está, lo puede dejar así o guardarlo en el directorio sin salir de la consulta.

**Por qué esta prioridad**: es la razón de guardar a los doctores: no volver a escribirlos y que la consulta quede ligada al doctor.

**Prueba Independiente**: anotar una consulta eligiendo un doctor del directorio y verla en el detalle del doctor; anotar otra con un nombre nuevo, guardarlo en el directorio desde la consulta y ver la consulta ligada.

**Escenarios de Aceptación**:

1. **Dado** «Nueva consulta», **Cuando** Ana escribe «Dra» en «Doctor», **Entonces** se listan los doctores del directorio que coinciden (nombre o especialidad, sin distinguir mayúsculas ni acentos) con nombre y especialidad; la primera opción va resaltada y se elige con un toque o con Enter (D).
2. **Dado** un doctor elegido, **Cuando** se ve el campo, **Entonces** es una pastilla con nombre y especialidad y un «Cambiar» que vuelve al campo de texto (D2); al guardar, la consulta queda **ligada** a ese doctor y guarda también su nombre como texto.
3. **Dado** que Ana escribe «Dr. Ernesto Vela», que no está, **Cuando** no hay coincidencias, **Entonces** se ve «“Dr. Ernesto Vela” no está en tu directorio. Se guardará escrito así en esta consulta.» y «Guardar en el directorio» de contorno; el campo sigue aceptando texto libre y la consulta se puede guardar así, sin ligar (D1).
4. **Dado** D1, **Cuando** Ana toca «Guardar en el directorio», **Entonces** se abre una hoja (teléfono) o un diálogo (web) con el nombre ya puesto, especialidad y teléfono opcionales y «Lo verá toda la familia. Lo demás lo puedes completar después en Doctores.»; «Guardar» crea el doctor y lo deja como pastilla en la consulta; «Ahora no» regresa con el nombre escrito y **nada de lo capturado en la consulta se pierde** (D1b).
5. **Dado** «Nueva cita» (de una consulta o sin consulta, spec 044), **Cuando** Ana usa el campo «Doctor», **Entonces** funciona igual; elegir un doctor **no** rellena el lugar ni la dirección de la cita (D3).
6. **Dado** «Editar consulta» (spec 051) o «Editar cita», **Cuando** se abre, **Entonces** el doctor ligado aparece como pastilla y se puede cambiar por otro, por un texto libre o por ninguno.
7. **Dado** una sesión que no puede agregar doctores (Cuidador), **Cuando** escribe un nombre que no está, **Entonces** no ve «Guardar en el directorio» (un Cuidador no anota consultas hoy; el caso aplica a cualquier formulario que llegue a abrir).

---

### Historia de Usuario 3 - El doctor en la consulta, en la cita y su historial (Prioridad: P2)

En el detalle de la consulta de Mateo el nombre de la doctora es un enlace a su ficha con «Llamar» al lado. En la ficha de la doctora Ana ve las próximas citas y todas las consultas con ella, de Mateo, de Sofía y las suyas.

**Por qué esta prioridad**: da el valor de tener al doctor ligado (llamar desde la consulta, ver su historial), pero el directorio ya sirve sin ella.

**Prueba Independiente**: abrir una consulta ligada, tocar el nombre, ver el detalle del doctor con esa consulta listada; abrir una consulta con nombre escrito a mano y ver que es texto simple.

**Escenarios de Aceptación**:

1. **Dado** una consulta ligada a la Dra. Laura Méndez, **Cuando** se abre su detalle, **Entonces** el nombre es un enlace (área de toque de 44 px) que abre el detalle del doctor, con «Llamar» al lado si tiene teléfono (E).
2. **Dado** una consulta con un nombre escrito a mano, **Cuando** se abre, **Entonces** el nombre es texto sin enlace ni «Llamar»; quien puede agregar ve «Guardar en el directorio», que crea el doctor con ese nombre y **liga esta consulta** (E1).
3. **Dado** una cita ligada, **Cuando** se ve su tarjeta, **Entonces** el doctor se muestra igual que en la consulta (enlace + «Llamar»); una cita con nombre escrito a mano, como texto (E2).
4. **Dado** el detalle de un doctor, **Cuando** se abre, **Entonces** muestra «Próximas citas» (fecha, hora, de quién es y el motivo o nota) y «Consultas con este doctor» (fecha, de quién es —el nombre del hijo o «Tuya»— y el resumen de síntomas), cada una con su conteo y, si no hay nada, una línea neutral en lugar de ocultar la sección (B).
5. **Dado** que la persona que mira **no puede ver** una consulta o una cita ligada (p. ej. un Tutor y una consulta propia de la dueña que no comparte, spec 058), **Cuando** abre el detalle del doctor, **Entonces** esa consulta no aparece ni cuenta en los conteos.
6. **Dado** una consulta listada en el detalle del doctor, **Cuando** se toca, **Entonces** abre el detalle de esa consulta.

---

### Historia de Usuario 4 - Agregar desde tus consultas (Prioridad: P2)

La familia ya escribió a mano «Dr Pérez» en tres consultas, «Dr. Perez» en una y «Dra Laura Mendez» en dos. Ana abre «Agregar desde tus consultas», ve esos nombres tal cual, y agrega al «Dr Pérez» ligando sus tres consultas.

**Por qué esta prioridad**: aprovecha lo que la familia ya escribió sin obligarla a capturar de cero; sin ella el directorio arranca vacío.

**Prueba Independiente**: con consultas anteriores de nombres escritos a mano, abrir la lista, agregar uno con la casilla marcada y ver sus consultas en el detalle del doctor; agregar otro sin marcarla y ver que sus consultas siguen como texto.

**Escenarios de Aceptación**:

1. **Dado** consultas con nombres escritos a mano y no ligados, **Cuando** Ana toca «Agregar desde tus consultas · 5 nombres» en la lista, **Entonces** ve una fila por **texto exacto** (tras quitar espacios de los extremos), con «N consultas · última el 12 oct 2026» y «Agregar» de contorno; «Dr Pérez» y «Dr. Perez» son filas distintas y la app **nunca** junta nombres por su cuenta (F).
2. **Dado** F, **Cuando** Ana toca «Agregar» en «Dr Pérez», **Entonces** se abre el formulario con el nombre puesto y una casilla **desmarcada** «Ligar las 3 consultas con este nombre»; si la marca y guarda, esas consultas quedan ligadas y salen en el detalle del doctor; si no, solo se crea el doctor.
3. **Dado** que ya no quedan nombres sin ligar, **Cuando** se abre la lista, **Entonces** el enlace a F no aparece; tampoco para quien no puede agregar.
4. **Dado** que solo cuentan las consultas que la persona puede ver, **Cuando** un Tutor abre F, **Entonces** no aparecen nombres que solo están en consultas propias privadas de la dueña, ni se ligan.

---

### Historia de Usuario 5 - Corregir y quitar del directorio (Prioridad: P3)

La Dra. Laura Méndez cambió de consultorio; Ana lo corrige. Más tarde quita del directorio a un doctor al que ya no van.

**Prueba Independiente**: editar el consultorio y verlo en el detalle; quitar un doctor ligado a consultas y ver que las consultas conservan el nombre como texto.

**Escenarios de Aceptación**:

1. **Dado** el detalle, **Cuando** Ana toca «Editar» (contorno), cambia el consultorio y guarda, **Entonces** el detalle y la lista muestran el dato nuevo.
2. **Dado** el detalle, **Cuando** Ana toca «Quitar del directorio» (botón de texto), **Entonces** se le pide confirmar con «¿Quitar a la Dra. Laura Méndez del directorio?» y «Las 4 consultas y las 2 citas que ya tienen su nombre lo conservan tal como están. Solo que en ellas el nombre quedará como texto: ya no abrirá este detalle ni tendrá «Llamar». No se puede deshacer, pero puedes volver a agregarla.»; hoja en teléfono, diálogo en web, «Quitar del directorio» sólido y «Cancelar» de contorno (B2).
3. **Dado** que confirma, **Cuando** se quita, **Entonces** el doctor desaparece para toda la familia, sus consultas y citas pierden el enlace y conservan el nombre escrito, y se vuelve a la lista.

---

### Historia de Usuario 6 - Quién puede (Prioridad: P2)

El directorio es de cualquier plan. Un Cuidador lo ve y llama, pero no lo cambia. El teléfono del hijo no lo tiene.

**Escenarios de Aceptación**:

1. **Dado** una cuenta en el plan gratuito, **Cuando** abre «Doctores», **Entonces** puede ver, llamar, agregar, editar y quitar igual que en el plan completo (sin marca «Plan completo»).
2. **Dado** un Cuidador, **Cuando** abre «Doctores», **Entonces** ve la lista y el detalle con «Llamar» y la nota «Puedes ver y llamar a los doctores. Agregar y editar es de la dueña y los Tutores.», sin «+ Agregar doctor», «Editar», «Quitar del directorio», «Guardar en el directorio» ni el enlace a F, y sin botón sólido (A3); el servidor rechaza cualquier cambio suyo.
3. **Dado** un Tutor de una familia que dejó de pagar, **Cuando** abre «Doctores», **Entonces** solo ve y llama (como cualquier dato de la familia en solo lectura).
4. **Dado** el teléfono del hijo (spec 047), **Cuando** usa la app, **Entonces** no hay entrada ni acceso al directorio.
5. **Dado** el inicio, **Cuando** se ve «Lo demás», **Entonces** tiene la fila «Doctores · 4 doctores guardados» debajo de «Botiquín» y antes de «Cerrar sesión»; en la web, «Doctores» va en el grupo Familia de la barra lateral, debajo de «Botiquín» (G).

### Casos Límite

- Un doctor se edita después de ligarlo: las consultas y citas **conservan el nombre que se escribió al guardarlas** (son registro); el enlace abre al doctor con sus datos actuales.
- Dos personas editan el mismo doctor a la vez: gana la última que guarda (como el botiquín).
- Alguien abre el detalle de un doctor que otra persona quitó: «No se encontró este doctor.» con un regreso a la lista; una consulta que estaba ligada se ve como texto.
- Se guarda una consulta ligada a un doctor que otra persona quitó un instante antes: la consulta se guarda con el nombre como texto, sin enlace, y sin error para el padre.
- Dos doctores con el mismo nombre: se permiten (puede haber dos «Dr. García»); la especialidad y el consultorio los distinguen en las sugerencias.
- Nombres sin «Dr.»/«Dra.» («Pediatra del IMSS»): se ordenan por su primera palabra.
- Una persona sale de la familia, es quitada o la familia se deshace: deja de ver el directorio de esa familia; las consultas de sus propios hijos que estaban ligadas a doctores de esa familia conservan el nombre como texto y pierden el enlace para ella. Al volver a su cuenta sin familia, tiene su propio directorio (vacío o el que tenía).
- Unir un hijo duplicado con el de la familia (spec 074): las consultas que pasan a la familia y estaban ligadas a un doctor del directorio propio de la persona **pierden el enlace y conservan el nombre**; la unión no copia doctores.
- La cuenta se elimina (spec 070): sus doctores se borran con ella y entran en «Descargar todos mis datos».
- Un teléfono con espacios, guiones o paréntesis («(33) 1234-5678») se acepta; «Llamar» marca solo los dígitos y el «+» inicial.
- Sin conexión (spec 067): la lista y el detalle se ven con la última copia del teléfono instalado y «Llamar» funciona; agregar, editar y quitar dicen que necesitan conexión.
- Un nombre o una dirección muy larga se acomoda sin salirse de la pantalla.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Cada familia DEBE tener un solo directorio compartido: el de la cuenta dueña de la familia; una cuenta sin familia tiene el suyo; una persona invitada ve el de la familia a la que pertenece (el mismo modelo que el botiquín, spec 062).
- **FR-002**: Un doctor DEBE tener nombre (obligatorio, como lo escribe la familia), especialidad (opcional, texto libre), hasta **dos** teléfonos con etiqueta opcional cada uno, consultorio u hospital (opcional), dirección (opcional), liga de Maps (opcional, solo `https`), nota (opcional), y quién lo agregó y cuándo y quién lo editó por última vez y cuándo.
- **FR-003**: Un teléfono DEBE aceptar dígitos, espacios, guiones, paréntesis y un «+» inicial, con entre 7 y 15 dígitos; si no, «Revisa el teléfono.». «Llamar» DEBE abrir el marcador del teléfono con solo los dígitos y el «+».
- **FR-004**: La lista DEBE ir en orden alfabético por nombre **sin contar los títulos «Dr.», «Dra.», «Dr» y «Dra»**, sin distinguir mayúsculas ni acentos; nunca por uso, fecha ni ninguna otra medida.
- **FR-005**: El buscador DEBE aparecer solo con más de 8 doctores y filtrar por nombre o especialidad sin distinguir mayúsculas ni acentos, en el teléfono, sin pedir nada al servidor.
- **FR-006**: Ver y llamar DEBE estar abierto a toda persona de la familia con acceso (dueña, Tutor, Cuidador) en **cualquier plan**; el teléfono del hijo no tiene acceso.
- **FR-007**: Agregar, editar y quitar DEBEN poder hacerlo la dueña (en **cualquier plan**) y un Tutor de una familia de pago; un Cuidador y un Tutor de una familia vencida solo ven. El servidor lo decide y rechaza lo demás.
- **FR-008**: Una consulta (de un hijo o propia, spec 058) y una cita (spec 033 parte 2 y spec 044) DEBEN poder quedar **ligadas** a un doctor del directorio de la familia, y DEBEN seguir guardando el nombre del doctor como texto; el campo «Doctor» sigue aceptando texto libre sin ligar.
- **FR-009**: El servidor DEBE aceptar el enlace solo a un doctor del directorio de la misma familia que la consulta o la cita; uno de otra familia, ya quitado o inexistente hace que la consulta o la cita se guarde **sin enlace** con su nombre escrito, sin error para el padre y sin revelar nada de otra familia.
- **FR-010**: El campo «Doctor» de «Nueva consulta», «Editar consulta», «Nueva cita» y «Editar cita» DEBE sugerir los doctores del directorio por nombre o especialidad mientras se escribe, con la primera opción resaltada, elegible con toque o Enter, y accesible como lista de opciones (rol de combobox con sus estados anunciados).
- **FR-011**: «Guardar en el directorio» desde un formulario DEBE crear el doctor sin salir del formulario ni perder lo capturado, y dejarlo elegido; desde el detalle de una consulta o una cita con nombre escrito a mano, DEBE crear el doctor con ese nombre y ligar esa consulta o cita.
- **FR-012**: El detalle de la consulta y la tarjeta de la cita DEBEN mostrar el nombre guardado como enlace al doctor (con «Llamar» si tiene teléfono) cuando están ligadas, y como texto simple cuando no.
- **FR-013**: El detalle del doctor DEBE listar sus próximas citas y sus consultas ligadas **que la persona que mira puede ver**, con su conteo; nunca una consulta o cita que esa persona no podría abrir.
- **FR-014**: «Agregar desde tus consultas» DEBE listar los nombres de las consultas que la persona puede ver, no ligadas, agrupados por **texto exacto** (solo se quitan espacios de los extremos) y **sin los nombres que ya son exactamente el de un doctor del directorio** (así no se crean doctores repetidos; esas consultas se ligan una por una desde «Editar consulta»), con su número de consultas y la fecha de la última; la app nunca junta textos distintos. Al agregar uno, el formulario DEBE ofrecer una casilla **desmarcada** para ligar esas consultas; solo con la casilla marcada se ligan, en la misma operación que crea al doctor.
- **FR-015**: Quitar del directorio DEBE pedir confirmación neutral con el número de consultas y citas ligadas, borrar de verdad al doctor y dejar esas consultas y citas sin enlace, con su nombre escrito intacto.
- **FR-016**: Ligar, desligar o cambiar el doctor de una consulta o una cita NO DEBE cambiar ningún otro dato de la consulta (síntomas, medicamentos, tomas, fotos) ni contar como edición de la consulta («Editada el … por Ana», spec 051) salvo cuando el cambio se hace desde «Editar consulta».
- **FR-017**: El inicio DEBE mostrar en «Lo demás» la fila «Doctores» con el conteo («4 doctores guardados»), debajo de «Botiquín»; la barra lateral web DEBE tener «Doctores» en el grupo Familia, debajo de «Botiquín».
- **FR-018**: El directorio DEBE entrar en «Descargar todos mis datos» (spec 070) y borrarse en la purga de la cuenta; la unión de hijos (spec 074) y la salida de una familia DEBEN dejar sin enlace (con el nombre intacto) lo que quedaría ligado a un doctor de otra familia.
- **FR-019**: La lista y el detalle DEBEN verse sin conexión con la última copia del teléfono instalado (spec 067); agregar, editar y quitar DEBEN decir que necesitan conexión.
- **FR-020**: Los textos libres (nombre, especialidad, teléfonos, consultorio, dirección, liga, nota) DEBEN viajar solo en cuerpos de petición y nunca quedar en direcciones ni en el registro de errores.
- **FR-021**: Ningún texto ni elemento DEBE calificar, recomendar o destacar a un doctor (sin estrellas, «favorito», «recomendado» ni orden por uso); todos los textos de la funcionalidad DEBEN vivir en un solo lugar con una prueba de redacción.
- **FR-022**: Cada pantalla DEBE tener su diseño de teléfono y de web tal como el mock entregado (estados A–G), con las desviaciones listadas en `referencia/desviaciones.md`; el estado H (plan gratuito) no se construye.
- **FR-023**: Los errores de los campos DEBEN mostrarse debajo de su campo y asociarse a él para lectores de pantalla.

### Entidades Clave

- **Directorio**: el de la cuenta dueña de la familia; no es una fila aparte, es el conjunto de sus doctores.
- **Doctor**: nombre, especialidad, hasta dos teléfonos (número y etiqueta), consultorio u hospital, dirección, liga de Maps, nota, quién lo agregó y cuándo, y quién lo editó por última vez y cuándo.
- **Enlace consulta–doctor** y **enlace cita–doctor**: opcional, de una consulta o una cita a un doctor del directorio de su familia; convive con el nombre escrito, que no cambia.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Un padre agrega un doctor con nombre y teléfono en menos de 30 segundos.
- **SC-002**: Al anotar una consulta con un doctor ya guardado, elegirlo toma a lo más 3 letras y un toque.
- **SC-003**: Desde la lista o desde una consulta ligada, llamar a un doctor toma un solo toque.
- **SC-004**: El 100 % de los intentos de un Cuidador, de un Tutor de familia vencida o de otra familia de cambiar el directorio o de ligar a un doctor ajeno se rechaza en el servidor (pruebas).
- **SC-005**: Ninguna consulta ni cita pierde su nombre de doctor al quitar a un doctor, al salir de una familia o al unir un hijo (pruebas).
- **SC-006**: El detalle de un doctor nunca muestra una consulta que la persona no puede abrir (pruebas con un Tutor y consultas propias privadas).
- **SC-007**: Cobertura de pruebas > 90 % en backend y frontend; E2E a 390 y 1280 px.

## Supuestos

- **Cualquier plan** para todo (decisión del dueño): sin marca «Plan completo» ni aviso del plan; el estado H del mock no se hace.
- Tope de **200 doctores por familia** (contra abuso, no un límite de uso), como el botiquín; se puede cambiar.
- Los doctores no tienen foto, horario estructurado ni más de dos teléfonos.
- Las consultas y citas guardan el nombre escrito; el directorio no reescribe el nombre de las consultas al editar al doctor.
- La «Liga de Maps» se valida como `https` igual que la de las citas (spec 044); el enlace «Buscar … en Google Maps» es el mismo de las citas y solo manda el texto a Google si el padre lo toca.
- Los errores de campo van **en tinta y negrita con borde de 2 px, sin rojo** como el mock; el formulario de citas usa otro estilo (el token `error` de la spec 065). Unificar en una sola regla queda como decisión en `referencia/desviaciones.md`.
- El combobox de sugerencias es un componente nuevo de `shared/ui` (el sistema no tenía uno) y queda disponible para otros campos.
- El PDF del historial (spec 050) sigue imprimiendo el nombre escrito; no agrega datos del directorio.
- Fuera de esta entrega (a `BACKLOG.md`): directorio público o buscador de doctores, compartir un doctor fuera de la familia, juntar nombres parecidos automáticamente, ligar consultas viejas sin pasar por F, horarios del consultorio y el canal B2B2C con pediatras.
- La migración se aplica sola al arrancar el API (spec 091). Hay que actualizar el aviso de privacidad (la familia guarda datos de contacto de terceros: sus doctores).
