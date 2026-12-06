# Especificación de Funcionalidad: La versión nueva de la app espera a que la anterior se cierre

**Rama de la Funcionalidad**: `feature/101-service-worker-espera`

**Creado**: 2026-12-06

**Estado**: Borrador

**Entrada**: Descripción del usuario: "101 El service worker nuevo espera en vez de tomar el control solo (BACKLOG «Operación y calidad», anotado 2026-12-01 tras bugfix/090). Hoy la versión nueva toma el control en cuanto llega y borra los archivos de la versión anterior mientras una página vieja sigue abierta; una pantalla que se carga a demanda pide un archivo que ya no existe, el hospedaje contesta la página principal en su lugar y la app queda en blanco. La guardia de arranque lo recupera, pero es un parche. Se quiere: que la nueva espere; que «Actualizar» (spec 017) le pida tomar el control y recargue; que al cerrar y abrir la app la nueva entre sola; que las otras pestañas viejas recarguen solas si no tienen un formulario con datos; que la primera instalación siga controlando la página de inmediato; que el hospedaje responda «no encontrado» a un archivo de la app que no existe; y que la guardia se quede como red de seguridad. Solo frontend y hospedaje, sin API ni migración."

## Contexto

- **Hoy**: cuando se publica una versión nueva, el teléfono la descarga y **la activa de inmediato**, aunque la app esté abierta
  con la versión anterior. Al activarse borra los archivos guardados de la versión anterior. Si la persona sigue en la página
  vieja y abre algo que se carga a demanda (la lectura de la receta, el PDF), ese archivo ya no está guardado,
  el hospedaje ya no lo tiene y **responde la página principal en su lugar**: la pantalla queda en blanco (visto en la app
  instalada, bugfix/090).
- **El parche actual** (bugfix/090): una guardia que corre antes de la app detecta el archivo que no cargó, borra lo guardado
  y recarga, una vez por sesión. Funciona, pero la persona ve un parpadeo o un blanco y, si estaba capturando algo, lo pierde.
- **Lo que no cambia**: el aviso «Hay una versión nueva · Actualizar» de la spec 017 (su diseño, su texto y la pregunta
  «¿Actualizar ahora? Se perderá lo que capturaste.» cuando hay un formulario con datos), la app sin conexión (spec 067) y los
  recordatorios (specs 011 y 085).

## Escenarios de Usuario y Pruebas *(obligatorio)*

### Historia de Usuario 1 - Seguir usando la versión abierta sin que se rompa (Prioridad: P1)

Ana tiene la app abierta en su teléfono. Mientras la usa se publica una versión nueva. Ana sigue navegando, abre pantallas que
no había abierto y usa la lectura de la receta: todo funciona con la versión que ya tenía, sin pantallas en blanco ni recargas. Abajo aparece
«Hay una versión nueva · Actualizar».

**Por qué esta prioridad**: es el problema que se quiere quitar de raíz: una pantalla en blanco en medio del uso.

**Prueba Independiente**: con la app abierta en una versión, publicar otra; en la página que ya estaba abierta, abrir
pantallas que se cargan a demanda; deben abrir sin blanco ni recarga y sin pasar por la guardia de arranque.

**Escenarios de Aceptación**:

1. **Dado** que Ana tiene abierta la versión A y se publica la B, **Cuando** el teléfono descarga la B, **Entonces** la B queda
   lista pero **no** toma el control y los archivos de la A siguen guardados.
2. **Dado** lo anterior, **Cuando** Ana abre una pantalla de la A que aún no había cargado, **Entonces** abre normalmente, sin
   recarga y sin que la guardia de arranque intervenga.
3. **Dado** lo anterior, **Cuando** Ana pierde la señal, **Entonces** la app sigue abriendo lo que ya tenía guardado (spec 067),
   con la versión A.
4. **Dado** lo anterior, **Cuando** llega un recordatorio de una toma, **Entonces** se muestra y sus botones funcionan como
   siempre.

---

### Historia de Usuario 2 - «Actualizar» cambia a la versión nueva (Prioridad: P1)

Ana toca «Actualizar». La app pasa a la versión nueva y recarga una sola vez. Si tenía un formulario con datos, antes le pregunta
«¿Actualizar ahora?» como hoy.

**Por qué esta prioridad**: si la versión nueva espera, «Actualizar» es la forma normal de llegar a ella.

**Prueba Independiente**: con la versión B esperando, tocar «Actualizar»: la página recarga una vez y ya corre la B (el aviso
desaparece y la versión que reporta la app es la B).

**Escenarios de Aceptación**:

1. **Dado** que la B está lista y esperando, **Cuando** Ana toca «Actualizar» sin datos capturados, **Entonces** la B toma el
   control y la página recarga **una sola vez** ya con la B.
2. **Dado** que Ana tiene un formulario con datos, **Cuando** toca «Actualizar», **Entonces** ve la pregunta de siempre; con
   «Seguir editando» nada cambia; con «Actualizar» pasa lo del escenario 1.
3. **Dado** que la B aún se está descargando o el teléfono todavía no la encuentra, **Cuando** Ana toca «Actualizar»,
   **Entonces** la página recarga igual (como hoy) y nunca se queda esperando sin responder más de unos segundos.
4. **Dado** que la B no logra tomar el control (por ejemplo, falla su instalación), **Cuando** Ana toca «Actualizar»,
   **Entonces** la página recarga de todos modos y la app abre con lo que esté disponible, sin pantalla en blanco.

---

### Historia de Usuario 3 - Cerrar y volver a abrir la app trae la versión nueva (Prioridad: P2)

Ana no toca «Actualizar» y cierra la app. Al día siguiente la abre: ya corre la versión nueva, sin avisos ni pasos extra.

**Por qué esta prioridad**: quien nunca toca el aviso debe acabar igual en la versión nueva.

**Prueba Independiente**: con la B esperando, cerrar todas las páginas de la app y abrirla de nuevo: corre la B.

**Escenarios de Aceptación**:

1. **Dado** que la B está esperando, **Cuando** se cierran todas las páginas de la app y se vuelve a abrir, **Entonces** la B
   toma el control y la app abre con la B.
2. **Dado** lo anterior, **Cuando** la app abre con la B, **Entonces** lo guardado para usar sin conexión (spec 067) sigue
   disponible y los recordatorios siguen activos.

---

### Historia de Usuario 4 - Otras pestañas abiertas cuando una se actualiza (Prioridad: P2)

Ana tiene la app abierta en dos pestañas de la computadora. Toca «Actualizar» en una. La otra, que no tenía nada capturado,
recarga sola con la versión nueva. Si la otra tenía un formulario con datos, no recarga: muestra «Hay una versión nueva ·
Actualizar» y conserva lo escrito.

**Por qué esta prioridad**: cuando la versión nueva toma el control lo hace para todas las pestañas; una pestaña vieja que se
queda así es justo el caso que hoy termina en blanco.

**Prueba Independiente**: dos pestañas en la A, una con un formulario con datos y otra sin nada; actualizar desde una tercera
(o desde la vacía): la vacía recarga sola en la B; la del formulario conserva lo escrito y muestra el aviso.

**Escenarios de Aceptación**:

1. **Dado** dos pestañas en la A y la B esperando, **Cuando** Ana actualiza en una, **Entonces** la otra, sin datos capturados,
   recarga sola una vez y corre la B.
2. **Dado** que la otra tiene un formulario con datos, **Cuando** la B toma el control, **Entonces** esa pestaña **no** recarga,
   conserva lo escrito y muestra «Hay una versión nueva · Actualizar».
3. **Dado** lo anterior, **Cuando** en esa pestaña se abre algo que se carga a demanda y ya no existe, **Entonces** la guardia de
   arranque sigue siendo la red de seguridad (como hoy).

---

### Historia de Usuario 5 - Un archivo de la app que no existe se reporta como «no encontrado» (Prioridad: P3)

Cuando una página pide un archivo de la app que ya no existe en el hospedaje, recibe «no encontrado» en lugar de la página
principal. Así el error se reconoce como tal (la guardia actúa de inmediato y el registro de errores del frontend lo cuenta
bien) en vez de cargar una página que no sirve.

**Por qué esta prioridad**: es la otra mitad de la causa del blanco, pero con las historias 1 y 2 ya casi no debería ocurrir.

**Prueba Independiente**: en el ambiente de DEV, pedir un archivo inventado bajo la carpeta de archivos de la app: responde
«no encontrado»; pedir una ruta de la app (p. ej. `/familia`) sigue abriendo la app; el sitio público no cambia.

**Escenarios de Aceptación**:

1. **Dado** el ambiente publicado, **Cuando** se pide un archivo inexistente de la carpeta de archivos de la app, **Entonces**
   la respuesta es «no encontrado» y no la página principal.
2. **Dado** lo anterior, **Cuando** se abre directamente cualquier ruta de la app (inicio, un hijo, una consulta, `/toma`,
   `/hijo/hoy`, `/familia/invitacion`), **Entonces** abre la app como hoy.
3. **Dado** lo anterior, **Cuando** se abre el sitio público, **Entonces** no cambia nada.

---

### Casos Límite

- **Primera instalación** (el teléfono nunca tuvo la app): la versión instalada controla la página de inmediato, como hoy; si
  no, la primera visita no guardaría nada para usar sin conexión ni podría activar los recordatorios.
- **Dos versiones publicadas seguidas** (B y luego C mientras la A sigue abierta): la que espera es la más reciente; «Actualizar»
  lleva a la más reciente.
- **«Actualizar» sin conexión**: el aviso ya no se muestra sin conexión (spec 017/067); no cambia.
- **La recarga nunca entra en ciclo**: una pestaña recarga sola como máximo una vez por cambio de versión.
- **Teléfono del hijo** (`/hijo/hoy`): las mismas reglas que el resto de la app.
- **Navegadores sin service worker o con él desactivado**: la app funciona como hoy (recarga normal al tocar «Actualizar»).
- **Recordatorio mientras la nueva espera**: lo atiende la versión que está en control; un aviso que esa versión no entiende se
  muestra con su texto genérico (regla de bugfix/061), nunca se pierde.
- **Los recordatorios ya activados** no se pierden ni se vuelven a pedir por el cambio de versión.
- **La guardia de arranque** (bugfix/090) se queda tal cual.
- **El PDF tras un despliegue**: la librería del PDF no se guarda en el teléfono (spec 050, ~1.2 MB). Desde una página abierta
  antes de un despliegue, «Generar PDF» puede no encontrarla; la guardia de arranque recarga una vez con la versión nueva (como
  hoy). Límite conocido, anotado en `BACKLOG.md`.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Una versión nueva de la app que llega mientras hay alguna página de la versión anterior abierta **MUST** quedar
  lista sin tomar el control ni borrar los archivos guardados de la versión anterior.
- **FR-002**: Mientras espera, la página abierta **MUST** poder cargar cualquiera de sus pantallas y archivos, con o sin
  conexión (spec 067), y los recordatorios **MUST** seguir funcionando (specs 011 y 085).
- **FR-003**: Tocar «Actualizar» (spec 017), después de la confirmación cuando hay un formulario con datos, **MUST** pedirle a la
  versión que espera que tome el control y recargar la página **una sola vez** cuando lo haya tomado.
- **FR-004**: Si no hay una versión esperando, o no toma el control en un tiempo corto (unos pocos segundos), «Actualizar»
  **MUST** recargar la página de todos modos.
- **FR-005**: Al cerrar todas las páginas de la app y volver a abrirla, la versión que esperaba **MUST** tomar el control sin
  ninguna acción de la persona.
- **FR-006**: Cuando una versión nueva toma el control, cada otra página abierta de la app **MUST** recargar sola una vez si no
  tiene un formulario con datos; si lo tiene, **MUST NOT** recargar, **MUST** conservar lo escrito y **MUST** mostrar «Hay una
  versión nueva · Actualizar».
- **FR-007**: La primera instalación (sin versión anterior en ese navegador) **MUST** controlar la página de inmediato, como hoy.
- **FR-008**: El hospedaje de la app **MUST** responder «no encontrado» a un archivo inexistente bajo la carpeta de archivos de
  la app, y **MUST** seguir abriendo la app en todas sus rutas; el sitio público no cambia.
- **FR-009**: La guardia de arranque (bugfix/090) **MUST** quedarse como red de seguridad.
- **FR-010**: El aviso «Hay una versión nueva · Actualizar» y su pregunta **MUST NOT** cambiar de diseño ni de texto; no se agregan
  textos nuevos.
- **FR-011**: Sin cambios en el API ni en la base de datos.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Con una página abierta en la versión anterior y una nueva publicada, los archivos de la versión abierta siguen
  disponibles y lo que se carga a demanda y está guardado (la lectura de la receta) abre sin pantalla en blanco y sin que intervenga la guardia de arranque (prueba automática con dos versiones).
- **SC-002**: Tocar «Actualizar» lleva a la versión nueva con exactamente una recarga, en menos de 5 s con conexión normal.
- **SC-003**: Ninguna página con un formulario con datos se recarga sola por un cambio de versión (prueba automática).
- **SC-004**: Un archivo inexistente de la app responde «no encontrado» en DEV y todas las rutas de la app siguen abriendo
  (comprobado tras el despliegue).
- **SC-005**: Las pruebas existentes de la app sin conexión, de los recordatorios y del aviso de versión nueva siguen pasando.
- **SC-006**: En la semana siguiente al despliegue en DEV, el registro de errores del frontend no muestra archivos de la app que
  no cargaron por un cambio de versión (pendiente del dueño: revisarlo en el correo semanal).

## Supuestos

- «Formulario con datos» es lo mismo que ya usa la spec 017 para preguntar antes de actualizar.
- «Unos pocos segundos» para esperar a que la versión nueva tome el control: del orden de 3 s; el número exacto se fija en el plan.
- El comportamiento al cerrar y abrir la app (historia 3) es el normal del navegador; en iPhone una app instalada que solo se
  manda al fondo puede seguir «abierta»: ahí la versión nueva llega con «Actualizar» o cuando el sistema la cierra.
- La respuesta «no encontrado» se configura en el hospedaje de la app (Cloudflare Pages) con un archivo dentro del build, sin
  pasos del dueño en el panel; si resultara necesario un paso en el panel, se documenta en `DEPLOY.md`.
- Una pestaña con datos que se quede en la versión anterior puede todavía fallar al abrir algo nuevo; para ese caso queda la
  guardia de arranque (FR-009).

## Fuera de alcance

- Cambiar el diseño o el momento del aviso de versión nueva (spec 017).
- Avisar de una versión nueva por notificación push.
- Guardar el trabajo de un formulario para recuperarlo después de una recarga.
