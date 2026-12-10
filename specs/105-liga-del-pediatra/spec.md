# Especificación de Funcionalidad: Liga de solo lectura para el pediatra

**Rama de la Funcionalidad**: `feature/105-liga-del-pediatra`

**Creado**: 2026-12-09

**Estado**: Borrador

**Entrada**: Descripción del usuario: "Liga de solo lectura para el pediatra (extra del plan de pago, BACKLOG «Qué incluye el
plan de pago», «Otras ideas»). Un Tutor de una familia con plan de pago genera, para UN hijo, una liga temporal y revocable
que un médico abre en su navegador SIN cuenta ni app y ve, en solo lectura, el historial médico del niño: consultas (fecha,
doctor, síntomas, notas, medicamentos y tratamiento), ficha permanente (alergias, tipo de sangre, padecimientos, pediatra de
cabecera), cartilla de vacunación y medidas de crecimiento. Al crearla el padre elige qué secciones viajan (por omisión todas
menos las fotos) y la vigencia (p. ej. 24 h, 7 días o 30 días; nunca indefinida); ve sus ligas activas, cuándo vencen y
cuándo se abrieron por última vez, y puede revocarlas al momento. La liga lleva solo un token aleatorio largo (ningún dato
de salud en la URL); no se indexa; con límite de peticiones. La vista del médico solo registra, nunca interpreta (Principio
I). Si la familia baja a gratis, las ligas dejan de abrir (sin borrar datos). Fotos de recetas y documentos cifrados (specs
084/103) quedan fuera de esta entrega. Se solapa con el futuro Plan Consultorio B2B2C: esta entrega es solo del lado del
padre, sin cuenta de médico. Diseño web y móvil separados, sistema visual porque no hay mock. Actualizar el aviso de
privacidad."

## Contexto

- **Hoy**, para llevarle el historial al pediatra, la familia tiene el **PDF del historial** (spec 050): se arma en el
  teléfono y se manda o se imprime. Una vez enviado, ya no se puede retirar ni se actualiza.
- **La liga del pediatra** es la otra mitad: el médico la abre en su computadora del consultorio, ve los datos **al día**
  mientras la liga esté vigente, y la familia la puede **cortar cuando quiera**. El médico no crea cuenta ni instala nada.
- **Ya existe un mecanismo parecido**: el acceso del hijo en su teléfono (spec 047) usa una liga con un valor aleatorio,
  se revisa contra el servidor en cada petición y se quita al instante. Esta spec sigue esa misma idea para un lector
  externo.
- **Lo que no cambia**: la app **registra y nunca interpreta** (Principio I). La vista del médico muestra lo que la
  familia anotó, tal cual: sin alertas, sin colores de «alto/bajo», sin comparaciones ni resúmenes que opinen.
- **Plan Consultorio (futuro, B2B2C)**: esta entrega **no** crea cuentas de médico, ni directorio de pacientes del lado
  del médico, ni co-marca. Es solo una liga que la familia da.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Dar una liga al pediatra y que la abra (Prioridad: P1)

Ana va a consulta con Mateo mañana. En el detalle de Mateo entra a «Liga para el médico», toca «Crear liga», deja las
secciones como vienen (consultas, ficha, cartilla y crecimiento), elige «7 días» y la crea. La app le muestra la liga con
«Copiar» y «Compartir». Ana se la manda por WhatsApp al consultorio. La doctora la abre en su computadora, sin iniciar
sesión, y ve el nombre de Mateo, su edad, su ficha, sus consultas con sus medicamentos, su cartilla y sus medidas.

**Por qué esta prioridad**: es el valor completo de la funcionalidad: el médico ve el historial al día sin cuenta.

**Prueba Independiente**: con una cuenta del plan completo, crear una liga para un hijo con datos en las cuatro secciones;
abrirla en un navegador sin sesión y comprobar que se ven exactamente los datos registrados, y nada más.

**Escenarios de Aceptación**:

1. **Dado** que Ana es Tutora de Mateo con el plan completo, **Cuando** crea una liga con las secciones por omisión y
   vigencia de 7 días, **Entonces** la app le muestra la liga, la fecha y hora en que vence, y los botones «Copiar» y
   «Compartir».
2. **Dado** una liga vigente, **Cuando** alguien la abre en un navegador sin sesión de PediTrack, **Entonces** ve, en solo
   lectura, el nombre y la fecha de nacimiento de Mateo, la fecha de la liga y las secciones elegidas, con los datos tal
   como la familia los registró.
3. **Dado** que la liga incluye consultas, **Cuando** el médico las ve, **Entonces** cada consulta muestra su fecha, el
   doctor, los síntomas, las notas, los medicamentos con su indicación tal cual se recetó y si el tratamiento se finalizó,
   la más reciente primero.
4. **Dado** que la vista del médico está abierta, **Cuando** se revisa su contenido, **Entonces** no hay botones para
   editar, marcar tomas, ver la familia, los planes ni ninguna otra parte de la cuenta, y ningún texto, color o ícono
   interpreta un dato (sin «alto», «bajo», «atrasada», «normal» ni comparaciones).
5. **Dado** que la familia registra una consulta nueva mientras la liga está vigente, **Cuando** el médico recarga la
   página, **Entonces** la consulta nueva aparece.

---

### Historia de Usuario 2 - Ver mis ligas y cortarlas (Prioridad: P1)

Después de la consulta, Ana entra a «Liga para el médico» de Mateo y ve su liga: para quién la anotó («Dra. López»), cuándo
vence y que se abrió por última vez ayer a las 17:40. Toca «Cortar liga», confirma, y la liga deja de abrir al instante.

**Por qué esta prioridad**: sin poder ver y cortar la liga, dar acceso a un tercero no es seguro. Es parte del mínimo.

**Prueba Independiente**: crear una liga, abrirla una vez, comprobar que la lista muestra la última apertura; cortarla y
comprobar que al recargar la página del médico ya no se ven datos.

**Escenarios de Aceptación**:

1. **Dado** que Mateo tiene ligas vigentes, **Cuando** Ana abre «Liga para el médico», **Entonces** ve cada liga con su
   nota (si la puso), las secciones que incluye, cuándo se creó, cuándo vence, quién de la familia la creó y cuándo se
   abrió por última vez («Aún no se abre» si nunca).
2. **Dado** una liga vigente, **Cuando** Ana la corta y confirma, **Entonces** la siguiente petición con esa liga ya no
   devuelve datos y el médico ve «Esta liga ya no está disponible», sin decir por qué ni de quién era.
3. **Dado** una liga cortada o vencida, **Cuando** Ana mira la lista, **Entonces** la liga aparece aparte, en «Anteriores»,
   con la fecha en que se cortó o venció, y no se puede volver a activar (se crea una nueva).
4. **Dado** que Luis es el otro Tutor de Mateo, **Cuando** abre «Liga para el médico», **Entonces** ve también las ligas que
   creó Ana y puede cortarlas.

---

### Historia de Usuario 3 - Elegir qué ve el médico y por cuánto tiempo (Prioridad: P2)

Ana va con un dermatólogo que no necesita la cartilla ni las medidas. Al crear la liga quita «Cartilla de vacunación» y
«Crecimiento», elige «24 horas» y anota «Dermatólogo». El dermatólogo solo ve la ficha y las consultas.

**Por qué esta prioridad**: da control fino a la familia sobre lo que viaja; las secciones por omisión ya cubren el caso
común.

**Prueba Independiente**: crear una liga con solo dos secciones y abrirla; las otras secciones no aparecen ni como título
vacío, y sus datos no viajan en ninguna respuesta.

**Escenarios de Aceptación**:

1. **Dado** el formulario de la liga, **Cuando** Ana lo abre, **Entonces** ve las secciones «Consultas», «Ficha»,
   «Cartilla de vacunación» y «Crecimiento» marcadas, y las vigencias «24 horas», «7 días» y «30 días», con «7 días»
   elegida.
2. **Dado** que Ana desmarca todas las secciones, **Cuando** intenta crear la liga, **Entonces** la app le pide elegir al
   menos una y no crea nada.
3. **Dado** una liga con solo «Ficha» y «Consultas», **Cuando** el médico la abre, **Entonces** la página no muestra la
   cartilla ni el crecimiento, y el servidor no los entrega.
4. **Dado** una liga creada, **Cuando** Ana quiere cambiar sus secciones o su vigencia, **Entonces** la app le indica cortar
   esta liga y crear otra (una liga no se edita).

---

### Historia de Usuario 4 - Lo que pasa cuando el plan termina (Prioridad: P3)

La suscripción de la familia de Ana vence y la cuenta vuelve al plan gratuito. Las ligas que tenía dejan de abrir. Ana sigue
viendo su lista de ligas y puede cortarlas, pero no puede crear nuevas; la app le muestra el aviso de planes.

**Por qué esta prioridad**: protege la regla de plan del lado del servidor; es un caso de borde poco frecuente.

**Prueba Independiente**: con una cuenta del plan completo crear una liga, cambiar la cuenta a gratuita, comprobar que la
liga no abre y que crear otra devuelve el aviso de planes; volver a pago y comprobar que la liga vuelve a abrir si no ha
vencido.

**Escenarios de Aceptación**:

1. **Dado** una familia en el plan gratuito, **Cuando** un Tutor intenta crear una liga, **Entonces** el servidor la
   rechaza con el aviso de planes y no crea nada.
2. **Dado** una liga vigente de una familia que baja a gratis, **Cuando** el médico la abre, **Entonces** ve «Esta liga ya
   no está disponible», y no se borra ningún dato de la familia.
3. **Dado** esa misma familia, **Cuando** vuelve al plan completo antes de que la liga venza, **Entonces** la liga vuelve a
   abrir hasta su vencimiento original (la vigencia no se alarga).

---

### Casos Límite

- **Liga vencida**: después de la fecha y hora de vencimiento la liga no abre, aunque nadie la haya cortado; se muestra el
  mismo mensaje neutro que una liga cortada o que no existe (no se distingue cuál de los tres casos es).
- **Liga inventada o mal copiada**: mismo mensaje neutro; muchos intentos seguidos desde el mismo origen se frenan.
- **El hijo se elimina, se une con otro (spec 074) o la cuenta entra en eliminación (spec 070)**: todas sus ligas dejan de
  abrir al momento.
- **Un Cuidador o el acceso del Hijo**: no ven «Liga para el médico» y el servidor les niega crear, listar o cortar ligas.
- **Un Tutor que sale de la familia**: las ligas que creó siguen vigentes (son de la familia, no de la persona) y los demás
  Tutores las ven y pueden cortarlas.
- **Una consulta del titular (spec 058)**: nunca aparece en la liga de un hijo.
- **Secciones sin datos**: una sección elegida sin registros se muestra con su título y «Sin registros» (sin texto que
  sugiera que falta algo).
- **Fotos y documentos**: la vista del médico no muestra fotos de recetas, de la cartilla ni documentos de la spec 103; si
  una consulta tiene foto, no se indica nada al médico (esta entrega no comparte archivos).
- **Tope de ligas**: si un hijo ya tiene 5 ligas vigentes, crear otra pide cortar alguna antes.
- **Sin conexión**: crear o cortar una liga necesita conexión, como toda escritura (spec 067); la lista no se guarda para
  verse sin señal.
- **Impresión**: el médico puede imprimir la página con el navegador; la vista se imprime legible (sin menús) y muestra
  arriba la fecha y hora en que se consultó.
- **Cambio de horario o zona**: las fechas de vencimiento y de última apertura se muestran en la hora de la Ciudad de
  México, como el resto de la app.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

**Crear la liga**

- **FR-001**: Solo una persona con acceso completo a un hijo (Tutor) de una familia con el plan completo vigente DEBE
  poder crear una liga para ese hijo; el plan lo decide el servidor, nunca solo la pantalla.
- **FR-002**: Al crear la liga, el Tutor DEBE elegir al menos una de las secciones «Consultas», «Ficha», «Cartilla de
  vacunación» y «Crecimiento» (todas marcadas por omisión) y una vigencia entre 24 horas, 7 días y 30 días (7 días por
  omisión). No DEBE existir una liga sin vencimiento.
- **FR-003**: El Tutor PUEDE escribir una nota corta para reconocer la liga («Dra. López»), de hasta 60 caracteres; la nota
  solo la ve la familia, nunca el médico.
- **FR-004**: La liga DEBE contener únicamente un identificador aleatorio imposible de adivinar; ningún nombre, fecha ni
  dato de salud DEBE aparecer en la dirección. El servidor DEBE guardar solo una huella del identificador, de modo que
  quien lea la base no pueda reconstruir la liga.
- **FR-005**: Al crearla, la app DEBE mostrar la liga completa una sola vez, con «Copiar» y «Compartir» (el menú de
  compartir del teléfono cuando exista), y avisar que cualquiera que tenga la liga podrá ver los datos elegidos hasta que
  venza o se corte.
- **FR-006**: Un hijo NO DEBE tener más de 5 ligas vigentes al mismo tiempo.

**Ver y cortar las ligas**

- **FR-007**: Los Tutores del hijo DEBEN ver en «Liga para el médico» las ligas vigentes con nota, secciones, fecha de
  creación, quién la creó, vencimiento y última apertura; y aparte, las anteriores (cortadas o vencidas) de los últimos
  90 días con la fecha en que terminaron.
- **FR-008**: Cualquier Tutor del hijo DEBE poder cortar cualquier liga vigente de ese hijo; el corte DEBE tener efecto en
  la siguiente petición del médico (sin esperar cachés ni minutos).
- **FR-009**: Una liga cortada o vencida NO DEBE poder reactivarse ni editarse.

**La vista del médico**

- **FR-010**: Cualquier persona con una liga vigente DEBE poder abrirla en un navegador sin cuenta, sin iniciar sesión y
  sin instalar la app.
- **FR-011**: La vista DEBE mostrar el nombre, el apellido y la fecha de nacimiento del hijo, y únicamente las secciones
  elegidas al crear la liga; el servidor NO DEBE entregar datos de las secciones no elegidas.
- **FR-012**: La sección «Consultas» DEBE mostrar cada consulta del hijo (la más reciente primero) con fecha, doctor,
  síntomas, notas, medicamentos con su indicación tal como se registró, y si el tratamiento se finalizó; NO DEBE mostrar
  quién marcó cada toma ni el detalle de las tomas.
- **FR-013**: La sección «Ficha» DEBE mostrar alergias, tipo de sangre, padecimientos y pediatra de cabecera tal como los
  registró la familia (spec 073).
- **FR-014**: La sección «Cartilla de vacunación» DEBE mostrar las dosis anotadas (vacuna, dosis, fecha, lote, lugar y
  nota) sin fotos (spec 046).
- **FR-015**: La sección «Crecimiento» DEBE mostrar las medidas registradas (fecha, peso, talla y lo demás que la familia
  anotó) como lista; si las curvas de referencia están habilitadas en la app, PUEDE mostrar la misma gráfica que ve la
  familia, sin agregar ningún texto que la interprete.
- **FR-016**: La vista NO DEBE mostrar fotos, documentos, la familia, los planes, las notas internas de la liga, ni
  ninguna acción de escritura; y NO DEBE contener alertas, colores de juicio, comparaciones, resúmenes ni sugerencias
  (Principio I).
- **FR-017**: La vista DEBE indicar arriba que es una consulta de solo lectura compartida por la familia, la fecha y hora
  en que se consultó y hasta cuándo es válida la liga.
- **FR-018**: Una liga vencida, cortada, inexistente, de un hijo eliminado o de una familia sin plan vigente DEBE responder
  con el mismo mensaje neutro («Esta liga ya no está disponible»), sin revelar cuál es la causa ni de quién era.

**Privacidad y seguridad**

- **FR-019**: La página del médico NO DEBE ser indexable por buscadores, NO DEBE enviar la dirección de la liga a otros
  sitios al salir de ella, NO DEBE guardarse en el almacenamiento sin conexión de la app y NO DEBE cargar recursos de
  terceros.
- **FR-020**: El servidor DEBE limitar las aperturas por origen y frenar los intentos repetidos con ligas inválidas.
- **FR-021**: Cada apertura válida DEBE actualizar la «última apertura» de la liga; el servidor NO DEBE guardar
  información que identifique al médico (dirección IP completa, navegador) junto a la liga.
- **FR-022**: Ni el identificador de la liga ni los datos de salud DEBEN escribirse en los registros de errores ni en
  correos.
- **FR-023**: El aviso de privacidad y los términos DEBEN decir que la familia puede compartir datos de salud del menor con
  un tercero mediante una liga temporal, que la familia decide qué y por cuánto tiempo, y que puede cortarla en cualquier
  momento.

**Plan**

- **FR-024**: Si la familia deja de tener el plan completo, sus ligas DEBEN dejar de abrir y no se DEBE poder crear otras;
  ver la lista y cortar ligas DEBE seguir disponible. Ningún dato se borra ni se oculta a la familia.
- **FR-025**: Si la familia recupera el plan completo, las ligas que no hayan vencido ni se hayan cortado DEBEN volver a
  abrir hasta su vencimiento original.

**Diseño**

- **FR-026**: La pantalla «Liga para el médico» y la vista del médico DEBEN tener un diseño de teléfono y uno de web
  separados, con el sistema visual del proyecto (no hay mock); la vista del médico DEBE estar pensada primero para la
  computadora del consultorio y leerse también en un teléfono.

### Entidades Clave

- **Liga del médico**: pertenece a UN hijo; guarda la huella de su identificador, las secciones elegidas, la vigencia
  (fecha y hora de vencimiento), la nota de la familia, quién la creó y cuándo, la última apertura, y si se cortó (cuándo y
  quién). No guarda copia de los datos del hijo: la vista siempre lee los datos al día.
- **Hijo, consultas, ficha, cartilla y medidas**: ya existen (specs 001, 004, 073, 046, 063); esta spec solo las lee.
- **Familia y plan**: ya existen (specs 032 y 045); deciden quién puede crear ligas y si las ligas abren.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Un Tutor crea y comparte una liga en menos de 1 minuto desde el detalle del hijo.
- **SC-002**: Un médico sin cuenta abre la liga y ve el historial elegido en menos de 3 segundos con una conexión normal
  de consultorio.
- **SC-003**: El 100 % de las peticiones con una liga cortada, vencida o de una familia sin plan se rechaza desde la
  primera petición posterior al cambio.
- **SC-004**: En las pruebas, ninguna respuesta de una liga contiene datos de una sección no elegida, de otro hijo, de la
  familia, fotos ni documentos.
- **SC-005**: La revisión de textos (pruebas de redacción del Principio I) no encuentra en la vista del médico ninguna
  palabra de juicio ni color de alerta.
- **SC-006**: Probar 10 000 identificadores al azar no abre ninguna liga, y los intentos repetidos desde un mismo origen se
  frenan antes de 100 intentos.

## Supuestos

- **Quién crea**: solo los Tutores (acceso completo). Los Cuidadores y el acceso del Hijo no ven la función: dar datos de
  salud a un tercero es una decisión de quien tiene la patria potestad.
- **Compartir lo decide la familia**: el Principio II prohíbe que PediTrack comparta o venda datos; aquí es la familia
  quien da la liga, como hoy manda el PDF (spec 050). El aviso de privacidad lo dirá (FR-023). Sigue pendiente la revisión
  del abogado de todo el aviso.
- **Sin código adicional**: la liga sola basta para abrir (como una liga de Drive «cualquiera con la liga»); la seguridad
  descansa en que no se puede adivinar, en que vence, en que se corta al momento y en que la familia ve la última
  apertura. Un código o PIN aparte queda como idea en el BACKLOG.
- **Todas las consultas del hijo**: la liga muestra el historial completo del hijo en las secciones elegidas, sin filtro
  por fechas ni por doctor (el PDF de la spec 050 ya cubre «un periodo»); filtrar queda en el BACKLOG.
- **Vigencias fijas**: 24 horas, 7 días o 30 días; no se alarga una liga, se crea otra.
- **Tope**: 5 ligas vigentes por hijo, como orden de magnitud suficiente (un pediatra, un especialista, urgencias).
- **Lista de anteriores**: se muestran 90 días; los registros más viejos pueden borrarse.
- **Fuera de esta entrega**: fotos de recetas y de la cartilla, documentos (spec 103), la bitácora de temperatura (spec
  082; puede sumarse como sección después), cuentas de médico y todo el Plan Consultorio, notificar a la familia cada vez
  que se abre la liga, un QR de la liga, y compartir la ficha con la escuela.
- **Sin mock**: se usa el sistema visual de `specs/005-identidad-visual-front-end/design-tokens.md`; si el dueño pide un
  diseño en Claude Design, se homologa después.
- **Dependencias**: plan completo y familia (specs 032, 045), guardas de acceso por hijo, ficha (073), cartilla (046),
  crecimiento (063) y la regla de escrituras sin conexión (067).
