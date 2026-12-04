# Especificación de Funcionalidad: Medicamento «en caso de» (por razón necesaria)

**Rama de la Funcionalidad**: `feature/095-medicamento-en-caso-de`

**Creado**: 2026-12-03

**Estado**: Borrador

**Entrada**: Descripción del usuario: "095 Medicamento «en caso de» (por razón necesaria, PRN) (BACKLOG «Medicamento por razón necesaria»; pedido del dueño 2026-12-03 tras probar el OCR: «hay algunas veces que la medicina es solo en caso de un padecimiento, ejemplo "motrin en caso de fiebre", que no es cada X horas»). Hoy todo medicamento de una consulta (de un hijo o del titular) exige frecuencia, duración y primera toma y genera sus tomas al guardar; un medicamento «en caso de» no cabe. Queremos: un medicamento sin horario, con su condición escrita tal cual por el padre («en caso de fiebre»), sin tomas programadas ni recordatorios, que no cuenta como tratamiento activo ni en «Tomas de hoy»; el padre anota cada vez que lo da («Registrar toma ahora», con hora editable) y la app muestra solo la última toma («Última: hoy 03:10, por Ana») y la lista de las anotadas. Principio I: nunca «ya puedes dar otra», ni intervalos, ni dosis máximas, ni sugerir darlo. Decidir: relación con la bitácora de enfermedad (spec 082), calendario/progreso/finalizar/recorrer/editar (spec 051), PDF, descarga de datos, sin conexión, teléfono del hijo, permisos (Cuidador anota), plan gratuito (regla de un tratamiento activo de la spec 030), y que el OCR proponga el tipo cuando la receta diga «en caso de …»/«si hay …»/«PRN»."

## Decisiones del dueño (2026-12-03)

1. **Dónde se registra**: en el detalle de la consulta y en un bloque **«En caso de»** del detalle del hijo y de `/yo`; no en la tarjeta del hijo del inicio.
2. **Bitácora (spec 082)**: **separadas**. La toma registrada vive en el medicamento; la bitácora sigue con temperatura, síntomas y notas. Mostrar las tomas en la bitácora queda en el BACKLOG.
3. **Plan gratuito (spec 030)**: un medicamento «en caso de» **no es tratamiento activo**, así que una consulta cuyos medicamentos son todos «en caso de» se guarda aunque ya haya otro tratamiento activo, y no impide guardar la siguiente.

## Vocabulario

- **Medicamento con horario**: el de siempre (spec 004): frecuencia, duración y primera toma; la app genera sus tomas y avisa.
- **Medicamento «en caso de»**: se da solo cuando pasa algo que el médico escribió («en caso de fiebre», «si hay dolor»). No tiene horario ni tomas por delante. En la interfaz se dice **«en caso de»**; nunca «PRN», «a demanda» ni «según necesidad».
- **Indicación**: el texto del médico tal cual lo escribe el padre o lo propone el OCR («en caso de fiebre», «cada 8 horas si hay fiebre»). Es un dato que se muestra; la app **nunca lo lee para calcular nada**.
- **Toma registrada**: cada vez que alguien anota que dio el medicamento «en caso de», con su fecha y hora.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Guardar un medicamento «en caso de» en la consulta (Prioridad: P1)

El pediatra le recetó a Mateo amoxicilina cada 8 horas por 7 días y «Motrin 5 ml en caso de fiebre». Al capturar la consulta, su mamá agrega los dos medicamentos; en el Motrin elige «En caso de» en lugar de «Con horario», escribe la indicación «en caso de fiebre» y guarda. La amoxicilina genera sus tomas como siempre; el Motrin no genera ninguna, no avisa y no cuenta como tratamiento activo.

**Por qué esta prioridad**: hoy el padre tiene que inventar una frecuencia y una duración para poder guardar el Motrin, y la app le manda avisos y le cuenta «tomas sin registrar» de un medicamento que nunca debía darse a hora fija. Es el error que hay que quitar primero.

**Prueba Independiente**: crear una consulta con un medicamento con horario y uno «en caso de»; comprobar que solo el primero tiene tomas, calendario, progreso y avisos, y que el segundo aparece en el detalle con su indicación.

**Escenarios de Aceptación**:

1. **Dado** el formulario de «Nueva consulta», **Cuando** el padre marca un medicamento como «En caso de», **Entonces** desaparecen «Frecuencia», «Duración» y «Primera toma» y aparece «Indicación» (obligatoria, hasta 200 caracteres).
2. **Dado** un medicamento «en caso de» sin indicación, **Cuando** el padre intenta guardar, **Entonces** no se guarda y se le dice «Escribe cuándo se da, como lo indicó el médico.».
3. **Dado** una consulta guardada con amoxicilina con horario y Motrin «en caso de», **Cuando** se abre su detalle, **Entonces** el Motrin aparece con la etiqueta neutra «En caso de» y su indicación, sin calendario, sin barra de progreso, sin «Recorrer tratamiento» y sin tomas programadas, y el calendario y «Tomas de hoy» solo traen la amoxicilina.
4. **Dado** una consulta cuyos únicos medicamentos son «en caso de», **Cuando** se ve el detalle del hijo, **Entonces** no aparece como «Tratamiento activo» y no se manda ningún recordatorio por ella.
5. **Dado** el formulario con un medicamento «en caso de», **Cuando** el padre lo cambia a «Con horario» antes de guardar, **Entonces** vuelven los campos de horario vacíos y la indicación se descarta.

---

### Historia de Usuario 2 - Registrar que se dio y ver la última toma (Prioridad: P1)

A las 3 de la mañana Mateo tiene fiebre. Su papá abre el Motrin, toca «Registrar toma», deja la hora que la app propone (la de ahora) y guarda. El medicamento dice «Última: hoy 03:10 · por Luis» y debajo la lista de las tomas registradas. Por la mañana, la mamá ve lo mismo y sabe a qué hora se le dio.

**Por qué esta prioridad**: es lo que el padre necesita de verdad: saber cuándo se dio la última vez y quién la dio, sin depender de la memoria del otro padre.

**Prueba Independiente**: registrar tres tomas de un medicamento «en caso de» (una con la hora cambiada) y comprobar el orden de la lista, la línea «Última» y el autor.

**Escenarios de Aceptación**:

1. **Dado** un medicamento «en caso de» sin tomas registradas, **Cuando** se abre, **Entonces** dice «Aún no hay tomas registradas.» y ofrece «Registrar toma».
2. **Dado** el diálogo «Registrar toma», **Cuando** el padre guarda sin cambiar nada, **Entonces** se registra con la fecha y hora de ese momento y su nombre de pila; la línea dice «Última: hoy 03:10 · por Luis».
3. **Dado** el diálogo, **Cuando** el padre cambia la hora a una posterior a la de ahora, o a un día anterior a la fecha de la consulta, **Entonces** no se guarda y se le dice por qué, con palabras neutras.
4. **Dado** varias tomas registradas, **Cuando** se ve el medicamento, **Entonces** la lista las muestra de la más reciente a la más antigua, agrupadas por día («Hoy», «Ayer», «1 dic»), cada una con su hora, su autor y su nota si la tiene.
5. **Dado** cualquier estado, **Cuando** se muestra el medicamento, **Entonces** la app **nunca** dice cuánto falta para «la siguiente», que «ya se puede dar», cuántas van «del máximo», ni usa colores de alerta; solo las horas registradas.
6. **Dado** que otra persona registró una toma del mismo medicamento hace menos de 10 minutos, **Cuando** alguien registra otra, **Entonces** la app pregunta «Luis registró una toma a las 03:10. ¿Registrar otra?» (para evitar anotar dos veces la misma toma, no como consejo) y guarda solo si confirma.
7. **Dado** una toma registrada, **Cuando** su autor (o la dueña o un Tutor de familia de pago) la corrige o la borra, **Entonces** la lista y «Última» cambian; nadie más puede corregir ni borrar lo que registró otra persona.

---

### Historia de Usuario 3 - Encontrarlo rápido sin entrar a la consulta (Prioridad: P2)

A las 3 de la mañana el papá abre el detalle de Mateo y, debajo de «Hoy», ve el bloque «En caso de» con «Motrin · en caso de fiebre · Última: ayer 22:40 · por Ana» y «Registrar toma», sin buscar la consulta. Lo mismo para la persona de la cuenta en `/yo` con sus propios medicamentos «en caso de» (decisión 1).

**Por qué esta prioridad**: a media noche, con el niño con fiebre, buscar la consulta de hace dos semanas es lento; pero cada lugar más es más pantalla y más pruebas.

**Prueba Independiente**: registrar una toma desde el lugar elegido y verla en el detalle de la consulta.

**Escenarios de Aceptación**:

1. **Dado** un hijo con un medicamento «en caso de» sin finalizar, **Cuando** se abre su detalle, **Entonces** el bloque «En caso de» aparece después de «Hoy» con cada medicamento, su indicación, «Última: …» y «Registrar toma», y enlaza a su consulta.
2. **Dado** un hijo sin medicamentos «en caso de» sin finalizar, **Cuando** se abre su detalle, **Entonces** el bloque no aparece.
3. **Dado** que se finalizó el medicamento, **Cuando** se abre el detalle del hijo, **Entonces** ya no aparece en el bloque (sigue en el detalle de la consulta).
4. **Dado** varios medicamentos «en caso de» de consultas distintas, **Cuando** se ve el bloque, **Entonces** aparecen en orden del registro más reciente (o de la consulta más reciente si no tienen tomas).
5. **Dado** el inicio, **Cuando** se ve la tarjeta del hijo, **Entonces** no cambia: no muestra medicamentos «en caso de».

---

### Historia de Usuario 4 - El OCR propone «en caso de» (Prioridad: P2)

La receta dice «MOTRIN SUSP. 5 ML EN CASO DE FIEBRE». Al leer la foto, la app propone ese medicamento como «En caso de» con la indicación «en caso de fiebre», sin frecuencia ni duración. El padre lo revisa y puede cambiarlo.

**Por qué esta prioridad**: el dueño lo vio al probar el OCR; sin esto, el OCR propone una frecuencia («cada 8 horas») a un medicamento que no tiene horario y el padre tiene que corregirlo.

**Prueba Independiente**: pasar por la lectura textos de receta con «en caso de», «si hay», «si presenta», «por razón necesaria», «PRN» y «SOS» y comprobar lo que propone.

**Escenarios de Aceptación**:

1. **Dado** una línea de receta con «en caso de …», «si hay …», «si presenta …», «por razón necesaria», «PRN» o «SOS», **Cuando** el OCR la lee, **Entonces** propone el medicamento como «En caso de» con la indicación copiada de la receta desde esa frase hasta el final de la línea (incluido un «cada 8 horas» si lo dice), y **no** propone frecuencia, duración ni primera toma.
2. **Dado** una línea sin esas frases, **Cuando** el OCR la lee, **Entonces** propone el medicamento con horario como hoy.
3. **Dado** lo propuesto por el OCR, **Cuando** el padre lo cambia a «Con horario», **Entonces** se respeta su cambio (lo propuesto nunca se guarda sin «Guardar»).

---

### Historia de Usuario 5 - Terminar de usarlo (Prioridad: P3)

Pasó la enfermedad. La mamá abre el Motrin y toca «Ya no se usa» (el «Finalizar» de la spec 016 con palabras para este caso). Deja de aparecer para registrar tomas; su lista queda en la consulta.

**Por qué esta prioridad**: sin esto, cada medicamento «en caso de» queda abierto para siempre y se acumulan en las listas; pero no estorba el uso diario.

**Prueba Independiente**: finalizar un medicamento «en caso de» con tomas registradas y comprobar que ya no ofrece «Registrar toma» y su lista sigue visible.

**Escenarios de Aceptación**:

1. **Dado** un medicamento «en caso de» activo, **Cuando** la dueña o un Tutor confirma «Ya no se usa», **Entonces** se guarda la fecha, el medicamento dice «Ya no se usa desde el 9 dic · 4 tomas registradas» y no ofrece «Registrar toma».
2. **Dado** un medicamento «en caso de» sin tomas registradas, **Cuando** se finaliza, **Entonces** se permite (a diferencia del medicamento con horario, aquí no hace falta una toma por delante).
3. **Dado** un medicamento finalizado, **Cuando** alguien intenta registrar una toma por otra vía, **Entonces** el servidor lo rechaza sin guardar.

---

### Casos Límite

- **Consulta «solo registro» (spec 024)**: puede llevar medicamentos «en caso de» con su indicación, como dato; no ofrece «Registrar toma» (igual que no tiene tomas).
- **Editar la consulta (spec 051)**: se puede corregir la indicación. El **tipo** (con horario / en caso de) **no se cambia** en un medicamento ya guardado: para corregirlo se quita el medicamento (solo si no tiene tomas marcadas ni registradas, 409 de siempre) y se agrega otro. Un medicamento «en caso de» con tomas registradas no se puede quitar.
- **Recorrer tratamiento (spec 020)**: no aplica; el botón no aparece.
- **Calendario (specs 019/022/023)**: el medicamento «en caso de» no ocupa número, color ni punto en el calendario; los medicamentos con horario conservan su orden y su color entre ellos.
- **Dos personas registran a la vez**: se guardan las dos (pueden ser dos tomas reales); la confirmación de US2-6 solo aparece si la otra ya estaba guardada cuando se abrió el diálogo.
- **Zona horaria**: la hora se registra en la zona del teléfono, como la bitácora (spec 082); se muestra en la hora local de quien la ve.
- **Sin conexión (spec 067)**: se ve el medicamento, «Última» y la lista que el teléfono ya vio; «Registrar toma» dice «Registrar una toma necesita conexión.» y no guarda nada.
- **Teléfono del hijo (spec 047)**: no ve los medicamentos «en caso de» ni registra tomas (solo ve sus tomas de hoy, que son programadas). Queda en el BACKLOG.
- **Plan vencido**: registrar, corregir, borrar y finalizar siguen funcionando (como marcar tomas: lo que ya se tiene nunca se bloquea).
- **Tope**: como máximo 500 tomas registradas por medicamento (contra abuso, no un límite de uso); pasado el tope se dice con palabras neutras.
- **Consultas propias del titular (spec 058)**: todo igual en `/yo`; un Tutor que ve las consultas compartidas puede registrar (nivel Mark), un Cuidador y el teléfono del hijo nunca.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

**Captura**

- **FR-001**: Cada medicamento de una consulta (de un hijo o propia) DEBE tener un tipo: «Con horario» (por omisión, lo de hoy) o «En caso de».
- **FR-002**: Un medicamento «en caso de» DEBE guardar su nombre y una **indicación** obligatoria de 1 a 200 caracteres, tal cual se escribió, y NO DEBE tener frecuencia, duración, primera toma ni tomas programadas; si llegan, el sistema las descarta.
- **FR-003**: El tipo de un medicamento NO DEBE cambiar después de guardarlo; la indicación sí se puede corregir al editar la consulta, por quien puede editarla (spec 051).
- **FR-004**: Todos los medicamentos guardados antes de esta funcionalidad DEBEN quedar como «Con horario», sin ningún cambio visible.

**Lo que no hace**

- **FR-005**: Un medicamento «en caso de» NO DEBE generar tomas, recordatorios, conteos de «Tomas de hoy», «sin registrar», progreso, días del calendario ni «Recorrer tratamiento», y NO DEBE contar para «Tratamiento activo».
- **FR-006**: El sistema NUNCA DEBE calcular ni mostrar a partir de las tomas registradas o de la indicación: cuándo se podría dar otra, intervalos, conteos contra un máximo, alertas, colores de advertencia ni sugerencias de darlo (Principio I). Una prueba de redacción lo vigila.

**Registrar tomas**

- **FR-007**: Quien puede marcar tomas de esa consulta (nivel Mark: la dueña, un Tutor, un Cuidador; en lo propio, la dueña y los Tutores que lo ven compartido) DEBE poder registrar una toma de un medicamento «en caso de» no finalizado, con fecha y hora (por omisión, ahora; editable) y una nota opcional de hasta 200 caracteres.
- **FR-008**: La hora de una toma registrada NO DEBE ser futura ni anterior al día de la consulta. Se acepta una tolerancia de reloj de 2 minutos hacia el futuro (`givenClockSlack`) por la diferencia entre el reloj del teléfono y el del servidor.
- **FR-009**: Cada toma registrada DEBE guardar quién la registró y mostrarse con su nombre de pila («por Ana»).
- **FR-010**: El autor de una toma registrada DEBE poder corregir su hora y su nota o borrarla; quien puede todo (la dueña, un Tutor de familia de pago) DEBE poder hacerlo con cualquiera; nadie más.
- **FR-011**: Si otra persona registró una toma del mismo medicamento menos de 10 minutos antes, la app DEBE pedir confirmación con palabras neutras antes de guardar.
- **FR-012**: El medicamento DEBE mostrar «Última: <día> <hora> · por <nombre>» (o «Aún no hay tomas registradas.») y la lista de tomas de la más reciente a la más antigua, agrupada por día.
- **FR-013**: Registrar, corregir, borrar y finalizar NO DEBEN depender del plan.
- **FR-014**: Un medicamento DEBE admitir como máximo 500 tomas registradas.

**Finalizar**

- **FR-015**: Quien puede finalizar un medicamento (spec 016) DEBE poder marcar un medicamento «en caso de» como «Ya no se usa», con confirmación neutral e irreversible, aunque no tenga tomas registradas; después no se registran tomas nuevas (corregir y borrar las existentes sigue igual).

**Dónde aparece**

- **FR-016**: El detalle de la consulta DEBE mostrar cada medicamento «en caso de» con la etiqueta «En caso de», su indicación, «Última», la lista y «Registrar toma».
- **FR-017**: El detalle del hijo y `/yo` DEBEN mostrar, después de «Hoy» y solo si hay alguno, un bloque «En caso de» con los medicamentos «en caso de» no finalizados de esa persona (indicación, «Última», «Registrar toma» y enlace a su consulta); la tarjeta del hijo del inicio NO DEBE cambiar. Un perfil compartido (`/personas/:id`) muestra el bloque a quien puede registrar.
- **FR-018**: El listado de consultas, el historial y la búsqueda (spec 031) DEBEN tratar al medicamento «en caso de» como cualquier medicamento (cuenta en «medicamentos», se encuentra por nombre).

**OCR**

- **FR-019**: La lectura de la receta DEBE proponer «En caso de» y su indicación cuando la línea del medicamento contenga «en caso de», «si hay», «si presenta», «por razón necesaria», «PRN» o «SOS» (sin distinguir mayúsculas ni acentos), y en ese caso NO DEBE proponer frecuencia ni duración. Lo propuesto se edita y solo se guarda con «Guardar».

**Datos y privacidad**

- **FR-020**: El PDF del historial (spec 050) DEBE incluir los medicamentos «en caso de» con su indicación y la lista de sus tomas registradas.
- **FR-021**: «Descargar todos mis datos» (spec 070) DEBE incluir el tipo, la indicación y las tomas registradas; la purga de la cuenta DEBE borrarlos; la unión de hijos (spec 074) DEBE moverlos con su consulta, conservando autores.
- **FR-022**: La indicación y las notas NO DEBEN viajar en direcciones ni escribirse en el registro de errores.
- **FR-023**: Sin conexión, el medicamento y sus tomas registradas DEBEN verse con lo último que el teléfono vio, y registrar DEBE decir que necesita conexión.
- **FR-024**: Las tomas registradas NO DEBEN aparecer en la bitácora de enfermedad (spec 082) ni la bitácora en el medicamento: son registros separados.
- **FR-025**: Para la regla del plan gratuito (spec 030), un medicamento «en caso de» NO DEBE contar como tratamiento activo: una consulta cuyos medicamentos son todos «en caso de» se guarda aunque haya otro tratamiento activo, y no impide guardar la siguiente. Una consulta que mezcla los dos tipos sigue la regla por su medicamento con horario.

### Entidades Clave

- **Medicamento** (existente): gana el **tipo** (con horario / en caso de) y la **indicación**; uno «en caso de» no tiene frecuencia, duración, primera toma ni tomas programadas, y conserva su fecha de «Ya no se usa».
- **Toma registrada** (nueva): pertenece a un medicamento «en caso de»; fecha y hora en que se dio, nota opcional, quién la registró y cuándo se corrigió por última vez. No es una toma programada: no tiene estados (pendiente, sin registrar, cancelada).

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Un padre guarda una consulta con un medicamento «en caso de» sin escribir ninguna frecuencia, duración ni hora de inicio inventada.
- **SC-002**: Ningún medicamento «en caso de» produce un aviso, una toma programada, una «sin registrar» o un día de calendario (0 en las pruebas de punta a punta).
- **SC-003**: Registrar una toma desde el detalle de la consulta toma 2 toques o menos (abrir «Registrar toma», «Guardar») y menos de 10 segundos.
- **SC-004**: La otra persona de la familia ve la toma registrada con su hora y su autor la siguiente vez que abre o actualiza la pantalla.
- **SC-005**: En las recetas de prueba con «en caso de», «si hay», «PRN» o «SOS», el OCR propone el tipo «En caso de» en todas y no propone frecuencia en ninguna.
- **SC-006**: La prueba de redacción no encuentra en las pantallas de esta funcionalidad ninguna frase de intervalo, límite o consejo («próxima», «ya puedes», «máximo», «faltan»).

## Supuestos

- El medicamento sigue siendo parte de una consulta: un medicamento «en caso de» sin consulta (el botiquín, spec 062) queda fuera.
- La dosis («5 ml») va en el nombre o en la indicación, como hoy; la toma registrada no pide cantidad (la nota sirve para «medio sobre»).
- Lo que el médico escribió como intervalo («cada 8 horas si hay fiebre») se guarda dentro de la indicación como texto; la app no lo separa ni lo usa.
- Un medicamento «en caso de» no se recorre, no tiene progreso ni porcentaje y su «Ya no se usa» reutiliza la fecha de fin de la spec 016.
- El nivel de acceso es el de marcar tomas (spec 032): quien marca tomas de esa consulta registra; quien puede todo corrige lo de otros.
- La etiqueta «En caso de» es neutra (sin color de estado), como «Solo registro».
- Sin mock: se construye con el sistema visual (`design-tokens.md`), en los dos diseños (390 y 1280 px).
- Fuera de esta spec (BACKLOG): el teléfono del hijo registrando tomas «en caso de»; avisos de cualquier tipo para estos medicamentos; mostrar las tomas registradas en el calendario o en la bitácora de enfermedad; el bloque «En caso de» en la tarjeta del hijo del inicio.
