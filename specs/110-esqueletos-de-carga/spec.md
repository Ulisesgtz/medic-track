# Especificación de Funcionalidad: Un solo esqueleto de carga y espacio reservado

**Rama de la Funcionalidad**: `feature/110-esqueletos-de-carga`

**Creado**: 2026-12-27

**Estado**: Borrador, sin preguntas abiertas; falta la revisión del dueño

**Entrada**: Descripción del usuario: "Un solo esqueleto de carga por pantalla y espacio reservado (reglas 7 y 10 de la
revisión de interfaz), empezando por la ficha del niño y después las listas de doctores y de ligas para el médico."

## Contexto

Al abrir la ficha de un niño, la pantalla se arma a pedazos: tres «Cargando…» en texto, varios bloques grises y, entre
ellos, secciones que no avisan nada y aparecen de golpe empujando lo que había debajo. Un padre que va a tocar algo
puede terminar tocando otra cosa.

Se midió con la app compilada, en Chromium, retrasando a propósito cada respuesta (0.7 s la primera y 0.25 s más cada
una) para ver el orden de llegada. Ficha de un niño con consultas, cita, medicamento «en caso de», rutinas y documentos:

| | Teléfono (390 px) | Web (1280 px) |
|---|---|---|
| Avisos de carga a la vez (textos y bloques) | 6 | 6 |
| Alto del contenido, del encabezado listo al final | 1,911 → 3,363 px | 1,722 → 2,754 px |
| Veces que cambia el alto en ese tramo | 8 | 7 |
| Cuánto baja el índice de secciones ya visible | 502 px | 228 px |
| Desplazamiento acumulado (0.1 o menos se considera bueno) | 0.09 | 0.27 |

Con la ficha vacía el desplazamiento es 0.25 y 0.29. En web, 0.22 lo causa la barra lateral, que llega con la cuenta y empuja
toda la pantalla 280 px. (Cifras corregidas en el plan: las primeras incluían un salto falso.) El detalle, las demás pantallas y el inventario completo están en
[referencia/inventario.md](referencia/inventario.md).

El inicio ya resuelve esto desde la spec 055: un esqueleto con la forma de la pantalla. Esta spec lleva esa idea a las
demás pantallas.

**Términos.** *Esqueleto*: formas grises con el tamaño aproximado de lo que va a llegar. *Contenido*: lo que el padre
puede leer o tocar; el esqueleto no es contenido.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - La ficha del niño carga sin saltos (Prioridad: P1)

Un padre abre la ficha de su hijo con mala señal. Ve de inmediato la forma de la pantalla y después el contenido. Lo que
ya puede leer o tocar se queda en su lugar mientras llega lo demás.

**Por qué esta prioridad**: es la pantalla que más se arma a pedazos (unas quince consultas de datos) y donde se marcan
las tomas; un salto ahí puede hacer que se toque el botón equivocado.

**Prueba Independiente**: abrir la ficha con respuestas lentas, a 390 px y a 1280 px, con un niño con datos y otro sin
datos, y comprobar que hay un solo esqueleto y que ningún contenido visible cambia de lugar.

**Escenarios de Aceptación**:

1. **Dado** un niño con datos en todas sus secciones y respuestas lentas, **Cuando** se abre su ficha, **Entonces** se ve
   un solo esqueleto con la forma de la ficha, y ningún «Cargando…» en texto.
2. **Dado** que «Hoy» ya se ve, **Cuando** llegan «En caso de», el tratamiento o la próxima cita, **Entonces** ninguna
   sección que ya se veía cambia de lugar.
3. **Dado** un niño sin medicamentos «en caso de», sin tratamiento y sin cita, **Cuando** termina la carga, **Entonces**
   no queda ningún hueco en el lugar de esos bloques.
4. **Dado** que los documentos aún no llegan, **Cuando** su lugar ya está a la vista, **Entonces** se ve su esqueleto y no
   el título solo, ni «Aún no hay documentos».
5. **Dado** que la bitácora falla y lo demás responde, **Cuando** termina la carga, **Entonces** las demás secciones se ven
   completas y el esqueleto no se queda para siempre.
6. **Dada** la ficha en web, **Cuando** carga, **Entonces** el esqueleto tiene dos columnas; en teléfono tiene una, con
   el orden del teléfono y la barra de «Nueva consulta» sin tapar contenido.
7. **Dado** que los datos ya están guardados en el dispositivo, **Cuando** se abre la ficha, **Entonces** se ven los datos
   directamente, sin pasar por el esqueleto.

---

### Historia de Usuario 2 - Doctores y ligas para el médico cargan sin saltos (Prioridad: P2)

Un padre abre su lista de doctores para llamar, o las ligas de su hijo para cortar una. La lista aparece en el lugar que
anunciaba el esqueleto y no se mueve cuando ya va a tocarla.

**Por qué esta prioridad**: son listas donde se toca rápido. La de doctores ya tiene esqueleto, pero el enlace «Agregar
desde tus consultas» llega después y la empuja 68 px. La de ligas no muestra nada hasta que llega.

**Prueba Independiente**: abrir cada lista con respuestas lentas, en los dos diseños, llena y vacía.

**Escenarios de Aceptación**:

1. **Dado** que hay nombres en las consultas que no están en la lista, **Cuando** se abre Doctores, **Entonces** el enlace
   «Agregar desde tus consultas» no empuja doctores que ya se ven.
2. **Dado** que las ligas tardan, **Cuando** se abre «Liga para el médico», **Entonces** hay un esqueleto en el lugar de
   la lista, y no un espacio en blanco.
3. **Dado** un niño sin ligas, **Cuando** la lista aún carga, **Entonces** no se dice que no hay ligas hasta saberlo.
4. **Dadas** las dos pantallas en web, **Cuando** cargan, **Entonces** el esqueleto ocupa las mismas columnas que el
   contenido.

---

### Historia de Usuario 3 - El resto de la app carga igual (Prioridad: P3)

Quien recorre la app ve siempre la misma forma de esperar, en cualquier pantalla y desde que la abre.

**Por qué esta prioridad**: da consistencia, pero cada una de estas pantallas espera pocas consultas y salta menos.

**Prueba Independiente**: recorrer las pantallas marcadas «Historia 3» en el inventario con respuestas lentas y comprobar
que ninguna muestra un texto de carga ni un cuerpo en blanco.

**Escenarios de Aceptación**:

1. **Dada** cualquier pantalla del inventario, **Cuando** espera sus datos, **Entonces** muestra un esqueleto con su
   forma, en vez de «Cargando…» o de un encabezado gris con el cuerpo vacío.
2. **Dada** una persona con sesión, **Cuando** abre la app en una pantalla, **Entonces** no ve primero una pantalla con
   «Cargando…» y después el esqueleto.
3. **Dada** una cuenta gratis con medicinas guardadas, **Cuando** el inicio espera el botiquín, **Entonces** esa fila no
   dice «Plan completo» ni abre el aviso de planes.
4. **Dado** un formulario cuyas opciones aún cargan (síntomas, tipos de actividad), **Cuando** llegan, **Entonces** los
   campos de abajo no se mueven.

### Casos Límite

- **Una sección tarda mucho más que las demás**: si pasan 3 segundos sin que llegue nada más, deja de detener a las otras;
  conserva su lugar reservado y su esqueleto hasta que responda.
- **Contenido más alto o más bajo que lo reservado** (muchas tomas en «Hoy», lista larga): el ajuste solo mueve
  esqueleto, nunca contenido que ya se veía.
- **Sin conexión y sin datos guardados**: se ve «Esta pantalla necesita conexión.» como hoy (spec 067), no un esqueleto
  sin fin.
- **Actualizar con datos en pantalla** (deslizar hacia abajo, refresco automático): los datos se quedan; el esqueleto no
  vuelve.
- **Se toca una sección en el índice mientras carga**: la pantalla queda en esa sección cuando termina la carga.
- **Pasar de un hijo a otro**: nunca se ven datos del anterior bajo el nombre del nuevo.
- **Cuidador o Tutor de solo lectura**: el esqueleto no reserva lugar para botones que esa persona no tiene.
- **Letra grande del sistema (200 %)**: el esqueleto no se corta ni desborda a lo ancho.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

**Un solo esqueleto**

- **FR-001**: Cada pantalla DEBE mostrar un único esqueleto continuo mientras espera sus datos, con la forma de su
  contenido, y NO DEBE mostrar textos de carga visibles.
- **FR-002**: Todos los esqueletos DEBEN compartir la misma apariencia: mismas formas, color y esquinas, documentados en
  `design-tokens.md`. Los que ya existen se adaptan a ella.
- **FR-003**: Si los datos ya están en el dispositivo, la pantalla DEBE mostrarlos sin pasar por el esqueleto.

**Espacio reservado**

- **FR-004**: Un contenido que ya se ve NO DEBE cambiar de lugar porque llegue otro dato de la carga inicial. La única
  excepción es la sección tardía de FR-008, cuyo tamaño real no se conoce.
- **FR-005**: El encabezado DEBE ocupar el mismo alto cargando que cargado, incluida la inicial del niño (hoy la ficha
  sube 18 px en teléfono y 24 px en web cuando llega).
- **FR-006**: La ficha DEBE revelar su contenido de arriba hacia abajo: una sección aparece cuando ya llegó y también todas
  las que van antes en su columna, salvo lo que dice FR-008. «Hoy» DEBE aparecer en cuanto llega, sin esperar a las de abajo.
  En teléfono, mientras «Hoy» no llega solo se ve su esqueleto, alto, sin nada debajo (salvo FR-008). **Decisión del dueño, 2026-12-27: en teléfono, «Hoy» alta con renglones grises; sustituye los 240 px del dibujo aprobado.**
- **FR-007**: Los bloques que pueden no existir («En caso de», tratamiento, próxima cita) NO DEBEN dejar hueco cuando no
  existen, ni aparecer empujando contenido cuando sí existen.
- **FR-008**: Si pasan 3 segundos sin que llegue ninguna sección, las que faltan NO DEBEN seguir deteniendo a las demás, y
  DEBEN conservar su lugar reservado.
- **FR-020**: En web, la barra lateral DEBE tener su lugar reservado desde que se abre la pantalla.
- **FR-009**: «Resumen del día» de la ficha web NO DEBE tener esqueleto, porque se quitará en la spec de limpieza. Mientras
  siga ahí, DEBE aparecer al final de su columna, sin empujar contenido que ya se ve.

**Nada falso mientras carga**

- **FR-010**: Mientras un dato no llega, la app NO DEBE afirmar que está vacío, que falló, cuántos hay, ni que requiere el
  plan completo.
- **FR-011**: Si una sección falla, DEBE mostrar lo mismo que muestra hoy al fallar, sin afectar a las demás.
- **FR-012**: El esqueleto NO DEBE contener texto, cifras ni colores con significado (verde, ámbar), en cumplimiento del
  Principio I.

**Accesibilidad y apariencia**

- **FR-013**: La carga DEBE anunciarse una sola vez por pantalla a los lectores de pantalla, con un texto que diga qué se
  carga; las formas grises NO DEBEN leerse una por una.
- **FR-014**: La llegada del contenido NO DEBE mover el foco del teclado ni del lector de pantalla.
- **FR-015**: Los esqueletos DEBEN ser fijos, sin parpadeo ni brillo, tenga o no la persona activado el movimiento
  reducido. (Hoy el de la sección «Ficha» parpadea siempre.)
- **FR-016**: Los esqueletos DEBEN distinguirse del fondo en tema claro y oscuro, sin destellos claros en el oscuro.
- **FR-017**: Web (≥ 900 px) y teléfono DEBEN tener cada uno el esqueleto de su propio diseño, y solo se dibuja uno.

**Alcance por historia**

- **FR-018**: La Historia 1 DEBE cubrir la ficha del niño; la 2, Doctores y «Liga para el médico» (la pantalla del padre);
  la 3, las demás pantallas marcadas en el inventario.
- **FR-019**: Las piezas de la ficha que también se usan en «Mi día» y en el perfil compartido NO DEBEN empeorar ahí al
  entregar la Historia 1.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

Se miden con respuestas lentas, a 390 px y a 1280 px, igual que la tabla del Contexto.

- **SC-001**: En la ficha, 0 contenidos visibles cambian de lugar durante la carga inicial, con el niño lleno y vacío (sin
  secciones tardías).
- **SC-002**: El desplazamiento acumulado de la ficha, de Doctores y de «Liga para el médico» es de 0.1 o menos en los dos
  diseños (hoy llega a 0.29, 0.20 y 0.18).
- **SC-003**: En la ficha hay 1 aviso de carga a la vez, contra 6 hoy, y 1 solo anuncio para lectores de pantalla.
- **SC-004**: Al terminar la Historia 3, 0 pantallas del inventario muestran un texto de carga visible.
- **SC-005**: Con respuestas lentas, «Hoy» se puede usar en la ficha tan pronto como hoy: no se retrasa por las demás
  secciones.
- **SC-006**: Las pantallas de las tres historias pasan la revisión automática de accesibilidad mientras cargan, en claro
  y en oscuro.

## Fuera de alcance

- **Spec de limpieza** (reglas 1, 2, 4, 5 y 6): no se quita ni se rediseña ningún elemento. Ahí se
  quitará «Resumen del día» de la ficha web (Pregunta 2).
- Lo corregido en el bugfix 109 (los cuatro textos falsos y la fila de doctores).
- Hacer más rápidas las respuestas o juntar consultas de datos en el servidor.
- Avisos de una acción en curso: «Guardando…», «Creando cuenta…», «Iniciando sesión…», unir hijos, exportar a PDF, «ver
  más» de la bitácora.
- La vista que abre el médico sin cuenta (`/medico`): su espera tiene su propio diseño (spec 105).
- Las fotos y miniaturas que llegan después de su lista.
- Mostrar un error propio en Cartilla y Crecimiento de la ficha: hoy, si fallan, se ven igual que cargando. Es un
  problema aparte.

## Supuestos

- El esqueleto del inicio (spec 055) es el modelo visual. No hay mock para los demás; sus formas salen de las medidas de
  cada pantalla ya cargada y el dueño las aprueba en el paso de plan.
- Lo reservado es una medida típica; no se intenta adivinar cuántas consultas o documentos hay.
- El límite de 3 segundos es un valor inicial que se puede ajustar al probarlo en un teléfono. Cuenta desde la última
  respuesta y no desde que se abre la pantalla: con mala señal todo tarda más de 3 segundos, y volverían los saltos.
- Cada historia se entrega y se prueba por separado, en orden.
- No hay cambios en el servidor ni en los datos guardados.

## Preguntas para el dueño

### Pregunta 1: ¿Cómo aparece el contenido de la ficha? — Respondida (2026-12-27)

**De arriba hacia abajo**: primero «Hoy» y luego lo que sigue, en orden (FR-006). Se descartó mostrar todo junto, porque
«Hoy» tendría que esperar a la sección más lenta.

### Pregunta 2: ¿«Resumen del día» se queda en la ficha web? — Respondida (2026-12-27)

**Se quita**, en la spec de limpieza: repite lo que ya dice «Hoy». Aquí no se le hace esqueleto (FR-009). La respuesta es
solo sobre la ficha del niño; el resumen de «Mi día» no se toca.
