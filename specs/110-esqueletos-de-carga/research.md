# Investigación: esqueletos de carga (spec 110)

## R1. Cómo se revela la ficha de arriba hacia abajo

- **Decisión**: una pieza nueva, `RevealRegion`, recibe la lista de secciones en orden. Todas se montan desde el principio, así
  que sus peticiones salen en paralelo como hoy; las que aún no toca mostrar quedan ocultas (`hidden`) y en su lugar se dibuja
  su forma. Cada sección avisa cuando ya respondió con `useReportSettled(listo)`, por contexto de React.
- **Justificación**: la sección ya conoce su propia consulta. Fuera de una región el aviso no hace nada, así que «Mi día» y el
  perfil compartido siguen igual (FR-019). Mostrar una sección no la vuelve a montar: no se pierde el foco ni se repite la petición.
- **Alternativas**: repetir los hooks en la página (cada observador trae su propio temporizador: el doble de peticiones
  periódicas); leer la caché por clave (duplica las claves de siete módulos); `Suspense` (cambia cómo se manejan errores y
  falta de conexión en todos los hooks).

## R2. Qué cuenta como «ya respondió»

- **Decisión**: hay datos, o falló, o no puede pedirse por falta de conexión (`needsConnection`). Se avisa antes de pintar
  (`useLayoutEffect`), así que con datos guardados el esqueleto nunca llega a verse (FR-003). Una sección mostrada no se vuelve a
  ocultar. La región lleva `key={childId}`: cambiar de hijo empieza de cero.
- **Justificación**: un error o la falta de red no debe detener a las demás (FR-011).

## R3. Secciones lentas

- **Decisión**: un reloj de 3 s que se reinicia con cada sección que responde. Si vence, se muestran las listas y las que faltan
  conservan su forma en su lugar.
- **Justificación**: contado desde que se abre la pantalla, con mala señal vencería casi siempre y volverían los saltos, justo
  en el caso que se quiere arreglar. Lo que se espera de más está limitado: la última respuesta más 3 s.
- **Costo**: cuando por fin llega una sección tardía, puede mover lo de abajo. No se puede evitar sin dejar huecos; queda
  escrito como excepción en FR-004.

## R4. Bloques que pueden no existir

- **Decisión**: «En caso de», tratamiento y próxima cita no dibujan forma mientras esperan su turno; solo si se vence el reloj.
  En web, la columna derecha muestra una tarjeta genérica hasta que responde.
- **Justificación**: lo que está debajo todavía es esqueleto, así que aparecer o no aparecer no mueve contenido (FR-007).

## R5. Barra lateral (web)

- **Hallazgo**: con la barra ausente hasta que llega la cuenta, toda pantalla web se corre 280 px: 0.22 de los 0.27 de la ficha.
- **Decisión**: `AppShell` dibuja una barra vacía de 280 px, con su mismo fondo, mientras la cuenta está pendiente y la ventana
  es de 1024 px o más. Si la cuenta no existe o falla, se quita. La pantalla conserva su lugar en el árbol (regla de `AppShell`).
- **Alcance**: entra en la Historia 1 y beneficia a todas las pantallas web.

## R6. Formas y apariencia

- **Decisión**: piezas compartidas en `shared/ui/skeleton/`, con el color `skel` y los bordes que ya existen; sin animación. Las
  medidas están en [contracts/formas.md](contracts/formas.md).
- **«Hoy»**: reserva 230 px en web. En teléfono es alta (decisión del dueño, 2026-12-27, sustituye los 240 px del dibujo; 240 solo si vence el reloj), en vez de 340 y 300. Su alto real va de 126 a más de 500 px; un punto
  más bajo reparte el ajuste entre el niño sin tomas y el que tiene muchas.
- **Alternativa descartada**: brillo o parpadeo. El inicio ya usa formas fijas, y el parpadeo además falsea la medición.

## R7. Anuncio a lectores de pantalla

- **Decisión**: un solo `role="status"` con texto oculto a la vista («Cargando la ficha»), fuera del contenedor con `aria-busy`, y
  todas las formas con `aria-hidden`. `PageHeader` deja de anunciar por su cuenta cuando la pantalla ya lo hace.
- **Justificación**: un `aria-busy` alrededor puede callar el anuncio.

## R8. Índice de secciones

- **Decisión**: el índice aparece en su turno. Si se toca una sección que aún no se ve, la pantalla va a su forma y, cuando la
  sección aparece, se ajusta una vez, salvo que la persona ya haya movido la pantalla.
- **Justificación**: un elemento oculto no se puede enfocar con `scrollIntoView`; hoy ese toque no haría nada.

## R9. Las demás pantallas

- **Decisión**: `RoutinePageFrame` acepta `skeleton`. Con `state="loading"` dibuja eso **en lugar de** los hijos. Las pantallas se
  pasan una por una; sin `skeleton` todo sigue como hoy.
- **Justificación**: el marco dibujaba siempre a los hijos, y de ahí salieron los textos falsos del bugfix 109. Así se cierra la
  causa en un solo lugar.
- **Al abrir la app** (`RequireSession`): el esqueleto del inicio en `/home`, el de la ficha en `/children/:id`, y uno general en
  las demás.

## R10. Cómo se comprueba

- **Decisión**: una E2E nueva, `cargas.spec.ts`, retrasa las respuestas y registra en cada cuadro la posición de lo ya mostrado
  (`data-reveal`). Falla si algo se mueve (SC-001), si hay más de un aviso (SC-003) o si el desplazamiento acumulado pasa de 0.1
  (SC-002). Corre a 390 y 1280 px, solo en Chromium, el único con esa medición.
- **Riesgo**: el desplazamiento acumulado también cuenta el esqueleto que se acomoda, y el caso del niño sin datos quedará cerca
  de 0.1. Se mide al terminar la Fase 2. Si no baja, se le dice al dueño; no se maquilla la medición.
