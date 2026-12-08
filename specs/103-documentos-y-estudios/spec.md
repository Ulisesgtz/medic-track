# Especificación de Funcionalidad: Documentos y estudios

**Rama de la Funcionalidad**: `feature/103-documentos-y-estudios`

**Creado**: 2026-12-07

**Estado**: Borrador

**Entrada**: Descripción del usuario: "103 Documentos y estudios por hijo (BACKLOG «Producto»: análisis, radiografías, póliza; se guardan, no se leen; dependía de mover las fotos a object storage, hecho en la spec 084). Decisiones del dueño (2026-12-07): (1) guardar documentos pide el **plan completo**; (2) se aceptan **fotos, PDF y ligas** de referencia (p. ej. la liga que da el hospital para ver la radiografía en su sistema); (3) son **de cada hijo y también del titular** en su perfil `/yo`."

## Contexto

- **Hoy**: la familia guarda la foto de la receta en cada consulta (spec 004), las fotos de la cartilla (spec 046) y la foto de
  la caja en el botiquín (spec 062). Los resultados de laboratorio, las radiografías, los ultrasonidos, la póliza del seguro o
  un certificado **no tienen dónde guardarse**: se quedan en el correo, en la galería del teléfono o en papel.
- **Desde la spec 084** las fotos salen de la base: se cifran en el API y se guardan en un bucket. Los documentos usan ese
  mismo camino.
- **Lo que no cambia**: la app **registra y nunca interpreta** (Principio I). No lee los documentos, no extrae valores, no
  compara resultados, no marca nada como «alterado» ni «normal» y no abre las ligas por su cuenta.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Guardar un estudio de un hijo (Prioridad: P1)

Ana recibe por correo el PDF de la biometría hemática de Mateo. Abre a Mateo en la app, entra a «Documentos», toca
«+ Agregar documento», escribe «Biometría hemática», elige el tipo «Análisis de laboratorio», pone la fecha del estudio,
el laboratorio y adjunta el PDF. Lo guarda. Días después lo abre desde la lista y lo ve en el visor del teléfono.

**Por qué esta prioridad**: es el valor principal: tener los estudios del hijo en un solo lugar, junto con sus consultas.

**Prueba Independiente**: con una cuenta del plan completo, agregar a un hijo un documento con un PDF y una foto; debe
aparecer en la lista del hijo con su título, tipo y fecha, y cada archivo debe abrirse igual que se subió.

**Escenarios de Aceptación**:

1. **Dado** que Ana tiene el plan completo, **Cuando** agrega a Mateo un documento con título, tipo, fecha y un PDF,
   **Entonces** el documento aparece en «Documentos» de Mateo, el más reciente primero, con su título, tipo y fecha.
2. **Dado** un documento con una foto y un PDF, **Cuando** Ana abre cada archivo, **Entonces** se abre exactamente el
   archivo que subió (la foto, reducida en el teléfono como las demás fotos de la app; el PDF, sin cambios).
3. **Dado** que Ana elige una foto de 12 MB, **Cuando** la adjunta, **Entonces** la app la reduce en el teléfono antes de
   subirla, como las fotos de las recetas.
4. **Dado** un documento sin ningún archivo ni liga, **Cuando** Ana intenta guardarlo, **Entonces** la app le pide adjuntar
   al menos un archivo o una liga y no guarda nada.
5. **Dado** un PDF de más del tamaño permitido o un archivo que no es foto ni PDF, **Cuando** Ana lo adjunta, **Entonces**
   la app le dice cuál archivo no se puede agregar y por qué, con palabras neutras, sin perder lo demás que escribió.

---

### Historia de Usuario 2 - Guardar la liga del hospital (Prioridad: P1)

El hospital le dio a Ana una liga para ver la radiografía de tórax de Mateo en su sistema. Ana agrega un documento
«Radiografía de tórax», tipo «Estudio de imagen», y en lugar de un archivo pega la liga con el nombre «Visor del hospital».
Cuando la toca, la app la abre en el navegador, fuera de la app.

**Por qué esta prioridad**: los estudios de imagen casi nunca se entregan como archivo; muchas veces solo existe la liga.

**Prueba Independiente**: agregar un documento solo con una liga https; tocarla debe abrir esa dirección en una pestaña
nueva, sin que la app ni el servidor la visiten antes.

**Escenarios de Aceptación**:

1. **Dado** un documento con una liga, **Cuando** Ana la ve, **Entonces** junto a su nombre aparece siempre el dominio real
   de la liga («Se abre en: imagenes.hospital.mx»), tomado de la liga y no del nombre que le pusieron; **Cuando** la toca,
   **Entonces** se abre esa dirección exacta fuera de la app, con el aviso fijo «La liga se abre en el sitio de quien te la
   dio; PediTrack no revisa su contenido».
2. **Dado** una liga que no empieza con `https://` (por ejemplo `javascript:` o `data:`), que trae usuario y contraseña
   antes del dominio, o que tiene espacios o caracteres de control, **Cuando** Ana intenta guardarla, **Entonces** la app y
   el servidor la rechazan y la app explica que solo acepta ligas seguras (`https://`).
2a. **Dado** una liga cuyo dominio usa letras de otro alfabeto que se parecen a las latinas, **Cuando** Ana la ve,
   **Entonces** el dominio se muestra en su forma técnica (`xn--…`), así una imitación se nota.
3. **Dado** cualquier documento con ligas, **Cuando** se guarda o se abre, **Entonces** ni la app ni el servidor visitan la
   liga (no hay vista previa, ni comprobación, ni miniatura).
4. **Dado** un documento con archivos y ligas, **Cuando** Ana lo abre, **Entonces** ve los dos juntos.

---

### Historia de Usuario 3 - Ver, corregir y quitar (Prioridad: P2)

Ana se equivocó de fecha en un estudio y además subió un PDF que no era. Abre el documento, toca «Editar», corrige la fecha,
quita el PDF equivocado y agrega el correcto. Otro documento lo subió dos veces y lo elimina.

**Por qué esta prioridad**: sin poder corregir ni borrar, un error de captura queda para siempre.

**Prueba Independiente**: editar el título, la fecha, el tipo, la nota y los archivos de un documento; eliminar otro; la
lista y el detalle reflejan los cambios y el archivo quitado ya no se puede abrir.

**Escenarios de Aceptación**:

1. **Dado** un documento guardado, **Cuando** Ana corrige sus datos y guarda, **Entonces** el detalle muestra lo nuevo y
   «Corregido el 8 dic por Ana».
2. **Dado** un documento con dos archivos, **Cuando** Ana quita uno y guarda, **Entonces** ese archivo deja de existir para
   la familia y su copia cifrada se borra del almacenamiento (en la cola de borrado, como las fotos de la spec 084).
3. **Dado** un documento, **Cuando** Ana toca «Eliminar documento» y confirma en el diálogo neutral («¿Eliminar este
   documento? Se eliminará con sus archivos y ligas. No se puede deshacer.»), **Entonces** el documento y sus archivos se borran de verdad.
4. **Dado** que dos personas editan el mismo documento a la vez, **Cuando** la segunda guarda, **Entonces** la app le avisa
   que alguien lo cambió antes y le deja ver la versión nueva sin perder lo que escribió (como la ficha, spec 073).

---

### Historia de Usuario 4 - Mis documentos (titular) (Prioridad: P2)

Ana guarda en su perfil `/yo` su propio ultrasonido y la póliza de su seguro de gastos médicos. Son privados: nadie más los
ve, salvo que Ana haya encendido «Compartir mis consultas con los Tutores de mi familia» (spec 058).

**Por qué esta prioridad**: el titular ya lleva sus consultas en la app (spec 058); sus estudios son el mismo caso.

**Prueba Independiente**: agregar un documento en `/yo`; no debe aparecer en ningún hijo; un Tutor de la familia solo lo ve
cuando Ana comparte, y nunca lo edita.

**Escenarios de Aceptación**:

1. **Dado** que Ana agrega un documento en `/yo`, **Cuando** abre cualquiera de sus hijos, **Entonces** ese documento no
   aparece ahí.
2. **Dado** que Ana no comparte, **Cuando** un Tutor de su familia abre su perfil compartido, **Entonces** no ve sus
   documentos.
3. **Dado** que Ana comparte, **Cuando** un Tutor de su familia abre su perfil compartido, **Entonces** ve y abre sus
   documentos, pero no puede agregar, editar ni eliminar.

---

### Historia de Usuario 5 - Plan y familia (Prioridad: P2)

Carlos tiene el plan gratuito. Ve la sección «Documentos» de su hijo con la marca «Plan completo»; al tocar «+ Agregar
documento» se abre el aviso único del plan (spec 034). Laura, Cuidadora en la familia de Ana, ve y abre los documentos de
Mateo pero no puede agregar, editar ni quitar.

**Por qué esta prioridad**: define quién puede hacer qué; el servidor debe decidirlo, no solo la pantalla.

**Prueba Independiente**: con una cuenta gratuita, la API rechaza crear un documento sin escribir nada; con una cuenta cuyo
plan venció, los documentos ya guardados se siguen viendo, abriendo, corrigiendo y eliminando.

**Escenarios de Aceptación**:

1. **Dado** el plan gratuito, **Cuando** la app o cualquier cliente intenta crear un documento, **Entonces** el servidor lo
   rechaza con el aviso del plan (motivo `documents`) y no guarda nada ni ningún archivo.
2. **Dado** que el plan de la familia venció, **Cuando** Ana abre «Documentos», **Entonces** ve, abre y descarga todo lo que
   ya había guardado, y puede corregirlo y eliminarlo; agregar un documento nuevo o un archivo nuevo vuelve a pedir el plan.
3. **Dado** una Cuidadora (nivel Mark), **Cuando** abre a Mateo, **Entonces** ve y abre sus documentos, sin «Agregar»,
   «Editar» ni «Eliminar».
4. **Dado** el teléfono del hijo (spec 047), **Cuando** se usa, **Entonces** nunca alcanza los documentos.

---

### Casos Límite

- **Sin conexión** (spec 067): la lista y el detalle (títulos, tipos, fechas, nombres de archivo) se ven con la última copia;
  los archivos no se guardan en el teléfono y abrirlos dice «Abrir el archivo necesita conexión.»; agregar, editar y
  eliminar dicen que necesitan conexión.
- **El almacenamiento no responde** al guardar: no se guarda nada y la app dice «No se pudo guardar. Intenta de nuevo.» sin
  perder lo escrito (como la spec 084); al abrir un archivo: «No se pudo cargar el archivo.».
- **Un PDF con contenido activo** (scripts, formularios): la app no lo interpreta; el archivo se entrega siempre como
  descarga con su tipo declarado, nunca se dibuja dentro de la app.
- **Topes**: hasta 10 archivos y 5 ligas por documento; hasta 300 documentos por hijo o por titular (contra abuso, no un
  límite de uso). Pasar un tope responde un error claro y no guarda nada.
- **Fecha del estudio** futura o anterior al nacimiento del hijo: se rechaza (como vacunas y medidas); la fecha de
  nacimiento editada (spec 064) también revisa los documentos.
- **Unir hijos** (spec 074): los documentos del hijo propio pasan al de la familia con sus archivos, sin copiarlos.
- **Eliminar la cuenta** (spec 070): los documentos entran en «Descargar todos mis datos» (con sus archivos) y en la purga
  (sus archivos se encolan para borrarse).
- **Salir de una familia**: quien sale pierde el acceso a los documentos de los hijos de la familia al instante.
- **Liga muy larga o con caracteres raros**: se guarda tal cual hasta 2 000 caracteres; nunca aparece en direcciones de la
  app ni en `error_logs`.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Cada hijo y cada titular DEBE tener una sección «Documentos» con su lista de documentos, el de fecha más
  reciente primero (a igual fecha, el último agregado primero), y su detalle.
- **FR-002**: Un documento DEBE tener título (obligatorio, hasta 120 caracteres), tipo (obligatorio, de un catálogo),
  fecha del estudio (obligatoria, no futura; para un hijo, no anterior a su nacimiento), lugar o laboratorio (opcional,
  hasta 120), nota (opcional, hasta 1 000) y **al menos un archivo o una liga**.
- **FR-003**: El catálogo de tipos DEBE ser: Análisis de laboratorio, Estudio de imagen, Póliza o seguro, Certificado o
  constancia, Indicaciones o resumen médico y Otro. Solo organiza: sin colores propios; el filtro de la lista puede decir
  cuántos documentos hay de cada tipo (mock B), nunca un conteo de «hechos» ni de «pendientes».
- **FR-004**: Se DEBEN aceptar como archivo **fotos** (JPEG, PNG, WebP; HEIC convertida en el teléfono) reducidas en el
  teléfono como las demás fotos (lado largo 2000 px), y **PDF** de hasta 10 MB, revisados en el servidor por su contenido
  (no por su extensión).
- **FR-005**: Se DEBEN aceptar **ligas** `https://` de hasta 2 000 caracteres con un nombre opcional (hasta 80); otro esquema
  se rechaza. La app las abre fuera de sí misma, en una pestaña nueva y sin enviar de dónde viene, con el aviso fijo de
  FR-005a.
- **FR-005a**: Junto a cada liga DEBE ir el texto fijo «La liga se abre en el sitio de quien te la dio; PediTrack no revisa
  su contenido».
- **FR-005b**: Junto al nombre de cada liga DEBE mostrarse siempre su dominio real, sacado de la propia liga y en su forma
  técnica (*punycode*) cuando use caracteres no latinos; se rechazan las ligas con usuario o contraseña antes del dominio y
  las que tengan espacios o caracteres de control. La revisión se hace en la app y en el servidor.
- **FR-005c**: Las ligas DEBEN tratarse como datos sensibles (pueden dar acceso a un estudio sin contraseña): se guardan
  cifradas, como los archivos, y solo se descifran para quien tiene permiso de ver el documento.
- **FR-006**: Ni la app ni el servidor DEBEN visitar, comprobar, resumir ni previsualizar una liga, ni leer el contenido de
  un archivo para extraer datos (sin OCR ni lectura de PDF).
- **FR-007**: Los archivos DEBEN guardarse cifrados fuera de la base, por el mismo camino que las fotos de la spec 084
  (nombre opaco sin datos de la familia; borrado por la cola de borrado); se entregan solo a quien tiene permiso.
- **FR-008**: Al abrir un archivo, el servidor DEBE entregarlo con su tipo declarado y como descarga para que el teléfono
  lo muestre con su propio visor; la app nunca lo dibuja dentro de su página.
- **FR-009**: Crear un documento o agregar un archivo o una liga a un documento DEBE pedir el **plan completo**; lo decide el
  servidor bajo el bloqueo de la cuenta dueña y responde el aviso del plan (motivo `documents`) sin guardar nada.
- **FR-010**: Ver, abrir, descargar, corregir los datos, quitar archivos o ligas y eliminar documentos DEBE estar permitido
  con **cualquier plan**, también con el plan vencido.
- **FR-011**: Permisos de los documentos de un hijo: ver y abrir con nivel Mark (dueña, Tutor y Cuidador); agregar, editar y
  eliminar con nivel Full (dueña y Tutor de familia de pago). El teléfono del hijo, nunca.
- **FR-012**: Los documentos del titular DEBEN ser privados: solo su dueña los escribe; un Tutor de su familia los ve y abre
  solo mientras ella comparte (spec 058); un Cuidador, un integrante Hijo y el teléfono del hijo, nunca. Nunca aparecen en
  un hijo.
- **FR-013**: Corregir un documento DEBE dejar «Corregido el … por Ana» (solo el nombre de pila) y detectar ediciones
  simultáneas por versión, sin perder lo escrito.
- **FR-014**: Eliminar un documento DEBE ser real (documento, archivos y ligas), con confirmación neutral, y encolar sus
  archivos cifrados para borrarse.
- **FR-015**: Los textos del documento (título, lugar, nota, ligas y nombres de archivo) DEBEN viajar solo en el cuerpo de las
  peticiones: nunca en direcciones, nunca en `error_logs`.
- **FR-016**: Los documentos DEBEN entrar en «Descargar todos mis datos» (con sus archivos y ligas), en la purga de la cuenta
  y en la unión de hijos (spec 074, que debe seguir conociendo todas las tablas del hijo).
- **FR-016a**: Todo archivo CSV de «Descargar todos mis datos» (spec 070), no solo el de documentos, DEBE neutralizar las
  celdas de texto que empiecen con `=`, `+`, `-`, `@`, tabulador o retorno (anteponiendo un apóstrofo), para que una hoja de
  cálculo no las convierta en fórmulas ni en ligas; el JSON de la descarga guarda el texto tal cual.
- **FR-017**: Sin conexión, la lista y el detalle DEBEN verse con la última copia (sin archivos); agregar, editar, eliminar y
  abrir un archivo dicen que necesitan conexión.
- **FR-018**: El plan gratuito DEBE ver la sección con la marca «Plan completo» y «+ Agregar documento» abre el aviso único del
  plan; si tiene documentos de cuando tenía el plan, los ve y los abre.
- **FR-019**: Ningún texto de la funcionalidad DEBE interpretar, evaluar ni aconsejar sobre un estudio (nada de «normal»,
  «alterado», «revisa», «urgente»); una prueba de redacción lo vigila.
- **FR-020**: Las pantallas DEBEN tener diseño de teléfono y de web por separado (`useIsDesktop`), probadas a 390 y 1280 px.

### Entidades Clave

- **Documento**: pertenece a un hijo o a un titular (nunca a los dos), lo crea una persona; título, tipo, fecha del estudio,
  lugar, nota, versión, quién lo corrigió y cuándo.
- **Archivo del documento**: pertenece a un documento; tipo (foto o PDF), tamaño, nombre original, referencia al objeto
  cifrado, orden.
- **Liga del documento**: pertenece a un documento; dirección `https://`, nombre opcional, orden.
- **Tipo de documento**: catálogo cerrado (FR-003).

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Una persona con el plan completo agrega un estudio con un PDF a un hijo en menos de 1 minuto desde el detalle
  del hijo.
- **SC-002**: El 100 % de los archivos abiertos son idénticos byte a byte a lo que se guardó (los PDF sin cambios).
- **SC-003**: Ninguna liga es visitada por la app ni por el servidor (verificado en las pruebas: cero peticiones a la liga).
- **SC-004**: Con el plan gratuito, el 100 % de los intentos de crear un documento se rechazan en el servidor sin dejar
  datos ni archivos.
- **SC-005**: Ningún documento del titular aparece en un hijo, en el teléfono del hijo ni para un Tutor cuando no comparte
  (pruebas de permisos).
- **SC-007**: El 100 % de las ligas con un esquema distinto de `https://`, con usuario y contraseña o con caracteres de control
  se rechazan en el servidor (pruebas), y ninguna celda de los CSV de la descarga empieza con un carácter de fórmula sin
  neutralizar (prueba sobre todas las tablas exportadas).
- **SC-006**: Ningún título, nota, liga ni nombre de archivo aparece en `error_logs` ni en una dirección (prueba).

## Supuestos

- **Mock**: `referencia/Documentos y estudios PediTrack.dc.html` (Claude Design, 2026-12-07, estados A–I); manda el mock y
  las desviaciones están en `referencia/desviaciones.md`.
- **Topes** (10 archivos y 5 ligas por documento, 300 documentos por sujeto, PDF de 10 MB) son contra abuso y se pueden
  ajustar en el plan.
- **El PDF del historial** (spec 050) no incluye los documentos en esta entrega; queda en `BACKLOG.md`.
- **Buscar en los documentos** y ligarlos a una consulta quedan para después (`BACKLOG.md`).
- **Sin almacenamiento configurado** (sin `PHOTOS_*`) crear un documento responde que no se pudo guardar: las ligas se cifran
  con la llave de las fotos, así que no hay respaldo en la base (plan, research R2); desarrollo y E2E usan `PHOTOS_DRIVER=memory`.
- **Aviso de privacidad**: hay que mencionar que la familia puede guardar estudios y ligas de terceros (paso del dueño).
