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

- Sin barra de la app, sin menú, sin enlaces a la cuenta. Logo y «PediTrack» como texto, sin liga.
- **Franja superior**: «Consulta de solo lectura compartida por la familia» · «Consultado el 9 dic 2026, 17:40» ·
  «Liga válida hasta el 16 dic 2026, 11:00».
- **Hijo**: nombre y apellido, fecha de nacimiento y edad en años y meses (como el resto de la app).
- **Secciones** en este orden, solo las elegidas: Ficha · Consultas · Cartilla de vacunación · Crecimiento. Sección sin
  datos: título y «Sin registros».
  - Consultas: tarjeta por consulta — fecha, doctor, síntomas, notas, medicamentos (nombre e indicación tal cual) y
    «Tratamiento finalizado» si aplica. Sin tomas.
  - Ficha: alergias, tipo de sangre, padecimientos, pediatra de cabecera.
  - Cartilla: tabla (web) o lista (teléfono) por fecha.
  - Crecimiento: tabla (web) o lista (teléfono) de medidas por fecha.
- Web: columna de lectura de ~880 px centrada, pensada para la computadora del consultorio; teléfono: una columna.
- **Imprimir**: la hoja de impresión quita lo que no es contenido y deja la franja con la hora de consulta.
- **No disponible**: «Esta liga ya no está disponible.» y «Pide a la familia una liga nueva.» (mismo texto para cualquier
  causa).
- **Cargando** / **sin conexión**: «Cargando…» / «No hay conexión. Intenta de nuevo.» [Reintentar].
- Colores: `ink` y neutros; ningún color de estado ni ícono de alerta.
