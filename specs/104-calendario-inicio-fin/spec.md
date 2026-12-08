# Especificación de Funcionalidad: Inicio y fin visibles en el calendario del tratamiento

**Rama de la Funcionalidad**: `feature/104-calendario-inicio-fin`

**Creado**: 2026-12-08

**Estado**: Borrador — aclaración resuelta el 2026-12-08 (tarjeta del día elegido: siempre)

**Entrada**: Descripción del usuario: «Calendario: inicio y fin visibles» (BACKLOG, «Pendientes de decisión · Diseño», anotado 2026-09-30 y decidido el 2026-12-08: sí se hace). El diseño es el **Turno 2 del calendario** de Claude Design (`Calendario inicio y fin PediTrack.dc.html`, handoff `design_handoff_calendario_inicio_fin`), guardado tal cual en `referencia/`: `README.md` (medidas), `referencia-telefono.html` (390 px, semana y mes), `referencia-web.html` (1280 px), `referencia-casos.html` (casos 1 a 7), `reglas-marcas.js` (reglas) y `tokens.json`. Por la regla del proyecto **el mock manda**: se construye tal cual y cada desviación se lista con su motivo.

**Antecedentes**: la spec 019 creó el calendario único de la consulta; la spec 020 dibujó el inicio y el fin de cada medicamento como círculos rellenos de su color; la spec 022 (rebranding, «Turno 1») los quitó de la vista porque su diseño no los traía, y desde entonces solo están en el nombre accesible del día («inicio de…», «fin de…», «inicio y fin de…»). Esta spec los vuelve a dibujar con el diseño nuevo.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Ver qué día empieza y qué día termina cada medicamento (Prioridad: P1)

El padre abre el detalle de una consulta y, en el calendario del tratamiento, ve al pie de la píldora del día una **etiqueta de texto** «Inicio», «Fin» o «Un día» con el **color del medicamento**. Así sabe, sin abrir cada tarjeta, cuándo empezó y cuándo termina cada medicamento, también en un tratamiento que se finalizó antes de tiempo o que se recorrió.

**Por qué esta prioridad**: es lo pedido; sin ello el calendario solo dice qué días hay tomas, no dónde empieza y acaba cada medicamento.

**Prueba Independiente**: abrir una consulta con varios medicamentos de fechas distintas (como el ejemplo del mock: Amoxicilina, Paracetamol y Ambroxol empiezan el 19; Loratadina finalizada el 20; Ibuprofeno de un solo día el 21; Salbutamol empieza el 22) y comprobar, al ancho del mock (390 y 1280 px), etiqueta por etiqueta contra `referencia/`.

**Escenarios de Aceptación**:

1. **Dado** un medicamento cuya primera toma es el 19 y la última el 25, **Entonces** el 19 lleva la etiqueta «Inicio» y el 25 «Fin», ambas de su color; los días de en medio no llevan etiqueta.
2. **Dado** un medicamento de un solo día (primera y última toma el mismo día), **Entonces** ese día lleva «Un día» (no «Inicio» y «Fin»).
3. **Dado** un día en que termina un medicamento y empieza otro, **Entonces** lleva dos etiquetas apiladas, «Inicio» arriba y «Fin» abajo, cada una con su color.
4. **Dado** dos o tres medicamentos que empiezan el mismo día, **Entonces** lleva **una sola** etiqueta «Inicio» dividida en tiras iguales de izquierda a derecha, en el orden de los medicamentos (el mismo orden de los puntos); igual con «Fin» y «Un día».
5. **Dado** la web, **Entonces** la etiqueta agrega los números de los medicamentos, como la leyenda: «Inicio 1·2·3», «Fin 4», «Un día 5»; el teléfono solo dice «Inicio», «Fin» o «Un día».
6. **Dado** un tratamiento finalizado antes de tiempo (spec 016), **Entonces** su «Fin» va en el día en que se finalizó y los días siguientes ya no están dentro de su tratamiento.
7. **Dado** un tratamiento recorrido (spec 020), **Entonces** su «Fin» va en la nueva última toma.
8. **Dado** el día elegido (fondo tinta), **Entonces** sus etiquetas conservan el color del medicamento y ganan un aro claro de 1.5 px (`#a5f3fc`) que las separa del fondo.
9. **Dado** hoy (con su aro fino de tinta), **Entonces** sus etiquetas quedan dentro del aro, a 3 px del borde.
10. **Dado** una semana en la que algún día lleva etiquetas, **Entonces** todas las píldoras de esa semana crecen al mismo alto, según el día con más etiquetas: teléfono 56 / 73 / 91 / 109 px (0 a 3 etiquetas), web 60 / 76 / 97 / 118 px; una semana sin etiquetas conserva el alto de hoy.
11. **Dado** el teléfono, **Entonces** las etiquetas se ven en la vista de **semana** y en la de **mes** («Ver mes» / «Ver semana»); en la web, en el mes.

---

### Historia de Usuario 2 - Inicio y fin dichos con palabras (accesibilidad) (Prioridad: P1)

Quien usa lector de pantalla, o no distingue los colores, sabe igual qué medicamento empieza o termina cada día: el nombre del día lo dice con palabras, y la etiqueta nunca depende solo del color.

**Por qué esta prioridad**: es requisito del proyecto (nunca solo el color; contraste mínimo) y ya existía con la spec 020.

**Prueba Independiente**: recorrer el calendario con el lector de pantalla y leer el nombre de cada día con etiquetas.

**Escenarios de Aceptación**:

1. **Dado** el 19 elegido, en que empiezan tres medicamentos, **Entonces** el día se anuncia como «19 de octubre, elegido, inicio de Amoxicilina, Paracetamol y Ambroxol» (orden: fecha, hoy, elegido, inicio de…, fin de…, inicio y fin de…).
2. **Dado** el fin de un tratamiento finalizado antes de tiempo, **Entonces** el nombre dice «fin de Loratadina (finalizado)».
3. **Dado** las etiquetas, **Entonces** no son tocables ni se anuncian aparte: el día entero sigue siendo un solo botón.
4. **Dado** cualquier color de medicamento, **Entonces** el texto blanco de la etiqueta tiene contraste ≥ 4.5:1 y la etiqueta ≥ 3:1 contra la píldora pálida; en el día elegido el aro claro da ≥ 3:1 contra la tinta.

---

### Historia de Usuario 3 - Cómo leer el calendario y la leyenda (Prioridad: P2)

En la web, la tarjeta «Cómo leer el calendario» explica las etiquetas nuevas. En el teléfono, bajo el calendario, la leyenda de los medicamentos dice cuál se finalizó antes y cuándo.

**Por qué esta prioridad**: ayuda a entender la marca, pero la etiqueta ya se explica sola con su texto.

**Prueba Independiente**: comparar la tarjeta de la web y la leyenda del teléfono con `referencia/`.

**Escenarios de Aceptación**:

1. **Dado** la web, **Entonces** «Cómo leer el calendario» conserva sus tres filas y, separadas por una línea de 1 px `#cffafe`, agrega tres: «Inicio: el primer día del medicamento», «Fin: el último día del medicamento» y «Un día: empieza y termina el mismo día», cada una con su muestra (84 × 18 px, en `#0e7490`, `#7c3aed` y `#78350f`), y el texto de ayuda del mock («El color de la etiqueta es el del medicamento. Si hay varios el mismo día, la etiqueta lleva sus números, como en la leyenda. Si finalizas un tratamiento antes, el fin queda en el día en que lo finalizaste.»).
2. **Dado** el teléfono, **Entonces** bajo el calendario va la leyenda de los medicamentos en dos columnas (círculo de 24 px con su número y el nombre) y el medicamento finalizado antes de tiempo dice «finalizado el 20 oct».

---

### Historia de Usuario 4 - El día elegido dice qué empieza y qué termina (Prioridad: P3)

Debajo del calendario, el día elegido se muestra siempre en una tarjeta con su título («Lunes 19 oct») y, si ese día algo empieza o termina, filas «Inicio», «Fin» y «Un día» con los medicamentos numerados («1 Amoxicilina, 2 Paracetamol y 3 Ambroxol»).

**Por qué esta prioridad**: repite con palabras lo que dicen las etiquetas; útil, pero el calendario ya cumple sin ella.

**Prueba Independiente**: elegir el 19 y comparar el bloque con `referencia/`.

**Escenarios de Aceptación**:

1. **Dado** un día elegido con inicios o fines, **Entonces** se muestra la tarjeta del mock (blanca, radio 22, relleno 14 × 16; título 16/900; filas con la columna «Inicio / Fin / Un día» de 52 px en 800 y los medicamentos en 15/600).
2. **Dado** un día elegido sin inicios ni fines, **Entonces** la tarjeta va igual, solo con su título (decidido por el dueño, 2026-12-08: opción A, «siempre»).
3. **Dado** cualquier día elegido, **Entonces** la tarjeta **reemplaza al título del día** que hay hoy sobre las tarjetas de los medicamentos (spec 023), y esas tarjetas siguen debajo, como hoy; el título sigue el formato del mock («Lunes 19 oct»).
4. **Dado** que el padre elige otro día, **Entonces** la tarjeta cambia a ese día sin recargar.

---

### Casos Límite

- **Tres tipos el mismo día** (Inicio, Fin y Un día): el mock no lo dibuja; se aplica la misma regla (tres etiquetas apiladas en ese orden; 109 px en teléfono, 118 px en web).
- **Más de tres medicamentos con el mismo tipo el mismo día**: la etiqueta se divide en tantas tiras iguales como medicamentos (el mock dibuja hasta tres).
- **Siete o más medicamentos**: los colores se repiten (hay seis, spec 022); en la web los números de la etiqueta los distinguen; en el teléfono, el orden de las tiras y el nombre del día.
- **Pantalla de 360 px**: la celda mide 41.1 px y «Un día» (32.2 px a 11 px) cabe en la etiqueta de 35.1 px; el texto no se corta ni salta de línea.
- **Inicio o fin fuera del mes o de la semana a la vista**: la etiqueta solo aparece en el día que le toca; al cambiar de mes o semana aparece donde corresponda.
- **Día fuera del tratamiento**: sin píldora ni etiqueta, solo el número gris (como hoy).
- **Consulta «solo registro»** (spec 024) o sin calendario: no cambia nada (no hay calendario).
- **Marcar o desmarcar una toma**: no mueve el inicio ni el fin (se derivan de los días con tomas, no de si se dieron); **finalizar** o **recorrer** sí, y el calendario se actualiza sin recargar, como hoy.
- **Sin conexión** (spec 067): el calendario se ve con lo que ya está guardado, igual que hoy; la etiqueta no pide datos nuevos.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: El calendario DEBE dibujar, al pie de la píldora del día, una etiqueta por cada tipo que ocurra ese día, en este orden: **Inicio** (medicamentos cuya primera toma es ese día y la última no), **Fin** (última toma ese día y la primera no) y **Un día** (primera y última toma ese día). Nunca una etiqueta por medicamento.
- **FR-002**: El **fin** de un medicamento DEBE ser su último día con toma; si se finalizó antes (spec 016), el día en que se finalizó; si se recorrió (spec 020), su nueva última toma. El **inicio** es su primer día con toma.
- **FR-003**: Cada etiqueta DEBE llevar el color del medicamento; si varios comparten tipo ese día, DEBE dividirse en tiras iguales de izquierda a derecha en el orden de los medicamentos (1 a N, el mismo de los puntos).
- **FR-004**: El texto DEBE ser «Inicio», «Fin» o «Un día» en el teléfono, y agregar los números de los medicamentos separados por «·» en la web («Inicio 1·2·3»); texto blanco, sin saltos de línea.
- **FR-005**: Las medidas DEBEN ser las del mock (`referencia/README.md`, §2 y §3): etiqueta de 15 px de alto, radio 8, texto 11/15 800 en el teléfono; 18 px, radio 9, texto 12/18 800 en la web; a 3 px de los lados y del pie, 3 px entre etiquetas.
- **FR-006**: Todas las píldoras de una misma semana DEBEN tener el mismo alto, dado por el día con más etiquetas: con 0, 1, 2 o 3 etiquetas, teléfono 56 / 73 / 91 / 109 px y web 60 / 76 / 97 / 118 px.
- **FR-007**: En el día elegido las etiquetas DEBEN llevar además un aro de 1.5 px `#a5f3fc`; en hoy DEBEN quedar dentro del aro de tinta.
- **FR-008**: El nombre accesible de cada día DEBE seguir el orden «fecha, hoy, elegido, inicio de…, fin de…, inicio y fin de…», con los nombres unidos por comas e «y», y «(finalizado)» tras el nombre del medicamento finalizado antes de tiempo. Las etiquetas DEBEN quedar ocultas para el lector de pantalla y no ser tocables.
- **FR-009**: En la web, «Cómo leer el calendario» DEBE agregar las tres filas nuevas, la línea separadora y el texto de ayuda del mock (Historia 3, escenario 1).
- **FR-010**: En el teléfono, bajo el calendario, DEBE ir la leyenda de los medicamentos en dos columnas con «finalizado el <día mes>» en el medicamento finalizado antes de tiempo (Historia 3, escenario 2).
- **FR-011**: Lo demás del calendario (puntos, día elegido, hoy, flechas, encabezado, «Ver mes» / «Ver semana», colores por medicamento) DEBE quedar como en el mock; donde el mock mide distinto de la app de hoy (p. ej. título del mes de la web 22/900, flechas de radio 12, sombra de la tarjeta `0 10px 28px rgba(4,37,43,.10)`, «Ver mes» 15/800), manda el mock y la diferencia se lista en el plan.
- **FR-012**: No se usan rojo, verde ni ámbar con sentido, ni iconos de alerta: «Inicio» y «Fin» son datos, no avisos (Principio I).
- **FR-013**: El inicio y el fin DEBEN salir de lo que el detalle de la consulta ya trae (las tomas de cada medicamento y si se finalizó); no se agrega nada al servidor ni a la base.
- **FR-014**: Bajo el calendario, el día elegido DEBE mostrarse **siempre** en la tarjeta de la Historia 4, en lugar del título del día de hoy: su título y, si ese día algo empieza o termina, las filas «Inicio», «Fin» y «Un día» con los medicamentos numerados; las tarjetas de los medicamentos siguen debajo.

### Entidades Clave

- **Marca de un día** (derivada, no se guarda): para un día y un medicamento, si es su inicio, su fin, ambos («un día») o ninguno. Ya existe en la app desde la spec 020 (se usa en el nombre accesible del día).
- **Etiqueta del día** (derivada): un tipo (Inicio, Fin, Un día) y los medicamentos de ese tipo en ese día, en su orden.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: En una consulta como la del mock, el padre señala el día de inicio y el de fin de cada medicamento solo mirando el calendario, sin abrir ninguna tarjeta, en el 100 % de los medicamentos.
- **SC-002**: A 390 px y a 1280 px, el calendario coincide con `referencia/` sección por sección (etiquetas, altos de fila, día elegido, hoy, leyenda, «Cómo leer el calendario»); cada diferencia que quede está listada con su motivo.
- **SC-003**: Los seis colores de medicamento cumplen ≥ 4.5:1 con texto blanco y ≥ 3:1 contra la píldora; en el día elegido, el aro cumple ≥ 3:1 contra la tinta.
- **SC-004**: A 360 px ninguna etiqueta se corta, salta de línea o se sale de su píldora, y no aparece desplazamiento horizontal.
- **SC-005**: Con lector de pantalla, cada día con inicio o fin anuncia qué medicamentos empiezan y terminan, con «(finalizado)» donde aplica, en el 100 % de los casos 1 a 7 del mock.
- **SC-006**: Finalizar o recorrer un tratamiento mueve su «Fin» al día correcto sin recargar la página.

## Supuestos

- Si el día elegido es hoy, el título de la tarjeta conserva la palabra «Hoy» como el título actual (spec 023); el mock no dibuja ese caso. Se confirma en el plan al comparar con el mock.

- El mock (`referencia/`) es la fuente de verdad; donde difiere de `design-tokens.md` manda el mock, salvo mínimos de accesibilidad, que se señalan.
- El área táctil de un día a 360 px es 41.1 × 56 px (menor que 44 px de ancho); **ya es así hoy** con las 7 columnas y el mock la conserva. Se señala, no se cambia en esta spec.
- La leyenda del teléfono con «finalizado el…» la trae el mock; hoy el teléfono no tiene leyenda bajo el calendario. Se construye por la regla «el mock manda».
- Solo cambia el frontend (calendario del detalle de la consulta, en sus dos diseños); el detalle ya trae las tomas y el estado de finalizado. No hay migración ni endpoint nuevo.
- El PDF del historial (spec 050), la vista del hijo (spec 047) y el inicio no tienen este calendario: quedan fuera.
- Las pruebas E2E recorren los casos en 390 y 1280 px, como el resto de la app (Principio VI).
- Depende de: specs 016 (finalizar), 019 (calendario), 020 (recorrer y marcas de inicio/fin), 022 (diseño del calendario), 023 (día elegido de la página), 056 (semana y mes en el teléfono).
