# Especificación de Funcionalidad: Fotos cifradas fuera de la base

**Rama de la Funcionalidad**: `feature/084-fotos-cifradas-r2`

**Creado**: 2026-11-30

**Estado**: Borrador

**Entrada**: Descripción del usuario: "084 Fotos cifradas en Cloudflare R2. Hoy las fotos se guardan dentro de la base en tres lugares (receta de la consulta, cartilla de vacunación y botiquín). Eso engorda la base, la memoria y sobre todo los respaldos diarios (17 copias guardadas). Queremos que las fotos vivan en un almacén de objetos propio, aparte del de los respaldos, cifradas por el servidor antes de subirlas, nunca con una liga pública: la foto se sigue pidiendo al API, que revisa permisos y la descifra al servirla. Las fotos que ya existen se mueven una vez. Las fotos dejan de ir en el respaldo diario de la base y necesitan su propio respaldo. Todo lo que toca fotos sigue funcionando (ver, PDF, descargar mis datos, purga, unir hijos, topes, sin conexión). Sin cambios visibles para el padre."

## Contexto

Las fotos son, por mucho, lo más pesado que guarda PediTrack: una receta reducida en el teléfono pesa unos 0.4 MB, mientras que
todo el texto de una consulta pesa unos pocos KB. Hoy viven dentro de la base de datos, así que cada respaldo diario (spec 069)
copia todas las fotos otra vez y se guardan 17 copias. Con 10,000 familias eso serían unos 120 GB de fotos y del orden de 2 TB de
respaldos. Separarlas deja la base y sus respaldos pequeños y rápidos, y el almacén de objetos cobra centavos por GB.

Las fotos son datos de salud (recetas con nombres de medicamentos, cartillas de vacunación de menores). Por eso se guardan
**cifradas por PediTrack** antes de salir del servidor: el proveedor del almacén y cualquiera que obtenga sus credenciales solo
ve bytes ilegibles (Principio II).

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Guardar y ver una foto como siempre (Prioridad: P1)

Un padre registra una consulta con la foto de la receta (o agrega una foto de la cartilla, o la foto de la caja de una medicina
del botiquín) y después la ve en el detalle. No nota ningún cambio: los mismos pasos, la misma foto, el mismo tiempo de espera
aproximado. Por debajo, la foto ya no se guarda en la base sino cifrada en el almacén de fotos.

**Por qué esta prioridad**: es el camino de todos los días; si falla, se pierde una receta.

**Prueba Independiente**: guardar una consulta con foto, abrir su detalle y ver la foto; comprobar que en la base no queda la
imagen y que el objeto guardado en el almacén no se puede abrir como imagen sin la llave.

**Escenarios de Aceptación**:

1. **Dado** un padre con sesión, **Cuando** guarda una consulta con la foto de la receta, **Entonces** la consulta queda guardada,
   el detalle muestra la foto igual que antes y la base no contiene los bytes de la imagen.
2. **Dado** una foto guardada, **Cuando** alguien con permiso para ver esa consulta, cartilla o botiquín la abre, **Entonces** la
   ve; **y cuando** alguien sin permiso pide esa misma foto, **Entonces** recibe la misma respuesta que hoy (no la ve).
3. **Dado** el objeto guardado en el almacén, **Cuando** se descarga directamente del proveedor (sin pasar por PediTrack),
   **Entonces** no es una imagen legible ni contiene datos del padre o del hijo en su nombre.
4. **Dado** que se corrige o se reemplaza una foto (editar consulta, spec 051; editar un artículo del botiquín), **Cuando** se
   guarda, **Entonces** se ve la nueva y la anterior deja de existir en el almacén.

---

### Historia de Usuario 2 - Las fotos que ya existen se mudan sin perder ninguna (Prioridad: P1)

Quien opera el servicio corre una sola vez la mudanza: cada foto que hoy está en la base pasa cifrada al almacén y la base deja de
guardarla. Mientras corre, la app sigue funcionando. Si se interrumpe, se puede volver a correr y continúa donde se quedó.

**Por qué esta prioridad**: sin la mudanza, las fotos viejas siguen engordando la base y los respaldos.

**Prueba Independiente**: con una base que tiene fotos en los tres lugares, correr la mudanza, interrumpirla a la mitad y volver a
correrla; al final cada foto se ve igual que antes y la base no conserva ninguna imagen.

**Escenarios de Aceptación**:

1. **Dado** N fotos en la base, **Cuando** termina la mudanza, **Entonces** las N se ven igual que antes (mismos bytes) y la base
   ya no tiene ninguna.
2. **Dado** una mudanza interrumpida, **Cuando** se vuelve a correr, **Entonces** no duplica fotos ni pierde ninguna.
3. **Dado** que una foto no se pudo subir, **Cuando** termina la corrida, **Entonces** esa foto sigue en la base (nunca se borra
   de la base algo que no quedó comprobado en el almacén) y la corrida dice cuántas faltan, sin datos de salud.

---

### Historia de Usuario 3 - Las fotos tienen su propio respaldo (Prioridad: P2)

Como las fotos ya no van dentro del respaldo diario de la base, se respaldan aparte: cada foto nueva queda también en una copia
separada (ya cifrada) que permite recuperarla si el almacén principal la pierde o se borra por error. Restaurar un respaldo de la
base junto con el de las fotos deja la app como estaba.

**Por qué esta prioridad**: sin respaldo propio, un error en el almacén principal perdería recetas; pero no bloquea guardar ni ver.

**Prueba Independiente**: guardar fotos, simular la pérdida de una en el almacén principal y recuperarla desde la copia.

**Escenarios de Aceptación**:

1. **Dado** una foto guardada, **Cuando** corre el respaldo de fotos, **Entonces** existe una copia separada, todavía cifrada.
2. **Dado** una restauración de la base (spec 069), **Cuando** se restauran también las fotos, **Entonces** cada referencia a una
   foto en la base restaurada encuentra su foto o se reporta cuántas faltan.
3. **Dado** que una foto se borró en la app (por purga de la cuenta, reemplazo o al quitar un artículo), **Cuando** pasa el plazo
   de conservación de las copias, **Entonces** su copia de respaldo también desaparece.

---

### Historia de Usuario 4 - Borrar la cuenta borra sus fotos (Prioridad: P2)

Cuando vence el plazo de gracia de una cuenta que pidió eliminarse (spec 070), sus fotos se borran del almacén igual que hoy se
borran de la base, y sus copias de respaldo desaparecen al cumplirse el plazo de conservación. «Descargar todos mis datos» y el
PDF siguen incluyendo las fotos.

**Por qué esta prioridad**: es un derecho legal (cancelación, LFPDPPP) y no debe quedar ninguna foto huérfana.

**Prueba Independiente**: purgar una cuenta con fotos en los tres lugares y comprobar que el almacén no conserva ninguna.

**Escenarios de Aceptación**:

1. **Dado** una cuenta purgada, **Cuando** termina la purga, **Entonces** ninguna foto de esa cuenta queda en el almacén principal.
2. **Dado** que el almacén no responde durante la purga, **Cuando** termina, **Entonces** las fotos pendientes se reintentan
   después hasta borrarse, sin dejar la cuenta a medias en la base.
3. **Dado** un padre con fotos, **Cuando** descarga todos sus datos o genera el PDF, **Entonces** las fotos vienen igual que antes.

### Casos Límite

- **El almacén no responde al guardar una foto**: no se guarda nada y el padre reintenta (FR-010).
- **La foto se guardó en el almacén pero la consulta no** (falla después de subirla): no debe quedar una foto huérfana para
  siempre; las fotos sin dueño se limpian solas después de un tiempo.
- **Unir hijos (spec 074)**: las fotos del hijo propio pasan al de la familia sin volver a subirse ni cambiar de contenido.
- **Topes**: 100 consultas con foto por cuenta (spec 043), 10 fotos de cartilla por hijo (spec 046) y el tope del botiquín
  (spec 062) siguen contando igual.
- **Sin conexión (spec 067)**: el teléfono sigue sin guardar fotos; nada cambia.
- **La llave de cifrado se pierde**: las fotos serían irrecuperables. Por eso existe una copia de la llave fuera de los sistemas
  (FR-006).
- **Rotar la llave**: las fotos guardadas antes siguen abriéndose.
- **Muchas personas abren la misma foto a la vez**: cada una la recibe; el tiempo de espera no crece de forma notable.
- **Una consulta antigua sin foto** (o un artículo del botiquín sin foto) sigue mostrándose como hoy.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Las fotos nuevas de los tres lugares (receta de la consulta, cartilla de vacunación y botiquín) MUST guardarse en un
  almacén de objetos propio, distinto del de los respaldos de la base, y la base MUST guardar solo una referencia a la foto.
- **FR-002**: Cada foto MUST cifrarse en el servidor antes de salir hacia el almacén, de forma que sin la llave de PediTrack el
  objeto guardado no revele la imagen. El cifrado MUST detectar cualquier alteración del objeto (una foto alterada no se sirve).
- **FR-003**: El nombre de cada objeto en el almacén MUST ser opaco: sin nombres, correos, ids de cuenta legibles ni datos de salud.
- **FR-004**: Las fotos MUST servirse solo a través del API, con las mismas reglas de permiso que hoy (spec 032 y siguientes); el
  almacén MUST no ser público ni entregar ligas directas a los clientes.
- **FR-005**: La llave de cifrado MUST vivir solo en la configuración del servidor (ni en la base, ni en el almacén, ni en el
  repositorio). Sin la llave configurada, el API MUST seguir guardando las fotos como hoy (en la base) y decirlo una vez en la
  consola, para que un entorno sin configurar no pierda fotos.
- **FR-006**: El dueño MUST guardar una copia de la llave fuera de todos los sistemas (como la llave de los respaldos, spec 069);
  la guía de operación lo pide como paso obligatorio.
- **FR-007**: La llave MUST poder rotarse: las fotos nuevas se cifran con la llave nueva y las guardadas con llaves anteriores
  siguen abriéndose mientras esas llaves sigan configuradas; existe una forma de volver a cifrar las fotos viejas con la llave
  nueva para poder retirar la anterior.
- **FR-008**: Una mudanza que se corre una vez MUST pasar las fotos existentes de la base al almacén, cifradas; MUST poder
  interrumpirse y volver a correrse sin duplicar ni perder fotos; MUST borrar la foto de la base solo después de comprobar que la
  copia en el almacén se lee y coincide; y MUST reportar conteos (nunca contenido).
- **FR-009**: Mientras dure la mudanza, la app MUST servir cada foto desde donde esté (base o almacén) sin que el padre lo note.
- **FR-010**: Si el almacén no responde al guardar una foto, MUST no guardarse nada (ni la consulta, ni la foto de la cartilla, ni
  el artículo del botiquín) y el padre MUST ver un aviso neutral («No se pudo guardar. Intenta de nuevo.») sin perder lo que
  escribió ni la foto elegida, para reintentar. Nunca se guarda una consulta sin su foto en silencio. *(Decisión del dueño,
  2026-11-30: opción B.)*
- **FR-011**: Una foto subida cuyo registro no llegó a guardarse MUST borrarse sola después de un plazo (fotos huérfanas).
- **FR-012**: Al reemplazar o quitar una foto (editar la consulta, editar o quitar un artículo del botiquín, borrar una foto de la
  cartilla), la foto anterior MUST borrarse del almacén.
- **FR-013**: La purga de una cuenta (spec 070) MUST borrar del almacén todas sus fotos; si el almacén falla, los borrados
  pendientes MUST reintentarse hasta completarse, sin bloquear la purga en la base.
- **FR-014**: «Descargar todos mis datos» (spec 070), el PDF (spec 050) y la unión de hijos (spec 074) MUST seguir funcionando con
  las fotos en el almacén; la unión MUST mover la referencia sin volver a subir la foto.
- **FR-015**: Los topes de fotos (specs 043, 046 y 062) MUST seguir contando igual.
- **FR-016**: Las fotos MUST dejar de ir dentro del respaldo diario de la base (spec 069) una vez mudadas, y MUST tener su propio
  respaldo: una copia separada, todavía cifrada, de cada foto, hecha al menos una vez al día.
- **FR-017**: Las copias de respaldo de fotos borradas en la app MUST conservarse **lo mismo que los respaldos de la base**
  (spec 069: hasta 6 meses, por la copia mensual más vieja), para que restaurar un respaldo viejo de la base encuentre sus fotos,
  y después borrarse. *(Decisión del dueño, 2026-11-30: opción B.)*
- **FR-018**: La restauración (spec 069, `RESPALDOS.md`) MUST incluir cómo restaurar las fotos y MUST poder reportar cuántas
  referencias de la base restaurada no encuentran su foto.
- **FR-019**: Las fallas del almacén (guardar, leer, borrar, respaldo, mudanza) MUST quedar en `error_logs` con mensajes fijos y
  conteos, nunca con contenido, nombres ni ids de objetos que puedan identificar a una familia (spec 018).
- **FR-020**: Nada de esto MUST cambiar lo que el padre ve: las mismas pantallas, textos y pasos.

### Entidades Clave

- **Foto guardada**: la imagen cifrada en el almacén, con un nombre opaco. Pertenece a una consulta (receta), a una cartilla de un
  hijo o a un artículo del botiquín, igual que hoy.
- **Referencia a la foto**: lo que guarda la base en lugar de la imagen: el nombre opaco, con qué versión de llave se cifró y su
  tamaño, para servirla, borrarla y comprobarla.
- **Llave de cifrado**: secreta, solo en la configuración del servidor y en la copia fuera de línea del dueño; tiene versiones para
  poder rotarla.
- **Copia de respaldo de una foto**: el mismo objeto cifrado en un lugar separado, con su plazo de conservación cuando se borra.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Después de la mudanza, la base no contiene ninguna imagen y el tamaño de cada respaldo diario de la base baja en la
  misma proporción que pesaban las fotos (con datos de DEV, se mide antes y después).
- **SC-002**: El 100 % de las fotos existentes antes de la mudanza se ven igual después (mismo contenido), comprobado foto por foto.
- **SC-003**: Abrir una foto tarda, para el padre, lo mismo que hoy dentro de un margen de 1 segundo en una conexión de teléfono.
- **SC-004**: Un objeto descargado directamente del almacén no se puede abrir como imagen en ningún visor (prueba con todas las
  fotos de prueba).
- **SC-005**: Una cuenta purgada no deja ninguna foto en el almacén principal, y ninguna en el respaldo al vencer el plazo.
- **SC-006**: Restaurar la base y las fotos de un respaldo deja el 100 % de las fotos de ese respaldo visibles.
- **SC-007**: El costo mensual del almacén de fotos, con 10,000 familias de 30 fotos cada una, queda por debajo de 5 USD (precio
  público del proveedor al momento de la spec).

## Supuestos

- El almacén es **Cloudflare R2**, en un **bucket propio de fotos** (p. ej. `peditrack-photos`), con credenciales propias de
  lectura y escritura limitadas a ese bucket, que tiene el API.
- **Por qué un respaldo aparte aunque R2 ya guarde las fotos**: R2 no pierde datos por fallas de disco, pero el bucket de fotos es
  la copia viva: un error del código, un borrado por equivocación o una credencial del API filtrada pueden borrar o sobrescribir
  fotos ahí, y no hay papelera. La copia de respaldo vive en el **bucket de respaldos que ya existe** (`peditrack-backups`, spec
  069), bajo su propio prefijo (p. ej. `photos/`), y la hace el **servicio de respaldos** con **sus** credenciales, que el API no
  tiene: lo que pase con el API no alcanza la copia. Las fotos ya van cifradas, así que se copian tal cual.
- Cada entorno (DEV y producción) tiene su propio bucket y su propia llave.
- Las fotos se siguen reduciendo en el teléfono antes de subirse (spec 043, `shrinkPhoto`); esta spec no cambia el tamaño.
- El costo de referencia es el precio público de R2 a 2026: almacenamiento a 0.015 USD por GB al mes con 10 GB gratis, sin cobro
  por descarga, y operaciones dentro de la capa gratuita para este volumen.
- El cifrado y la descifra los hace el API; el teléfono no cambia (el OCR sigue en el teléfono, spec 004).
- La mudanza la corre quien opera el servicio con un comando, como `cmd/accounts reconcile-deleted`; no es automática al arrancar.
- El aviso de privacidad ya nombra a Cloudflare R2 por los respaldos (spec 069); se actualiza para decir que también guarda las
  fotos cifradas (pendiente del dueño).
- Fuera de esta spec: mover a R2 otros datos que no sean fotos, servir miniaturas, y el cifrado de extremo a extremo (que el
  servidor tampoco pueda ver las fotos), que impediría el PDF y la descarga hechos por el servidor.
