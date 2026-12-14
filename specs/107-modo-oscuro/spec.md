# Especificación de Funcionalidad: Modo oscuro

**Rama de la Funcionalidad**: `feature/107-modo-oscuro`

**Creado**: 2026-12-13

**Estado**: Borrador

**Entrada**: Descripción del usuario: "Modo oscuro de la app PediTrack (PWA). Entrada del BACKLOG: el sistema visual de specs/005-identidad-visual-front-end/ ya define la superficie oscura base (#04252b), pero no sus equivalentes de superficie, borde y tinta secundaria; definirlos antes de implementarlo. Alcance: la app (frontend/), en teléfono y web; seguir el tema del sistema y permitir elegirlo; contraste mínimo 4.5:1; sin cambiar el Principio I."

## Contexto

Hoy PediTrack solo tiene un tema claro: fondo `canvas` casi blanco, tarjetas blancas y la tinta `#04252b` en los
encabezados. Los padres abren la app de noche —para marcar la toma de las 22:00 o la de las 3:00 de la madrugada, con
el niño dormido al lado— y la pantalla blanca encandila y despierta. Los teléfonos ya ofrecen un tema oscuro del
sistema y la app lo ignora.

El sistema visual (`specs/005-identidad-visual-front-end/design-tokens.md`) separa los colores por **rol** (tinta,
acción, confirmado, pendiente, superficie…) y desde el refactor 028 todos son tokens con nombre. El modo oscuro es
definir **el valor oscuro de cada rol** y hacer que la app los use cuando toca, sin cambiar lo que cada color
significa: verde = «tomada», ámbar = «el padre no lo ha marcado», sin rojo de alerta médica.

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - La app sigue el tema oscuro del teléfono (Prioridad: P1)

Una madre tiene su teléfono en tema oscuro (fijo o automático al anochecer). Abre PediTrack a las 3:00 para marcar
una toma y la app se ve oscura —fondo, tarjetas, campos, modales, calendario, gráficas— sin que ella haya tocado
ningún ajuste. Si el teléfono cambia a claro en la mañana, la app cambia con él, aunque esté abierta.

**Por qué esta prioridad**: es el caso de casi todos: nadie busca un ajuste dentro de cada app; esperan que respete el
del teléfono. Con solo esto ya hay valor completo.

**Prueba Independiente**: con el dispositivo (o el navegador) en tema oscuro, recorrer los flujos críticos (inicio,
detalle del hijo, nueva consulta, marcar una toma, calendario, crecimiento) a 390 px y a 1280 px y comprobar que todo
se ve oscuro y legible.

**Escenarios de Aceptación**:

1. **Dado** un dispositivo en tema oscuro y nadie ha elegido tema en la app, **Cuando** se abre PediTrack, **Entonces**
   todas las pantallas se muestran con la paleta oscura desde el primer cuadro, sin un destello blanco al cargar.
2. **Dado** la app abierta en claro siguiendo al sistema, **Cuando** el dispositivo pasa a tema oscuro, **Entonces** la
   app cambia a oscuro sin recargar ni perder lo que se estaba escribiendo.
3. **Dado** el modo oscuro, **Cuando** se mira una toma «tomada», una «por marcar» y una futura, **Entonces** se
   distinguen igual que en claro: verde con texto claro, ámbar, y neutra; el color nunca es la única señal.
4. **Dado** el modo oscuro, **Cuando** se mide el contraste de cada texto contra su fondo, **Entonces** todos llegan a
   4.5:1 (3:1 los bordes de controles y los elementos gráficos que dan información).

---

### Historia de Usuario 2 - Elegir el tema dentro de la app (Prioridad: P2)

Un papá usa el teléfono en claro, pero quiere la app siempre oscura (o al revés). En los ajustes de su cuenta elige
entre **«Como el teléfono»**, **«Claro»** y **«Oscuro»**. Su elección se aplica al instante y se conserva al cerrar y
volver a abrir la app en ese dispositivo.

**Por qué esta prioridad**: complementa la P1 para quien no quiere cambiar el tema de todo el teléfono; sin la P1 no
tiene sentido.

**Prueba Independiente**: elegir «Oscuro» con el dispositivo en claro, cerrar y volver a abrir: la app sigue oscura;
elegir «Como el teléfono»: vuelve a seguir al dispositivo.

**Escenarios de Aceptación**:

1. **Dado** el dispositivo en claro, **Cuando** el usuario elige «Oscuro», **Entonces** la app pasa a oscuro al instante,
   la opción queda marcada como elegida (con la regla de selección de la spec 078) y se conserva al reabrir.
2. **Dado** el usuario eligió «Claro», **Cuando** el dispositivo pasa a oscuro, **Entonces** la app se queda en claro.
3. **Dado** cualquier elección, **Cuando** el usuario elige «Como el teléfono», **Entonces** la app vuelve a seguir el
   tema del dispositivo.
4. **Dado** la elección guardada, **Cuando** se usa la app sin conexión (spec 067), **Entonces** el tema elegido se
   respeta igual.

---

### Historia de Usuario 3 - Las piezas fuera de la pantalla principal también (Prioridad: P3)

El modo oscuro alcanza también lo que no es una pantalla con sesión: el inicio de sesión y el registro, la vista del
hijo en su propio teléfono (spec 047), la pantalla de «Tomada» al tocar el aviso (spec 085), el primer uso guiado
(spec 071) y la vista en pantalla de la liga del pediatra (spec 105). El color de la barra del sistema del teléfono
acompaña al tema.

**Por qué esta prioridad**: sin esto la app se ve oscura pero algunas entradas siguen encandilando; es menos frecuente
que las pantallas de todos los días.

**Prueba Independiente**: con el dispositivo en oscuro, abrir cada una de esas pantallas y comprobar paleta y contraste.

**Escenarios de Aceptación**:

1. **Dado** el dispositivo en oscuro y sin sesión, **Cuando** se abre el inicio de sesión o el registro, **Entonces** se
   ven oscuros, incluido el formulario del proveedor de identidad.
2. **Dado** un médico abre la liga del pediatra con su navegador en oscuro, **Cuando** la ve en pantalla, **Entonces** se
   ve oscura; **Cuando** la imprime, **Entonces** sale en claro, sobre papel blanco, como hoy.

---

### Casos Límite

- **Impresión y PDF**: el PDF del historial (spec 050) y la impresión de la liga del pediatra salen siempre en claro,
  sin importar el tema.
- **Fotos de recetas, cartilla y documentos**: se muestran tal como son; el tema no las altera ni las oscurece.
- **Colores de medicamento del calendario** (`med-1` a `med-6`) y las etiquetas «Inicio»/«Fin» (spec 104): cada uno se
  sigue distinguiendo de los demás y del fondo oscuro con al menos 3:1, y su número y texto con al menos 4.5:1.
- **Gráfica de crecimiento** (spec 065): las curvas de la OMS, la rejilla y los puntos medidos se siguen leyendo sobre
  fondo oscuro.
- **El encabezado ya es oscuro** (`ink`): en modo oscuro el encabezado y el fondo de la pantalla no deben fundirse;
  el usuario sigue distinguiendo dónde termina uno y empieza el otro.
- **Antes de que cargue la app** (pantalla de arranque de la PWA instalada y primer cuadro): no aparece un fondo
  blanco que luego cambie a oscuro.
- **Errores de formulario y «Quitar»**: el único rojo permitido conserva su significado y su contraste en oscuro.
- **Logotipo**: se usa la variante «sobre fondo oscuro» que ya existe (wordmark «Pedi» blanco + «Track» cian).
- **El navegador no informa el tema del sistema**: la app se muestra en claro.
- **Varias pestañas o ventanas abiertas**: al cambiar la elección en una, las demás la toman a más tardar al volver a
  ellas.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: El sistema visual DEBE definir, para **cada** token de color de `design-tokens.md` (rol principal, de
  medicamento y de apoyo), su valor en modo oscuro, con el contraste medido de cada pareja texto/fondo, y publicarlo
  en `design-tokens.md` como una tabla nueva antes de implementarlo.
- **FR-002**: Todo texto en modo oscuro DEBE tener contraste ≥ 4.5:1 con su fondo, y los bordes de controles y los
  elementos gráficos que dan información ≥ 3:1. Donde un valor del diseño no llegue, se ajusta y se anota.
- **FR-003**: Los significados de color DEBEN mantenerse en oscuro: verde = «tomada»/acción primaria, ámbar = «el padre
  no lo ha marcado», el rojo solo para errores de formulario y «Quitar»; no se agrega ningún color, aviso ni texto que
  interprete datos de salud (Principio I).
- **FR-004**: Si el usuario no ha elegido tema, la app DEBE seguir el tema del dispositivo, también cuando éste cambia
  con la app abierta, sin recargar ni perder lo escrito.
- **FR-005**: El usuario DEBE poder elegir «Como el teléfono», «Claro» u «Oscuro» desde los ajustes de su cuenta, en
  teléfono y en web; la opción elegida se muestra con la regla de selección vigente (spec 078) y se aplica al instante.
- **FR-006**: La elección DEBE conservarse en el dispositivo entre aperturas de la app y sin conexión; no se envía al
  servidor.
- **FR-007**: La app DEBE mostrarse en el tema correcto desde el primer cuadro, sin destello del tema contrario, también
  en la PWA instalada.
- **FR-008**: El modo oscuro DEBE cubrir todas las pantallas de la app y sus diseños de teléfono y de web por separado
  (`useIsDesktop`), incluidos modales, menús, campos, esqueletos de carga, calendario, gráficas, la vista del hijo, la
  pantalla de «Tomada» del aviso, el primer uso guiado, el inicio de sesión y el registro, y la vista en pantalla de la
  liga del pediatra.
- **FR-009**: Las salidas impresas (PDF del historial, impresión de la liga del pediatra) DEBEN salir siempre en claro.
- **FR-010**: El color de la barra del navegador o del sistema DEBE acompañar al tema activo.
- **FR-011**: Ninguna pantalla nueva o existente DEBE quedar con colores escritos a mano que no cambien con el tema; la
  protección que hoy impide literales de color (`noColorLiterals`) DEBE seguir valiendo y cubrir también el modo
  oscuro.
- **FR-012**: Las pruebas E2E de los flujos críticos DEBEN correr también en modo oscuro a 390 px y 1280 px, con una
  revisión automática de contraste en esas pantallas.
- **FR-013**: El sitio público (`site/`) queda fuera de esta spec.

### Entidades Clave

- **Preferencia de tema**: la elección del usuario en ese dispositivo — «Como el teléfono» (por omisión), «Claro» u
  «Oscuro». Vive solo en el dispositivo; no es un dato de salud ni de la cuenta.
- **Paleta oscura**: el valor en modo oscuro de cada token de color del sistema visual, con su contraste medido.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: El 100 % de las pantallas de los flujos críticos, a 390 px y a 1280 px, pasa la revisión automática de
  contraste en modo oscuro sin infracciones.
- **SC-002**: Con el dispositivo en oscuro, ninguna pantalla muestra un cuadro en claro al abrir la app o al navegar
  (comprobado en la PWA instalada en iPhone y en Android).
- **SC-003**: Cambiar el tema (del dispositivo o desde los ajustes) se refleja en menos de 1 segundo y en 1 toque desde
  los ajustes.
- **SC-004**: El 100 % de los tokens de color de `design-tokens.md` tiene su valor oscuro documentado con su contraste.
- **SC-005**: En una prueba con al menos 3 padres usando la app de noche en oscuro, todos marcan una toma y abren el
  calendario sin decir que algo «no se lee» o «se ve raro».

## Supuestos

- La elección de tema es **por dispositivo**, no por cuenta: alguien puede querer el teléfono en oscuro y la
  computadora en claro, y así no se toca el backend ni la base. Si se quiere sincronizar, es otra spec.
- El control vive donde están los ajustes de la cuenta (perfil / «Lo demás»); el plan decide la pantalla exacta.
- Está disponible en el plan gratis y en el pago: es accesibilidad, no una función de pago (Principio IV).
- La paleta oscura la propone el plan a partir de los roles actuales, con la tabla de contrastes, y el dueño la aprueba
  antes de implementar; si se pide un mock de Claude Design, ese mock manda sobre la propuesta (salvo los mínimos de
  accesibilidad).
- El formulario del proveedor de identidad (Clerk) admite tema oscuro; si alguna pieza suya no lo admite, se anota la
  desviación.
- Los correos (invitaciones, digest) y el sitio público no cambian.
