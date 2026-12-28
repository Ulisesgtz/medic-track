# Especificación de Funcionalidad: Aceptar los Términos y el Aviso de privacidad

**Rama de la Funcionalidad**: `feature/111-aceptacion-documentos-legales`

**Creado**: 2026-12-28

**Estado**: Borrador. El dueño respondió sus dos preguntas (2026-12-28); la Pregunta 3 sigue abierta para el abogado

**Entrada**: Descripción del usuario: "La app enlaza y pide aceptar los Términos y el Aviso de privacidad, con
consentimiento expreso para datos de salud, y guarda qué versión se aceptó y cuándo."

## Contexto

Los borradores de `legal/` prometen una aceptación que la app no pide. Desde el 2026-12-28 lo señalan ellos mismos entre
corchetes («Pendiente en la app»), y esos puntos no se publican hasta que la app lo haga:

| Lo que dicen los documentos | Lo que hace la app hoy (2026-12-28) |
|---|---|
| Al crear la cuenta se aceptan los Términos y el Aviso (Términos §1) | Ninguna pantalla los menciona ni los enlaza |
| Se pide consentimiento expreso para los datos de salud antes de tratarlos, al crear la cuenta (Aviso §4) | No se pide |
| Se registra qué versión del Aviso se aceptó y cuándo (Aviso §4) | No. «Antes de empezar» solo guarda que se leyó su propio texto |
| La persona es mayor de edad y tiene facultad sobre los menores (Términos §3, Aviso §2) | No se declara |
| Los cambios se muestran en la app y, si son importantes, se vuelven a aceptar (Aviso §10, Términos §12) | No existe |

Además, el registro web dice «Al crear la cuenta aceptas que los datos se guardan para tu uso personal. No se comparten con
terceros.», que no corresponde a los documentos: hay encargados del servicio y liga para el médico. El registro en
teléfono no dice nada.

La app aún no está en producción y los documentos no han pasado por el abogado, así que las cuentas que existen son de
prueba. Esta spec debe quedar lista antes de la primera cuenta real.

**Términos.** *Documentos*: los Términos y condiciones y el Aviso de privacidad. *Aceptación*: aceptar los documentos,
dar el consentimiento de salud y hacer las declaraciones; siempre las tres cosas. *Evidencia*: lo que queda guardado de
una aceptación. *Cambio importante*: el que obliga a aceptar de nuevo; lo decide el dueño al publicar la versión.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Aceptar al crear la cuenta (Prioridad: P1)

Una mamá crea su cuenta. Antes de terminar puede leer los documentos, los acepta, consiente por separado que se guarden
datos de salud y declara que es mayor de edad y que puede registrar a sus hijos. Queda guardado qué aceptó y cuándo.

**Por qué esta prioridad**: sin esto la app guarda datos de salud de menores sin el consentimiento que promete pedir. No
se puede lanzar sin ella, y sola ya cumple con toda cuenta nueva.

**Prueba Independiente**: crear una cuenta por cada camino (correo, Google, invitación a una familia), en teléfono y en
web, y comprobar que sin aceptar no se crea y que al aceptar queda la evidencia.

**Escenarios de Aceptación**:

1. **Dado** el registro con correo, **Cuando** se abre, **Entonces** se ven los enlaces a los dos documentos y las casillas
   de aceptación, todas sin marcar.
2. **Dado** el formulario completo con una casilla sin marcar, **Cuando** se toca «Crear cuenta», **Entonces** no se crea
   nada, tampoco el usuario de inicio de sesión, y se señala qué casilla falta.
3. **Dadas** todas las casillas marcadas, **Cuando** se crea la cuenta, **Entonces** queda la evidencia con la versión de
   cada texto y la fecha, y no se vuelve a pedir la aceptación al entrar.
4. **Dada** una persona que llega con Google por primera vez, desde el registro o desde «Iniciar sesión», **Cuando** está en
   «Ya casi terminas», **Entonces** ve las mismas casillas y no puede crear la cuenta sin marcarlas.
5. **Dada** una persona invitada a una familia que aún no tiene cuenta, **Cuando** escribe su nombre para crearla,
   **Entonces** se le pide la misma aceptación antes de crear la cuenta y de aceptar la invitación.
6. **Dado** un formulario a medio llenar, **Cuando** se abre un documento y se regresa, **Entonces** lo escrito y lo marcado
   sigue ahí.
7. **Dado** el registro web, **Cuando** se abre, **Entonces** ya no aparece la frase «No se comparten con terceros».

---

### Historia de Usuario 2 - Leer los documentos cuando quiera (Prioridad: P2)

Un papá quiere revisar qué aceptó. Entra a «Mi cuenta», abre los Términos o el Aviso y ve la fecha en que los aceptó.

**Por qué esta prioridad**: los documentos deben poder consultarse siempre, y es la pantalla donde se explica cómo retirar
el consentimiento. No impide crear cuentas, por eso va después.

**Prueba Independiente**: con una cuenta que ya aceptó, abrir los dos documentos desde «Mi cuenta» en teléfono y en web, y
comparar versión y fecha con la evidencia.

**Escenarios de Aceptación**:

1. **Dada** una cuenta en cualquier plan, **Cuando** abre «Mi cuenta», **Entonces** ve los enlaces a los dos documentos y la
   fecha en que los aceptó.
2. **Dada** esa misma pantalla, **Cuando** busca cómo retirar su consentimiento, **Entonces** encuentra las dos formas que
   dice el Aviso: eliminar la cuenta o escribir al correo de privacidad.
3. **Dada** una persona sin sesión en el registro o en «Iniciar sesión», **Cuando** quiere leer los documentos, **Entonces**
   puede abrirlos sin tener cuenta.
4. **Dada** una cuenta que descarga todos sus datos, **Cuando** abre el archivo, **Entonces** incluye sus aceptaciones con
   versión y fecha.

---

### Historia de Usuario 3 - Aceptar de nuevo cuando algo importante cambia (Prioridad: P3)

El dueño publica una versión nueva del Aviso con un cambio importante. La próxima vez que cada persona abre la app, ve qué
cambió y la acepta. Lo mismo ven las cuentas creadas antes de esta función.

**Por qué esta prioridad**: hace falta la primera vez que un documento cambie, no el día del lanzamiento. Las únicas
cuentas anteriores son de prueba.

**Prueba Independiente**: con una cuenta que aceptó la versión anterior y otra que nunca aceptó, publicar una versión
importante y otra que no lo es, y ver qué se le pide a cada una.

**Escenarios de Aceptación**:

1. **Dada** una cuenta que aceptó la versión anterior, **Cuando** hay una versión con un cambio importante, **Entonces** al
   abrir la app ve un resumen de lo que cambió, los enlaces a los documentos y las casillas sin marcar.
2. **Dada** una cuenta creada antes de esta función, **Cuando** entra, **Entonces** se le pide la aceptación completa, no
   un resumen de cambios.
3. **Dado** un cambio que no es importante, **Cuando** la persona entra, **Entonces** ve un aviso que se puede cerrar, con el
   enlace al documento, y nada le impide seguir.
4. **Dada** una persona que ya aceptó en su teléfono, **Cuando** abre la app en su computadora, **Entonces** no se le pide
   otra vez.
5. **Dada** una persona que no quiere aceptar, **Cuando** ve la solicitud, **Entonces** desde ahí puede descargar todos sus
   datos, cancelar su suscripción si tiene una que se renueva, eliminar su cuenta o cerrar sesión.
6. **Dada** una aceptación nueva, **Cuando** se guarda, **Entonces** la evidencia de la anterior sigue intacta.

### Casos Límite

**Sin conexión**

- **Aceptación pendiente y sin conexión**: no se muestra la solicitud, porque no se podría guardar; se ve lo último guardado
  en modo de solo lectura, como hoy (spec 067). Aparece al volver la conexión.
- **La conexión se cae al aceptar**: no se da por aceptado; se avisa, las casillas siguen marcadas y se puede reintentar.
  Nunca se guarda en el teléfono para enviarlo después.
- **Crear cuenta sin conexión**: sigue sin ser posible, como hoy.

**Familia e invitados**

- **Persona invitada que ya tiene cuenta y ya aceptó**: no se le pide nada nuevo por entrar a una familia.
- **Cuidador que nunca registra hijos propios**: acepta igual, porque ve datos de salud y marca tomas. Su declaración de facultad
  solo se refiere a los menores que él registre.
- **La dueña de la familia tiene la aceptación pendiente**: la solicitud es de cada persona; los demás siguen usando la app.
- **Invitación que vence mientras la persona lee**: la cuenta se crea con su aceptación y se le dice que la liga ya no
  sirve, como hoy.

**Teléfono del hijo y médico (sin cuenta)**

- **Teléfono del hijo**: nunca se le pide aceptar nada ni declarar su edad. Ese acceso lo cubre la aceptación del padre o
  tutor que lo dio.
- **El padre tiene la aceptación pendiente**: el hijo sigue viendo y marcando sus tomas, y la liga del médico sigue abriendo.
- **Médico que abre una liga**: no se le pide aceptar; la liga la creó quien ya aceptó.

**Con la aceptación pendiente**

- **Llega un recordatorio y se toca «Tomada»**: funciona, igual que la pantalla que abre el aviso.
- **Cancelar la suscripción desde la solicitud**: funciona igual que en «Planes»: no se vuelve a cobrar y el plan sigue hasta
  el fin de lo pagado, también para la familia. No cuenta como aceptación: la solicitud sigue ahí.
- **Quien no tiene una suscripción que se renueva** (plan gratis, plan de la familia, ya cancelada): no ve el botón.
- **Mercado Pago no responde al cancelar**: se avisa, no cambia nada y se puede reintentar.
- **Cerrar sesión desde la solicitud**: ese dispositivo deja de recibir recordatorios, como hoy.
- **La versión nueva se publica mientras alguien escribe una consulta**: la solicitud aparece encima y, al aceptar, lo
  escrito sigue ahí.

**Versiones y sesiones**

- **Se publica una versión importante mientras alguien llena el registro**: no se crea la cuenta con la versión vieja; se
  avisa, se pide aceptar la nueva y no se pierde lo escrito.
- **Dos versiones seguidas sin entrar, la primera importante y la segunda no**: se pide aceptar la vigente, una sola vez.
- **Cambian los dos documentos a la vez**: una sola solicitud, no dos.
- **Doble toque o dos dispositivos al mismo tiempo**: queda una aceptación, con la primera fecha.
- **Se abandona «Ya casi terminas»**: no hay cuenta ni evidencia; al volver a entrar se pide todo de nuevo.
- **App instalada con una versión vieja que no conoce las casillas**: no puede crear una cuenta sin aceptación; se le pide
  actualizar.
- **La solicitud y «Antes de empezar» pendientes a la vez**: primero la aceptación y después «Antes de empezar»; nunca una
  encima de la otra.
- **Cuenta en pausa por eliminación**: no se le pide aceptar; si cancela la eliminación, se le pide lo pendiente.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

**Qué se acepta**

- **FR-001**: La app DEBE pedir tres cosas por separado, cada una con su casilla: (a) aceptar los Términos y el Aviso de
  privacidad; (b) consentir expresamente el tratamiento de datos de salud propios y de los menores que registre; (c)
  declarar que es mayor de edad y que tiene la facultad para registrar a esos menores.
- **FR-002**: Las casillas DEBEN empezar sin marcar, y ninguna acción (crear la cuenta, seguir navegando, entrar con
  Google) DEBE contar como aceptación por sí sola.
- **FR-003**: Junto a la casilla (a) DEBE haber un enlace a cada documento.
- **FR-004**: La app NO DEBE pedir fecha de nacimiento, identificación ni comprobantes de la persona; basta su declaración.
- **FR-005**: Los textos NO DEBEN interpretar datos de salud ni prometer algo distinto a los documentos. La frase del
  registro web «No se comparten con terceros» DEBE desaparecer.

**Al crear la cuenta**

- **FR-006**: La aceptación DEBE pedirse en los tres caminos que crean una cuenta (registro con correo, «Ya casi terminas»
  tras Google y persona invitada sin cuenta), en teléfono y en web.
- **FR-007**: Ninguna cuenta DEBE poder crearse sin su aceptación vigente, aunque la petición no venga de las pantallas de
  la app. La cuenta y su evidencia DEBEN guardarse juntas: o quedan las dos o ninguna.
- **FR-008**: En el registro con correo, la aceptación DEBE validarse antes de crear el usuario de inicio de sesión. Con
  Google, la pantalla donde se elige Google DEBE mostrar los enlaces a los documentos, y la aceptación se pide al volver.
- **FR-009**: Si falta una casilla, la app DEBE decir cuál y llevar ahí el foco, sin borrar lo escrito.

**Leer los documentos**

- **FR-010**: Los dos documentos DEBEN poder abrirse en cualquier momento: con sesión desde «Mi cuenta», y sin sesión desde
  el registro y el inicio de sesión. También DEBEN poder leerse desde la solicitud de aceptación.
- **FR-011**: Los documentos DEBEN leerse dentro de la app, con el mismo texto que publica el sitio. Abrirlos NO DEBE perder
  lo escrito en un formulario.
- **FR-012**: El texto que la persona puede leer al aceptar DEBE ser el mismo que identifica la versión guardada, y cada
  documento DEBE mostrar su versión o fecha.
- **FR-013**: «Mi cuenta» DEBE mostrar cuándo se aceptaron los documentos y cómo retirar el consentimiento.

**Evidencia**

- **FR-014**: De cada aceptación DEBE guardarse: la cuenta, la versión de cada documento, la versión del texto de las
  casillas (consentimiento y declaraciones), y la fecha y hora del servicio, no la del teléfono.
- **FR-015**: La evidencia NO DEBE modificarse ni reemplazarse: una aceptación nueva se agrega a las anteriores. Repetir la
  misma versión conserva la primera fecha.
- **FR-016**: El texto completo de cada versión que alguien haya aceptado DEBE conservarse, para poder demostrar qué decía.
- **FR-017**: Por omisión NO DEBEN guardarse la dirección IP ni datos del navegador (mismo criterio de la spec 010), salvo
  que el abogado los pida.
- **FR-018**: Solo la propia persona, con su sesión, DEBE poder registrar su aceptación; nadie acepta por otra cuenta.
- **FR-019**: «Descargar todos mis datos» DEBE incluir las aceptaciones de la cuenta.
- **FR-020**: Al borrarse la cuenta, la evidencia [NEEDS CLARIFICATION: ¿se borra con la cuenta o se conserva, qué parte y
  cuánto tiempo? Lo decide el abogado; ver la Pregunta 3].

**Cuando un documento cambia**

- **FR-021**: Al publicar una versión, el dueño DEBE poder decir si el cambio es importante y escribir un resumen en lenguaje
  sencillo de lo que cambió.
- **FR-022**: Una cuenta DEBE tener la aceptación pendiente si nunca aceptó o si su última aceptación es anterior al último
  cambio importante de los documentos o del texto de las casillas. Siempre acepta la versión vigente.
- **FR-023**: Con la aceptación pendiente, al abrir la app con conexión la solicitud DEBE aparecer antes que cualquier otra
  ventana, con las mismas casillas del registro.
- **FR-024**: Mientras la aceptación esté pendiente, la persona NO DEBE poder usar la app: ni ver ni registrar. Desde la
  solicitud DEBE poder leer los documentos, descargar sus datos, cancelar la renovación de su suscripción, eliminar su cuenta
  y cerrar sesión (Principio II: los datos no se secuestran; Términos §5: se cancela desde la app o desde Mercado
  Pago). La regla la aplica el servicio, no solo la pantalla.
- **FR-029**: Una aceptación pendiente NO DEBE detener los recordatorios ya activados, el teléfono del hijo, el acceso de las
  demás personas de la familia ni las ligas para el médico.
- **FR-025**: Un cambio que no es importante DEBE mostrarse una vez como aviso que se puede cerrar, sin pedir aceptación.

**Relación con lo que existe**

- **FR-026**: «Antes de empezar» DEBE seguir siendo un aviso aparte, con su propio «Entendido»: explica qué hace la app y no
  sustituye la aceptación. Un «Entendido» ya guardado NO DEBE contar como consentimiento.
- **FR-027**: Producción NO DEBE pedir aceptar documentos en borrador: mientras falte la revisión del abogado o queden
  corchetes sin llenar, la versión de producción no debe poder publicarse (mismo criterio que ya usa el sitio público).
  En el ambiente de pruebas sí se muestran, marcados como borrador.

**Accesibilidad y diseño**

- **FR-028**: Casillas, enlaces, errores y solicitud DEBEN poder usarse con teclado, lector de pantalla y letra al 200 %, en
  tema claro y oscuro. Teléfono y web (≥ 900 px) tienen cada uno su diseño.

### Entidades Clave

- **Versión de un documento**: qué documento es (Términos o Aviso), su identificador, su fecha de publicación, su texto
  completo, si el cambio es importante y el resumen de lo que cambió.
- **Texto de las casillas**: la redacción del consentimiento de salud y de las declaraciones, con su propia versión.
- **Aceptación**: quién aceptó, qué versiones y cuándo. Una cuenta tiene una por cada vez que aceptó.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: El 100 % de las cuentas creadas desde que se publique tiene evidencia con la versión de cada texto y la fecha,
  por cualquiera de los tres caminos y en los dos diseños.
- **SC-002**: 0 cuentas se pueden crear sin aceptación, incluso saltándose las pantallas.
- **SC-003**: Marcar la aceptación agrega menos de 30 segundos al registro de quien no abre los documentos.
- **SC-004**: Desde «Mi cuenta» se llega al texto de cualquiera de los dos documentos con un toque.
- **SC-005**: Dada una cuenta y una fecha, se puede mostrar el texto exacto que estaba aceptado ese día en menos de 5
  minutos.
- **SC-006**: Tras publicar un cambio importante, el 100 % de las cuentas ve la solicitud la siguiente vez que abre la app
  con conexión, y ninguna vuelve a verla después de aceptar.
- **SC-007**: Las pantallas nuevas o cambiadas pasan la revisión automática de accesibilidad en claro y en oscuro.
- **SC-008**: 0 frases de la app contradicen los documentos en quién puede ver los datos o con quién se comparten.

## Fuera de alcance

- Corregir el texto de `legal/`: se hace aparte.
- Decidir cuestiones legales: van en «Preguntas para el abogado».
- Verificar la edad o la patria potestad con documentos.
- Consentimientos opcionales (comunicados, estadísticas): el Aviso dice que hoy no hay finalidades secundarias.
- Retirar solo el consentimiento de salud y conservar la cuenta: sin esos datos no hay servicio; se retira eliminando la
  cuenta o por correo.
- Una pantalla para que el dueño consulte aceptaciones o publique versiones.
- Avisar por correo de los cambios: los documentos solo prometen el sitio y la app.
- Pedir aceptación en el teléfono del hijo o en la vista del médico.
- Cambiar el texto de «Antes de empezar».

## Supuestos

- La casilla (c) junta edad y facultad en una sola frase, que sirve también para quien no registra menores («y, si registro
  a un menor, tengo la facultad para hacerlo»). La redacción final la da el abogado.
- Aceptar una versión nueva es de cada persona, no de la familia.
- La aceptación anterior sigue siendo válida como evidencia de lo que se aceptó entonces, aunque haya una pendiente.
- El sitio publicará los documentos en `/aviso-de-privacidad` y `/terminos` (comprobado en `site/src/pages.ts`); el dominio
  se conecta hasta el día del lanzamiento.
- Las cuentas de prueba verán la solicitud como cualquier cuenta anterior; no se les inventa una aceptación.
- La Historia 1 se puede entregar sola; la 2 y la 3 se entregan y se prueban por separado, en orden.
- Hace falta un diseño de teléfono y otro de web para las casillas y para la solicitud. Si no hay mock, se sigue el sistema
  visual (spec 005) y el dueño lo aprueba en el plan.
- **Dependencias**: textos finales de `legal/` revisados por el abogado, respuesta a la Pregunta 3 antes de producción, y
  las specs 008 (cuentas), 010 («Antes de empezar»), 032 (familia), 045 (suscripción), 047 (teléfono del hijo), 067
  (sin conexión) y 070 (eliminar la cuenta y descargar datos).

## Preguntas para el dueño

### Pregunta 1: ¿Qué puede hacer alguien con la aceptación pendiente? — Respondida (2026-12-28)

**No usa la app hasta aceptar** (FR-024). Puede leer los documentos, descargar sus datos, cancelar su suscripción
(agregado por el dueño el mismo día), eliminar su cuenta o cerrar sesión; lo demás sigue funcionando (FR-029). Se descartó
dejar ver y marcar tomas, porque seguiría usando datos de salud sin aceptar, y dar unos días de plazo, porque agrega algo más
que explicar y vigilar.

### Pregunta 2: ¿Dónde se leen los documentos? — Respondida (2026-12-28)

**Dentro de la app, con el mismo texto que publica el sitio** (FR-011). Se descartó abrir el sitio en otra pestaña: depende
de que esté publicado con la misma versión y saca a la persona de la app instalada.

## Preguntas para el abogado

Ninguna se decide aquí. La 3 cambia lo que se construye y hace falta antes de producción; las demás pueden cambiar textos
o datos guardados.

### Pregunta 3: ¿Qué pasa con la evidencia al borrar la cuenta? (FR-020)

Hoy, 30 días después de pedir la eliminación, se borra todo, incluidos los «Entendido» guardados, y el Aviso §7 promete que
la cuenta «se borra por completo» y que solo queda constancia de que se cumplió: un identificador interno y las fechas. Sin
la evidencia no se podría demostrar que hubo consentimiento si alguien reclama después. El borrador del Aviso ya le hace esta
misma pregunta al abogado.

| Opción | Respuesta | Implicaciones |
|---|---|---|
| A | Se borra con la cuenta | Cumple lo que hoy promete el Aviso; no queda prueba |
| B | Se conserva lo mínimo por un plazo fijo y luego se borra | Queda prueba. El abogado define qué dato identifica a la persona, el plazo y el fundamento, y hay que decirlo en el Aviso y en «Eliminar mi cuenta» |
| C | Se conserva sin nada que identifique a la persona | No contradice tanto la promesa, pero difícilmente prueba quién aceptó |

### Otras preguntas

4. ¿Una casilla marcada con la sesión iniciada basta como consentimiento expreso para datos de salud, o la ley vigente pide
   que sea «por escrito» con algún otro mecanismo?
5. ¿Está bien juntar los Términos y el Aviso en una casilla, y la mayoría de edad y la facultad en otra?
6. Con Google, y al escribir el correo en el registro, el proveedor de inicio de sesión recibe nombre y correo. ¿Basta con
   los enlaces a la vista antes de ese paso?
7. ¿Basta el consentimiento de uno de los padres? ¿Y cuando un Cuidador marca tomas de un menor que registró otra persona?
8. ¿Hay que guardar algo más como evidencia (por ejemplo, la dirección IP)?
9. ¿Hace falta un aviso sencillo para el menor en su propio teléfono?
10. ¿Qué cambios de los documentos obligan legalmente a pedir de nuevo el consentimiento?
