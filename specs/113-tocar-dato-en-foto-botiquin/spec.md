# Especificación de Funcionalidad: Tocar en la foto el dato que se quiere leer (botiquín)

**Rama de la Funcionalidad**: `feature/113-tocar-dato-en-foto-botiquin`

**Creado**: 2026-12-29

**Estado**: Borrador, sin preguntas abiertas; falta la revisión del dueño

**Entrada**: pedido del dueño del 2026-12-29: «casi siempre la información que se auto rellena en el form es incorrecta. ¿Se
podría en la foto darle clic o seleccionar el nombre del medicamento para que el OCR lo lea y sepa cuál es el nombre o los
datos de cada campo?».

## Contexto

Desde la spec 062, al elegir la foto de una caja la app lee todo el texto y **adivina** qué parte es el nombre, cuál la
concentración y cuál la caducidad. En cajas reales casi siempre se equivoca: propone el laboratorio, un adorno o una cifra
que no es. `bugfix/081` hizo más estricta la regla del nombre y no bastó.

Quien sabe cuál es el nombre es la persona que tiene la caja en la mano. Esta spec cambia el reparto: **la persona señala
dónde está cada dato y la app solo lee ahí**.

Cambia dos cosas de la spec 062: su FR-009 (la foto ya no llena campos por su cuenta) y su Historia 2. Lo demás del
botiquín queda igual. También sustituye la idea del `BACKLOG.md` de mostrar 3 o 4 palabras debajo del campo.

**Términos.** *Palabra detectada*: texto que la app encontró en la foto y marca con un recuadro. *Zona*: parte de la foto
que la persona marca. *Lectura*: lo que la app leyó en la palabra o zona señalada.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Tocar el nombre en la foto (Prioridad: P1)

Ana toma una foto de la caja. La foto se ve grande, con recuadros sobre las palabras detectadas, y la app le pide: «Toca el
nombre del medicamento». Ana toca «TEMPRA», ve lo que se leyó, lo acepta y el nombre queda en el formulario.

**Por qué esta prioridad**: el nombre es el único texto obligatorio que hoy sale mal casi siempre. Con solo esto, la foto ya
sirve.

**Prueba Independiente**: elegir la foto de una caja con varios textos, tocar el nombre y ver ese texto, y ningún otro, en
el campo Nombre.

**Escenarios de Aceptación**:

1. **Dado** el formulario vacío, **Cuando** Ana elige una foto y termina la primera lectura, **Entonces** ve la foto grande
   con las palabras detectadas marcadas y «Toca el nombre del medicamento», y **ningún campo se llenó solo**.
2. **Dado** la foto con palabras marcadas, **Cuando** Ana toca una, **Entonces** la palabra se ve elegida y la app muestra
   la lectura en un texto que se puede corregir antes de aceptarlo.
3. **Dado** un nombre de varias palabras («Paracetamol infantil»), **Cuando** Ana toca las dos, **Entonces** la lectura las
   junta en el orden en que se leen en la caja; tocar de nuevo una la quita.
4. **Dado** una lectura, **Cuando** Ana la acepta, **Entonces** el campo Nombre la recibe marcada «Leído de tu foto» y sigue
   siendo editable.
5. **Dado** una lectura equivocada, **Cuando** Ana elige otra palabra o la corrige a mano, **Entonces** solo cuenta lo
   último.
6. **Dado** cualquier momento, **Cuando** Ana no toca «Guardar en el botiquín», **Entonces** nada se guarda.

---

### Historia de Usuario 2 - Marcar la zona con el dedo (Prioridad: P1)

El nombre está en letras grandes de colores y la app no lo detectó, así que no tiene recuadro. Ana pasa el dedo encima para
marcar la zona y la app lee solo esa parte.

**Por qué esta prioridad**: las letras del logotipo, que suelen ser el nombre, son las que más fallan en la primera lectura.
Sin esto, la Historia 1 no ayuda justo donde más falta hace.

**Prueba Independiente**: con una foto donde el nombre no quedó marcado, marcar su zona y ver la lectura de esa zona.

**Escenarios de Aceptación**:

1. **Dado** una foto donde el nombre no tiene recuadro, **Cuando** Ana marca la zona, **Entonces** la app lee solo esa zona
   y muestra la lectura para revisarla.
2. **Dado** una zona marcada, **Cuando** Ana marca otra, **Entonces** la nueva reemplaza a la anterior.
3. **Dado** una zona sin texto legible, **Cuando** termina la lectura, **Entonces** la app dice que no pudo leer ahí y ofrece
   marcar otra vez o escribirlo a mano; no propone nada.
4. **Dado** una foto sin ninguna palabra detectada, **Cuando** termina la primera lectura, **Entonces** Ana todavía puede
   marcar una zona.
5. **Dado** letra chica, **Cuando** Ana acerca la foto, **Entonces** puede moverla y tocar o marcar con precisión, y mover
   la foto no se confunde con marcar una zona.

---

### Historia de Usuario 3 - Concentración y caducidad de la misma forma (Prioridad: P2)

Después del nombre, la app pide la concentración y luego la caducidad. Ana toca «500 mg», y la fecha la salta porque está en
otra cara de la caja.

**Por qué esta prioridad**: ahorra escribir, pero son datos cortos; el valor principal ya está en el nombre.

**Prueba Independiente**: señalar «500 mg» y «CAD 03/27» y ver la concentración y el mes y año en sus campos; repetir
saltando ambos.

**Escenarios de Aceptación**:

1. **Dado** el nombre aceptado, **Cuando** la app pide la concentración y Ana toca «500 mg», **Entonces** el campo
   Concentración recibe «500 mg».
2. **Dado** el paso de la caducidad, **Cuando** Ana señala «03/27», con o sin la palabra «CAD» al lado, **Entonces** se
   proponen marzo y 2027, sin día.
3. **Dado** el paso de la caducidad, **Cuando** lo leído no forma una fecha posible, **Entonces** la app dice que no pudo
   leer la fecha y no propone ninguna.
4. **Dado** cualquier paso, **Cuando** Ana lo salta, **Entonces** pasa al siguiente y ese campo queda como estaba.
5. **Dado** que la fecha está en otra cara de la caja, **Cuando** Ana salta el paso, **Entonces** la elige a mano en el
   formulario, como hoy.
6. **Dado** los pasos terminados, **Cuando** Ana quiere volver a leer un dato, **Entonces** puede abrir otra vez la foto para
   ese dato sin repetir los demás.

---

### Historia de Usuario 4 - Un nombre que la familia ya escribió (Prioridad: P3)

La familia ya tuvo «Tempra» en su botiquín. Al leer la foto, la app reconoce ese nombre y lo ofrece como un atajo: un toque
y queda puesto.

**Por qué esta prioridad**: es una comodidad para medicinas que se repiten; sin ella todo funciona.

**Prueba Independiente**: con un medicamento ya registrado, tomar foto de otra caja igual, ver el atajo con el nombre tal
como se guardó y comprobar que no se pone sin tocarlo.

**Escenarios de Aceptación**:

1. **Dado** un nombre ya escrito por la familia que aparece en la foto, **Cuando** la app pide el nombre, **Entonces** lo
   ofrece como atajo y **no** lo pone en el campo hasta que Ana lo toca.
2. **Dado** que ningún nombre conocido aparece en la foto, **Cuando** la app pide el nombre, **Entonces** no se ofrece ningún
   atajo.

---

### Casos Límite

- **La persona ya escribió algo**: elegir la foto no cambia ningún campo. Si señala un dato para un campo con texto, ese
  texto se reemplaza solo al aceptar la lectura.
- **Foto de lado o de cabeza**: se muestra derecha cuando la app reconoce la posición; si no, la persona puede girarla.
- **Cambia la foto a media lectura**: solo cuenta la foto nueva; lo que ya aceptó de la anterior se queda.
- **Lectura lenta o fallida**: el formulario se puede llenar a mano mientras tanto, y la foto se guarda igual.
- **Toca un hueco sin palabra**: no pasa nada; no borra lo elegido.
- **Zona demasiado chica**: se trata como un toque, no como una zona.
- **Dos palabras muy juntas**: acercar la foto permite distinguirlas; también se puede marcar la zona.
- **La zona incluye texto de más**: la lectura se corrige antes de aceptarla.
- **Lectura más larga que el campo**: se corta al máximo del campo y se ve antes de aceptar.
- **Sale de la foto a medio camino**: vuelve al formulario con lo ya aceptado; lo no aceptado se descarta.
- **Llega desde una consulta**: el nombre de la receta ya está puesto; el paso del nombre se puede saltar.
- **Edita un medicamento guardado**: con una foto nueva funciona igual; la foto ya guardada no se vuelve a leer.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

**Elegir en la foto**

- **FR-001**: Al elegir la foto de una caja, la app NO DEBE llenar ningún campo por su cuenta.
- **FR-002**: La app DEBE mostrar la foto a un tamaño que permita leerla y marcar sobre ella las palabras detectadas.
- **FR-003**: La persona DEBE poder elegir una o varias palabras tocándolas, y quitarlas tocándolas de nuevo; varias palabras
  se juntan en su orden de lectura en la caja.
- **FR-004**: La persona DEBE poder marcar una zona de la foto, haya o no palabras detectadas en ella.
- **FR-005**: La app DEBE leer de nuevo solo lo señalado y proponer únicamente texto que venga de ahí.
- **FR-006**: La persona DEBE poder acercar, mover y girar la foto sin que eso cuente como elegir una palabra o zona.

**Del dato al campo**

- **FR-007**: La app DEBE pedir, en este orden, nombre, concentración y caducidad, y decir siempre cuál está pidiendo.
- **FR-008**: Cada paso DEBE poder saltarse, y la persona DEBE poder salir de la foto en cualquier momento conservando lo ya
  aceptado.
- **FR-009**: La lectura DEBE mostrarse y poder corregirse antes de pasar al formulario; solo pasa al aceptarla.
- **FR-010**: El campo que recibe una lectura DEBE quedar marcado «Leído de tu foto» hasta que la persona lo edite, y seguir
  siendo editable.
- **FR-011**: Para la caducidad, la app DEBE aceptar una fecha señalada aunque no tenga al lado una palabra como «CAD», y
  proponer solo fechas posibles. Si no hay una fecha posible, DEBE decirlo y no proponer nada.
- **FR-012**: La cantidad NO DEBE proponerse nunca a partir de la foto (igual que en la spec 062).
- **FR-013**: Desde el formulario, la persona DEBE poder volver a la foto recién elegida para leer un solo dato.
- **FR-014**: Un nombre que la familia ya escribió y aparece en la foto PUEDE ofrecerse como atajo; NO DEBE ponerse sin que
  la persona lo toque.

**Principios y accesibilidad**

- **FR-015**: Toda la lectura DEBE ocurrir en el aparato de la persona; ni la foto, ni la zona, ni el texto leído se envían a
  un servicio externo (Principio II).
- **FR-016**: La app DEBE limitarse a copiar lo que dice la caja: no completa, corrige con un catálogo, sugiere equivalentes
  ni opina sobre el medicamento o su fecha (Principio I).
- **FR-017**: Todo lo que se hace en la foto DEBE tener un camino sin gestos: las palabras detectadas se pueden recorrer y
  elegir con teclado y lector de pantalla, y cualquier dato se puede escribir a mano.
- **FR-018**: Los controles DEBEN medir al menos 44 px. Los recuadros siguen el tamaño de la palabra; para las palabras
  chicas la app DEBE ofrecer acercar la foto. Lo elegido no se distingue solo por color.
- **FR-019**: El teléfono y la web DEBEN tener cada uno su diseño; en web, tocar y marcar se hacen con el ratón.

**Lo que no cambia**

- **FR-020**: Que la lectura falle, tarde o no encuentre nada NO DEBE impedir llenar el formulario a mano ni guardar la foto.
- **FR-021**: La lectura de recetas y de las demás fotos de la app DEBE seguir igual que hoy.
- **FR-022**: Quién puede agregar al botiquín, los planes, los topes y cómo se guarda la foto NO cambian.

### Entidades Clave

Nada nuevo se guarda. Mientras la persona llena el formulario existen, solo en su aparato:

- **Palabra detectada**: su texto y su lugar en la foto.
- **Selección**: las palabras o la zona señaladas para un dato.
- **Lectura**: el texto obtenido de una selección, para qué dato es y si ya se aceptó.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

Se miden con un juego de 5 a 10 fotos de cajas reales del dueño, las mismas para la forma actual y la nueva.

- **SC-001**: Señalando el nombre, la lectura es correcta sin corregir nada en al menos 7 de cada 10 cajas, y en más cajas
  que con la forma actual.
- **SC-002**: Señalando la concentración impresa, la lectura es correcta en al menos 7 de cada 10 cajas donde se ve.
- **SC-003**: En el 100 % de las fotos, ningún campo recibe un dato que la persona no haya señalado y aceptado.
- **SC-004**: Una persona pone el nombre desde la foto con un máximo de 3 toques después de elegirla, si es una sola palabra
  detectada.
- **SC-005**: La lectura de lo señalado aparece en menos de 3 segundos en un teléfono de gama media, con la app ya cargada.
- **SC-006**: Una persona puede registrar el medicamento completo usando solo el teclado.
- **SC-007**: Ninguna foto ni texto leído sale del aparato durante la lectura (comprobado observando la red).

**Comprobación previa**: SC-001 se mide **antes de construir la pantalla**, con las zonas marcadas a mano sobre las fotos. Si
no se cumple, el trabajo se detiene y el dueño decide con los resultados.

## Supuestos

- **Fotos de prueba**: el dueño entrega de 5 a 10 fotos de cajas reales, de preferencia variadas (logotipo de color, letra
  chica, algún frasco). No se suben al repositorio; las pruebas automáticas usan imágenes hechas para eso.
- **Diseño**: no hay mock de esta pantalla. El dueño aprueba un diseño de teléfono y otro de web antes de construirla.
- **Límites conocidos**: letras muy decoradas, reflejos, superficies curvas y fechas troqueladas o de puntos seguirán
  fallando a veces. Señalar evita leer el texto equivocado, no garantiza leer bien cada letra.
- **Una foto por medicamento**, como hoy. Leer la caducidad de una segunda foto queda fuera.
- **Fuera de alcance**: señalar datos en recetas u otras fotos, volver a leer fotos ya guardadas, código de barras y comparar
  con una lista oficial de medicamentos (esto último sigue en `BACKLOG.md`).
- **Dependencias**: la lectura de texto en el aparato que ya usan recetas y botiquín. No se esperan cambios en el servidor ni
  en la base de datos.
