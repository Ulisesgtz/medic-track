# Contrato de UI: Liga de solo lectura para el pediatra

Sin mock: sistema visual de `specs/005-identidad-visual-front-end/design-tokens.md`. Un diseño de teléfono (< 900 px) y
uno de web (≥ 900 px) por pantalla, con `useIsDesktop`; nunca los dos a la vez. Textos en `doctorLinkText.ts`.

## 1. Entrada: «Liga para el médico»

- Fila nueva en «Lo demás» del detalle del hijo (`MoreRows`, `ChildDetailParts.tsx`), **solo** si quien mira tiene acceso
  completo (Tutor). Lleva a `/children/:childId/liga-medico`.

## 2. Pantalla de las ligas (`/children/:childId/liga-medico`, dentro de la sesión)

- **Encabezado**: «Liga para el médico» y una línea: «El médico ve, sin cuenta, lo que elijas. Puedes cortarla cuando
  quieras.»
- **Botón** «Crear liga» (en gratis: muestra `PlanAvisoCompacto` en lugar del botón; la lista sigue visible).
- **Vigentes**: tarjeta por liga — nota (o «Sin nota»), secciones («Consultas · Ficha · …»), «Vence el 16 dic, 11:00»,
  «Creada por Ana el 9 dic», «Abierta por última vez: ayer, 17:40» o «Aún no se abre»; botón «Cortar liga» → confirmación
  «¿Cortar esta liga? El médico ya no podrá abrirla.» [Cancelar] [Cortar].
- **Anteriores** (plegable): «Cortada el …» / «Venció el …».
- **Vacío**: «Aún no hay ligas para el médico.»
- Teléfono: una columna; web: lista a la izquierda y el formulario a la derecha en el mismo lienzo.

## 3. Formulario «Crear liga» (hoja desde abajo en teléfono, panel en web)

- Casillas: Consultas, Ficha, Cartilla de vacunación, Crecimiento — todas marcadas.
- Vigencia (opción única): 24 horas · **7 días** · 30 días.
- Nota opcional: «¿Para quién es? (solo la ves tú)», contador de 60.
- Aviso: «Cualquiera que tenga la liga podrá ver lo que elegiste hasta que venza o la cortes.»
- [Crear liga] (desactivado sin conexión, con el texto de la spec 067). Sin secciones: «Elige al menos una sección.»
- Errores: tope → «Ya hay 5 ligas vigentes. Corta alguna para crear otra.»; plan → modal de límite existente.

## 4. Liga creada

- La liga completa en un campo de solo lectura, [Copiar] y [Compartir] (`navigator.share` si existe).
- «Esta liga solo se muestra ahora. Si la pierdes, corta esta y crea otra.» [Listo].

## 5. Vista del médico (`/medico#<token>`, pública)

**Diseño: el mock de Claude Design** `specs/105-liga-del-pediatra/referencia/vista-del-medico.dc.html` (web 1280 px, teléfono
390 px, impresión carta, estados y variantes; sus tablas «Medidas para construirlo» son la medida exacta). Código en
`frontend/src/features/doctorLink/viewer/` (`DoctorViewPage`, `ViewerHeader`, `StateCard`, `parts`, `sections/*`,
`printSheet`). Un diseño por viewport (`useViewerDesktop`, ≥ 900 px = web; durante la impresión conserva el de la pantalla).

- Sin barra de la app, sin menú, sin enlaces a la cuenta ni a instalar. El logo (versión para fondo oscuro) y «PediTrack»
  van como texto, **sin liga**.
- **Franja ink** a todo el ancho: logo, título «Consulta de solo lectura compartida por la familia», «Consultado el 10 dic
  2026, 12:02» y «Liga válida hasta el 17 dic 2026, 12:02» (hora de la Ciudad de México), y la única acción: [Imprimir]
  sólido `bright` con texto `ink` (junto al logo en la web; ancho completo bajo los metadatos en el teléfono).
- **Hijo**: avatar con la inicial, nombre y apellido, «Nació el 21 nov 2012 · 14 años».
- **Una tarjeta blanca por sección y una por consulta**, en este orden y solo las elegidas: Ficha · Consultas · Cartilla
  de vacunación · Crecimiento. Sección elegida sin datos: su título y «Sin registros»; campo sin dato: «Sin anotar».
  - Ficha: tipo de sangre; alergias y padecimientos en agrupaciones suaves (nombre, «Tipo», «Nota»); pediatra de cabecera
    (nombre, «Teléfono», «Consultorio»).
  - Consulta: «CONSULTA» + fecha + doctor; «Solo registro» como texto en una pastilla (no semáforo); síntomas (lista, 2
    columnas en web), notas, y «Medicamentos · n» en una agrupación suave con filas: nombre tal como se escribió, «cada 6 h,
    7 días» en la misma línea (web) o debajo (teléfono), «Indicación: … · Hora de inicio: …» y, si aplica, «Tratamiento
    finalizado el 14 mar 2025». Sin tomas.
  - Cartilla y Crecimiento: tabla en la web, lista de agrupaciones con pares etiqueta / valor en el teléfono. Sin gráficas.
- **Impresión** (carta, `@page` con márgenes de 56 px): sin fondos ni sombras, filetes en lugar de tarjetas, pastillas en
  contorno, síntomas en una línea con « · », cada medicamento entero en su hoja; se ocultan la franja oscura, el avatar y
  [Imprimir]. El pie de **cada hoja** (filete, logo, «PediTrack · Bitácora médica infantil. Esta información la registró la
  familia; PediTrack no la interpreta.» y «Página n de m») va en las cajas de margen de `@page` (`printSheet.ts`).
- **No disponible**: tarjeta «Esta liga ya no está disponible.» / «Pide a la familia una liga nueva.» (mismo texto para
  cualquier causa). **Cargando**: «Cargando…» con esqueleto. **Sin conexión**: «No hay conexión.» / «Intenta de nuevo.» y
  [Reintentar] sólido `action` con texto blanco. Los tres llevan solo la franja con el logo.
- Colores: solo marca y estructura (ink, action, bright, hint, canvas); ningún color de estado ni ícono de alerta. Tokens
  nuevos: `--color-print-muted` y `--color-print-rule` (papel).
- Desviaciones del mock: ver `FEATURES.md` (spec 105, «Vista con la marca»).
