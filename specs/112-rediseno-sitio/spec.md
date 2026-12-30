# Especificación de Funcionalidad: Rediseño del sitio público y logo único

**Rama de la Funcionalidad**: `feature/112-rediseno-sitio`

**Creado**: 2026-12-29

**Estado**: Lista para planificar

**Entrada**: Descripción del usuario: "haz la spec del rediseño del sitio". Rediseño de pedi-track.com según el mock aprobado: todas las páginas, con la paleta de la app, y la cápsula con cara como logo único de la app y del sitio.

## Contexto

El sitio público (spec 080) está construido y funciona, pero su aspecto es sobrio. El dueño pidió algo «más llamativo» tras ver el sitio de un competidor, eligió la paleta de la app sobre una versión color mango, eligió la cápsula con cara como **logo único** y aprobó el mock de todas las páginas el 2026-12-29.

Esta spec cambia **cómo se ve** el sitio y el **logo** de los dos productos. Lo que el sitio dice, sus direcciones y sus reglas de privacidad, buscadores y publicación siguen siendo los de la spec 080, salvo lo que aquí se cambia de forma expresa (ver «Qué cambia de la spec 080»).

## Referencia de diseño

El mock aprobado es la fuente de verdad (regla del proyecto: **se construye tal cual** y se compara sección por sección al ancho del mock). Su copia está en `referencia/`; el original, en <https://claude.ai/artifact/UjfHmBukKFhPaLLPomX68Q> (privado del dueño). Cada página tiene su archivo `.dc.html` y su captura `.png`; los de teléfono terminan en `Tel`.

| Página | Mock (web y teléfono) | Qué la distingue |
|---|---|---|
| Inicio `/` | `AppWeb`, `AppTelefono` | Portada en cian con la familia de muñequitos y el teléfono con las tomas del día; receta → horario → aviso; ficha por hijo con selector; familia; privacidad en tinta; planes; preguntas; cierre |
| Funciones `/funciones` | `Funciones`, `FuncionesTel` | Cuatro grupos, cada uno con su color y su dibujo; cada función dice de qué plan es |
| Planes `/planes` | `Planes`, `PlanesTel` | Un niño asoma detrás de «Gratis» y toda la familia detrás de «Plan completo»; tabla comparativa |
| Instalar `/instalar` | `Instalar`, `InstalarTel` | Cuatro pasos dibujados para iPhone y cuatro para Android |
| Privacidad y seguridad `/privacidad` | `Privacidad`, `PrivacidadTel` | Encabezado en tinta con los muñequitos de ojos cerrados: no miran los datos |
| Preguntas `/preguntas-frecuentes` | `Preguntas`, `PreguntasTel` | Las 15 preguntas agrupadas por tema |
| Blog `/blog` | `Blog`, `BlogTel` | Portada de guías, la primera destacada |
| Artículo `/blog/<slug>` | `Articulo`, `ArticuloTel` | Guía completa con índice y «Sigue leyendo» |
| Aviso de privacidad y términos | `Legal`, `LegalTel` | Una sola plantilla para los dos documentos: índice y secciones que se abren y cierran |
| Página no encontrada | `Error404`, `Error404Tel` | El cero del 404 es una cápsula dormida |
| Marca | `AppMarca` | Logo de hoy y logo nuevo, colores y letras |

Las diferencias que queden se listan en `referencia/desviaciones.md` con su motivo, para que el dueño decida.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - La portada nueva presenta PediTrack con carácter propio (Prioridad: P1)

Una mamá o un papá llega a la portada desde Google o desde una liga compartida. Reconoce de un vistazo que es una app para llevar lo que dice el pediatra, ve a la familia de muñequitos, entiende el recorrido de la receta al aviso y puede crear su cuenta.

**Por qué esta prioridad**: es la página que más se ve y la que motivó el rediseño. Define además las piezas que usan todas las demás: encabezado, pie, títulos, botones y personajes.

**Prueba Independiente**: abrir la portada a 390, 900 y 1440 px, compararla sección por sección con el mock y crear una cuenta desde ella.

**Escenarios de Aceptación**:

1. **Dado** un teléfono de 390 px, **Cuando** se abre la portada, **Entonces** se ve el mock `AppTelefono` con sus secciones en el mismo orden, los mismos textos y colores.
2. **Dado** una computadora a 1440 px, **Cuando** se abre la portada, **Entonces** se ve el mock `AppWeb`.
3. **Dado** la sección «Cada hijo con su propia ficha», **Cuando** se elige a otro hijo con el dedo, el ratón o el teclado, **Entonces** la ficha muestra los datos de ejemplo de ese hijo y queda claro cuál está elegido.
4. **Dado** un navegador que no ejecuta scripts, **Cuando** se abre la portada, **Entonces** se lee todo el contenido, la ficha muestra al primer hijo y se puede llegar a las demás páginas.
5. **Dado** el teléfono o la tableta, **Cuando** se toca «Menú», **Entonces** se abre el panel del mock con los cinco enlaces e «Iniciar sesión», y se cierra con el mismo botón o con Escape.

---

### Historia de Usuario 2 - Quien compara recorre funciones, planes y preguntas con el mismo aspecto (Prioridad: P1)

La persona pasa de la portada a Funciones, Planes y Preguntas antes de decidirse, y siente que sigue en el mismo sitio.

**Por qué esta prioridad**: son las páginas que siguen a la portada. Publicar solo la portada dejaría dos sitios distintos pegados.

**Prueba Independiente**: ir del menú a las tres páginas, compararlas con su mock y comprobar que precios y funciones coinciden con los de la app.

**Escenarios de Aceptación**:

1. **Dado** el menú, **Cuando** se elige Funciones, Planes o Preguntas, **Entonces** se abre su página con el diseño del mock y el menú marca en cuál se está.
2. **Dado** Funciones, **Cuando** se toca un tema del encabezado o se llega con una de las anclas que ya existen (`#recordatorios`, `#vacunacion`, `#familia`), **Entonces** la página baja a esa parte.
3. **Dado** Planes, **Cuando** se lee la tabla, **Entonces** dice lo mismo que la app sobre precios y sobre lo que incluye cada plan.
4. **Dado** Planes en teléfono, tableta o web, **Cuando** se miran las tarjetas, **Entonces** se ven completas las caras que asoman detrás de cada una.
5. **Dado** Preguntas, **Cuando** se abre una pregunta, **Entonces** se despliega su respuesta; todas las respuestas ya venían en la página.

---

### Historia de Usuario 3 - Un solo logo en la app y en el sitio (Prioridad: P1)

La familia ve la misma cápsula con cara en el sitio, en el icono del teléfono, dentro de la app, en los avisos, en los correos y en el PDF. Ya no hay dos versiones de la marca.

**Por qué esta prioridad**: lo decidió el dueño. Si el sitio estrena cara y la app conserva el logo viejo, quien la instala desde el sitio no la reconoce en su pantalla de inicio. Es también el logo que conviene presentar si se registra ante el IMPI.

**Prueba Independiente**: instalar la app en un teléfono y recorrer los lugares donde aparece la marca, comprobando que en todos está el logo nuevo.

**Escenarios de Aceptación**:

1. **Dado** la app recién instalada en iPhone o Android, **Cuando** se mira la pantalla de inicio, **Entonces** su icono es la cápsula con cara, entera y sin recortes, sea cual sea la forma que el teléfono da a los iconos.
2. **Dado** cualquier pantalla de la app que hoy muestra el logo (registro, inicio de sesión, inicio, menú lateral, invitación, vista del médico, sin conexión, errores, cuenta en pausa), **Cuando** se abre, **Entonces** muestra el logo nuevo, legible en modo claro y en modo oscuro.
3. **Dado** el modo del teléfono del hijo, **Cuando** se instala o se ven sus dibujos de instalación, **Entonces** usa el logo nuevo.
4. **Dado** un aviso de toma o de cita, un correo de invitación o un PDF del historial, **Cuando** se recibe o se genera después del cambio, **Entonces** lleva el logo nuevo.
5. **Dado** la pestaña del navegador, **Cuando** está abierta la app o el sitio, **Entonces** el icono de la pestaña es el logo nuevo y se reconoce a 16 px.
6. **Dado** una liga del sitio compartida en un chat, **Cuando** se ve su tarjeta, **Entonces** la imagen usa el logo y el diseño nuevos.

---

### Historia de Usuario 4 - Quien se preocupa por sus datos entiende la privacidad (Prioridad: P2)

Antes de escribir información de salud de sus hijos, la persona lee «Privacidad y seguridad» y, si quiere, el aviso y los términos completos.

**Por qué esta prioridad**: la confianza es la razón de compra (Principio II), pero el contenido ya está publicado y correcto; aquí solo cambia su presentación.

**Prueba Independiente**: abrir las tres páginas, compararlas con su mock y comprobar que el texto completo es el de `legal/`.

**Escenarios de Aceptación**:

1. **Dado** Privacidad y seguridad, **Cuando** se lee, **Entonces** separa con claridad lo que PediTrack sí hace, lo que nunca hace, cómo protege la información y quién ayuda a dar el servicio (quién y para qué).
2. **Dado** el aviso o los términos, **Cuando** se toca una entrada del índice, **Entonces** la página baja a esa sección y la sección queda abierta.
3. **Dado** el teléfono, **Cuando** se abre un documento legal, **Entonces** sus primeras secciones están abiertas y las demás cerradas, y todas se pueden abrir, encontrar con el buscador de la página e imprimir.
4. **Dado** que faltan datos entre corchetes o la revisión del abogado, **Cuando** se intenta publicar en producción, **Entonces** la publicación se detiene, igual que hoy.

---

### Historia de Usuario 5 - Instalar, leer una guía o perderse (Prioridad: P3)

La persona sigue los pasos para instalar la app, lee una guía de organización o llega a una dirección que no existe.

**Por qué esta prioridad**: son las páginas con menos visitas; el blog, además, no se publica hasta que el dueño apruebe sus guías.

**Prueba Independiente**: abrir `/instalar`, `/blog` con guías de prueba, un artículo y una dirección inexistente, y compararlos con su mock.

**Escenarios de Aceptación**:

1. **Dado** Instalar, **Cuando** se sigue la columna de iPhone o la de Android, **Entonces** cada paso tiene su dibujo y nombra la dirección de la app, no la del sitio.
2. **Dado** guías marcadas como listas, **Cuando** se abre el blog, **Entonces** se ve el mock con la más reciente destacada; con una sola guía no quedan huecos.
3. **Dado** que ninguna guía está lista, **Cuando** se publica el sitio, **Entonces** no hay blog ni enlaces a él.
4. **Dado** una dirección que no existe, **Cuando** se abre, **Entonces** responde como no encontrada, con la cápsula dormida y enlaces a Funciones, Planes, Preguntas y el inicio.

### Casos Límite

- **App ya instalada con el icono viejo**: el teléfono puede tardar en cambiar el icono o conservar el anterior (el iPhone no lo cambia hasta reinstalar). La app sigue funcionando igual y no pide reinstalar.
- **Correos ya enviados**: los que toman el logo de la app pasarán a mostrar el nuevo; ninguno debe quedar con la imagen rota.
- **Icono muy pequeño** (pestaña, avisos): si la cara no se distingue, se usa una versión simplificada de la misma cápsula, nunca el logo anterior.
- **Anchos intermedios** (600, 768, 900 y 1100 px): la página se acomoda como el mock abierto a ese ancho; ningún personaje ni texto queda cortado y no hay desplazamiento horizontal.
- **Texto agrandado al 200 %**: los títulos gruesos y los botones se reacomodan sin cortarse ni encimarse.
- **La letra de títulos no carga o tarda**: se lee todo con la letra de respaldo y la página no brinca al llegar la nueva.
- **Letras del español**: los títulos muestran bien acentos, «ñ», «¿» y «¡».
- **Lector de pantalla**: los muñequitos son adorno y no se anuncian; el nombre de la marca se lee una vez.
- **Reducir movimiento**: si el mock anima algo, queda quieto para quien lo pidió en su dispositivo.
- **Documentos legales con más o menos secciones** que el mock: la plantilla se adapta sin cambiar el diseño.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

**Diseño del sitio**

- **FR-001**: Todas las páginas del sitio DEBEN verse como su mock en teléfono (390 px) y web (1440 px): estructura, orden, textos, colores y tamaños. Términos usa la plantilla `Legal`.
- **FR-002**: Entre esos anchos, cada página DEBE acomodarse como lo hace el mock abierto al mismo ancho, sin desbordes horizontales ni figuras cortadas, y mostrar un solo menú (el completo o el botón «Menú»), nunca los dos.
- **FR-003**: Todas las páginas DEBEN compartir el encabezado y el pie del mock. El menú conserva los enlaces de hoy (Funciones, Planes, Familia, Privacidad y Preguntas) y marca la página actual; «Familia» lleva a su sección de la portada y nunca se marca como página actual.
- **FR-004**: Los colores DEBEN salir de la paleta de la app. La versión mango queda descartada y no se guarda en el repositorio.
- **FR-005**: Los títulos y el nombre de la marca DEBEN usar la letra redonda del mock; el resto del texto conserva la letra actual. Las dos se sirven desde el propio sitio.
- **FR-006**: Los personajes DEBEN salir de una sola familia de cápsulas, la misma del logo, y conservar su aspecto (ropa, pelo, piel) en todas las páginas.
- **FR-007**: El sitio nuevo DEBE sustituir por completo al anterior: ninguna página publicada mezcla los dos diseños.

**Contenido**

- **FR-008**: El H1 de la portada DEBE ser «Lo que dijo el pediatra, siempre a la mano», el del mock (decisión del dueño, 2026-12-29). Sustituye a «App para registrar los medicamentos y el historial médico de tus hijos», cuyas palabras de búsqueda pasan al primer párrafo (FR-009). Los H1 de las demás páginas no cambian.
- **FR-009**: Las seis frases de búsqueda de la spec 080 DEBEN seguir presentes en el texto visible del sitio, y las que dejan de estar en un encabezado de la portada («app para registrar los medicamentos», «historial médico», «expediente médico familiar») DEBEN aparecer en sus primeros párrafos o en la sección de familia. Los títulos y las descripciones que ve Google no cambian.
- **FR-010**: Precios, funciones por plan, preguntas y respuestas DEBEN seguir teniendo un solo origen, comprobado contra la app; el rediseño no los copia a otro lugar.
- **FR-011**: El texto de los documentos legales NO DEBE cambiar con el rediseño: el aviso y los términos se muestran completos y literales. «Privacidad y seguridad» puede acomodar sus frases en título y explicación, como el mock, sin quitar ni agregar compromisos.
- **FR-012**: El aviso «PediTrack es una herramienta de registro y recordatorio; no sustituye la consulta ni el criterio de tu médico» DEBE seguir en el pie de todas las páginas, aunque el mock no lo dibuje ahí (Principio I).
- **FR-013**: El pie DEBE conservar los enlaces de contacto y redes cuando estén configurados, y el enlace a Preguntas, con el estilo del mock; sin configurar, no se dibujan.
- **FR-014**: Los textos y los dibujos NO DEBEN interpretar datos de salud ni prometer resultados (Principio I): las tomas dicen «Tomada» o «Sin marcar», como en la app, y las marcas de estatura son solo recuerdos con edad, sin valorar el crecimiento.
- **FR-015**: Los datos que aparecen en los dibujos DEBEN ser inventados, nunca de una familia real.

**Logo único**

- **FR-016**: La cápsula con cara DEBE sustituir al logo anterior en todos los lugares del sitio y de la app: encabezados, pantallas que lo muestran, icono de la pestaña, iconos de instalación de la app y del teléfono del hijo, dibujos de instalación, avisos, correos y PDF.
- **FR-017**: El logo DEBE tener una sola definición de forma y colores para la app y el sitio, y una prueba DEBE fallar si se separan.
- **FR-018**: El logo DEBE tener versión para fondo claro y para fondo oscuro, y otra para tamaños muy pequeños; en los iconos que el teléfono recorta, la cápsula queda completa dentro de la zona segura.
- **FR-019**: Donde la app muestra el nombre «PediTrack» junto al logo, DEBE usar la misma letra redonda que el sitio. Es el único lugar de la app donde se usa: títulos, botones y pantallas de la app no cambian.
- **FR-020**: El logo nuevo en la app y en el sitio DEBE llegar en la misma entrega.
- **FR-021**: Las imágenes para compartir de todas las páginas DEBEN rehacerse con el logo y el diseño nuevos.
- **FR-022**: Al terminar, NO DEBE quedar ninguna copia en uso del logo anterior, salvo en documentos históricos (specs y sus referencias).

**Lo que se conserva**

- **FR-023**: Direcciones, anclas ya publicadas, títulos y descripciones para buscadores, datos estructurados (incluidas las migas de pan), mapa del sitio y redirecciones DEBEN seguir igual que hoy.
- **FR-024**: El sitio DEBE seguir sin cookies, rastreadores, formularios ni peticiones a terceros, y todo su contenido DEBE leerse sin ejecutar scripts.
- **FR-025**: El sitio DEBE cumplir el contraste mínimo de 4.5:1 (3:1 en texto grande), poder usarse solo con teclado con el foco visible, conservar «Saltar al contenido» y tener zonas de toque de al menos 44 px. Si un color del mock no cumple, se ajusta y se anota como desviación.
- **FR-026**: Los bloqueos de publicación en producción (corchetes, correos vacíos, revisión del abogado) DEBEN seguir vigentes.
- **FR-027**: Las pruebas automáticas del sitio DEBEN cubrir las páginas nuevas a 390 y 1440 px, y a 900 px la ausencia de desbordes, en los dos navegadores que hoy se prueban; las de la app que comprueban el logo se actualizan.

### Qué cambia de la spec 080

| Spec 080 | Ahora |
|---|---|
| Los mocks de `specs/080-sitio-publico/referencia/` mandan | Mandan los de `specs/112-rediseno-sitio/referencia/`. Los anteriores quedan como historia. |
| FR-005: migas de pan visibles en las páginas interiores | No se dibujan, como en el mock; siguen en los datos para buscadores. El artículo conserva el enlace «Todas las guías». |
| FR-014: H1 de la portada según la tabla de SEO | El del mock nuevo (FR-008); el título y la descripción que ve Google no cambian. |
| FR-015: cada frase de búsqueda en un encabezado concreto | Se conservan en el texto (FR-009). |
| SC-005: crear cuenta a un toque desde cualquier página | Un toque desde el inicio, Planes, Preguntas, el blog y los artículos; dos como máximo desde las demás, a través de Planes o del inicio, como en el mock. |
| Tableta con mock propio solo en el inicio | Todas se comparan con el mock abierto a ese ancho (FR-002). |

### Entidades Clave

- **Logo**: la cápsula con cara, con sus versiones (fondo claro, fondo oscuro, tamaño pequeño, icono con zona segura) y el nombre. Un solo origen para los dos productos.
- **Personaje**: abuela, papá, mamá, Sofía, Mateo y Leo. Cada uno con su aspecto fijo y dos gestos: ojos abiertos y cerrados.
- **Página del sitio**: las de la spec 080, sin cambios en sus datos.
- **Hijo de ejemplo**: nombre, edad y datos inventados para la ficha de la portada.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Puestas lado a lado con su mock a 390 y a 1440 px, las 11 clases de página (inicio, funciones, planes, instalar, privacidad, preguntas, blog, artículo, aviso, términos y 404) coinciden sección por sección; toda diferencia está en `referencia/desviaciones.md` con su motivo.
- **SC-002**: Cero desbordes horizontales y cero figuras o textos cortados en todas las páginas a 390, 600, 768, 900, 1100 y 1440 px.
- **SC-003**: En un teléfono de gama media con red 4G, la portada muestra su contenido principal en menos de 2.5 s y no salta al cargar.
- **SC-004**: Las auditorías automáticas de velocidad, accesibilidad, buenas prácticas y buscadores de cada página dan 95 o más sobre 100, como hoy.
- **SC-005**: El logo nuevo aparece en el 100 % de los lugares de la app y del sitio donde hoy hay logo, y una búsqueda del anterior no encuentra ninguno en uso.
- **SC-006**: Instalada en un iPhone y en un Android reales, el icono de la app se ve completo y se reconoce en la pantalla de inicio.
- **SC-007**: El 100 % de las direcciones y anclas publicadas hoy siguen funcionando, con los mismos títulos y descripciones para buscadores.
- **SC-008**: Cero peticiones a terceros y cero cookies al cargar cualquier página del sitio.
- **SC-009**: El texto del aviso de privacidad y de los términos es idéntico, palabra por palabra, antes y después del rediseño.

## Supuestos

- **Alcance en la app**: solo cambia el logo (y la letra del nombre junto a él). Las pantallas, colores, títulos y personajes de la app no se rediseñan aquí; los muñequitos se quedan en el sitio.
- **El sitio aún no está en producción**: solo existe en su vista previa de DEV, así que no hay posición en buscadores que perder ni visitantes que avisar.
- **Mock contra spec 080**: donde el mock omite algo que exigen los principios del proyecto o la accesibilidad (aviso médico del pie, «Saltar al contenido», enlaces de contacto), se conserva y se anota como desviación.
- **Términos**: no tiene mock propio porque usa la plantilla del aviso.
- **Pendientes entre corchetes**: el mock de Privacidad los omite para verse limpio; el sitio real sigue mostrándolos en la vista previa y bloqueando producción hasta que el dueño los complete.
- **Dibujos, no capturas**: las pantallas de la app siguen dibujadas. Cambiarlas por capturas reales sigue en `BACKLOG.md`.
- **Letra de títulos**: tiene licencia abierta que permite servirla desde el sitio y usarla en el logo; se comprueba en el plan.
- **Avisos en Android**: el símbolo pequeño de la barra de estado usa hoy el mismo icono que el aviso; hacerle uno propio de un solo color queda fuera de esta entrega.

### Fuera de alcance

- Registrar el logo ante el IMPI (lo decide y tramita el dueño).
- Publicar las guías del blog, completar los textos legales o lanzar el sitio en producción.
- Animaciones nuevas que no estén en el mock.
- Cambiar textos legales, precios o funciones.
