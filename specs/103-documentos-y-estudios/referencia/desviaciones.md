# Desviaciones del mock — Documentos y estudios

Mock: `Documentos y estudios PediTrack.dc.html` (Claude Design, 2026-12-07; estados A, A2, B, B2, C, D, D2–D6, E, F, F2, G,
G2, H, H2 e I; cada uno en teléfono a 390 px y en web a 1280 px). **El mock manda.** Esta lista inicial sale de la lectura del
HTML y se completa al medir la app contra el mock, lado a lado, antes de terminar.

| # | Dónde | Mock | App | Motivo | Estado |
|---|---|---|---|---|---|
| 1 | D3, D4: errores de campo | Tinta 14/800 y borde de 2 px, sin rojo | Igual que el mock | Es la misma pregunta abierta que la desviación 1 de la spec 099: el sistema tiene dos rojos y el mock pide errores sin rojo | **Pendiente del dueño** (una sola regla para toda la app) |
| 2 | D: borde de los campos | 1.5 px `#94a3b8` | 1.5 px `--color-field-edge` (`#6b8f97`) | El borde del mock sobre blanco es 2.56:1, debajo del 3:1 que pide un control de formulario (mínimo de accesibilidad); igual que la desviación 8 de la spec 099 | Por aprobar |
| 3 | C, E, G2, I: «Abrir liga ↗» | `<button>` | Enlace `<a target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">` con el mismo aspecto | Defensa D6 del plan: un botón que abre una ventana pierde `noreferrer` y el menú «abrir en…» del sistema | Por aprobar |
| 4 | B, B2, D: chips de tipo y filtro | `<span role="radio">` sin `tabindex` | `<button>` con `aria-pressed` (filtro) o `role="radio"` con foco y flechas (formulario), mismo aspecto | Con el mock no se llegan a elegir con teclado | Por aprobar |
| 5 | B: chips del filtro con conteo («Análisis de laboratorio 4») | Con conteo | Con conteo, como el mock | FR-003 decía «sin conteos por tipo». Se pensó contra contar «hechos», no contra contar documentos. Se ajusta FR-003: el conteo de documentos por tipo en el filtro es neutral | Por aprobar (cambia la spec) |
| 6 | Texto fijo de las ligas | «…PediTrack no revisa su contenido.» | Igual. La prueba de redacción prohíbe «revis» **excepto** en esa frase exacta, que es obligatoria (FR-005a) | La frase dice lo que la app no hace; no evalúa un estudio | Por aprobar |
| 7 | C, D2, H2: icono «PDF» | Texto de 10 px dentro del icono | 12 px como mínimo, o el icono sin texto con el nombre accesible «PDF» | El sistema no usa texto de menos de 12 px | Por medir |
| 8 | A: índice del detalle del hijo | No dibuja la pastilla «Documentos» en `SectionIndex` («más secciones, sin cambios») | Pastilla «Documentos» en el índice, después de «Bitácora» | Toda sección del detalle tiene su pastilla (spec 056) | Por aprobar |
| 9 | H2: liga sin conexión | Bajo «Abrir liga ↗» dice «Abrir el archivo necesita conexión.» | «Abrir la liga necesita conexión.» | El texto del mock habla de un archivo | Por aprobar |
| 10 | Colores sueltos | `#cbd5e1` (borde deshabilitado, asidero), `#f1f5f9` (fondo deshabilitado), degradado `#dbe9ee → #eef5f7` (recuadro del archivo) | Tokens nuevos en `@theme` con esos valores exactos | `noColorLiterals.test.ts` (spec 028) | Cerrada |
| 11 | C: recuadro del archivo | Icono neutro, sin miniatura de la foto | Igual que el mock | Una miniatura real obligaría a descifrar cada foto completa al ver el detalle; el diseño eligió el recuadro | Cerrada |
| 12 | D2: «Quitar» un archivo recién subido | Se quita sin guardar | Se quita y la app lo borra de la espera (`DELETE …/document-uploads/{uploadId}`, ruta nueva) | Sin la ruta, el cupo de 20 en espera se libera hasta 24 h después | Cerrada (cambia el contrato) |
| 13 | D2: «Subiendo · 64 %» | Progreso por archivo | Progreso real con `XMLHttpRequest.upload.onprogress` | `fetch` no da el progreso de subida | Cerrada |
| 14 | Vista de un Tutor sobre lo del titular (`/personas/…`) | No dibujada | La vista de Cuidadora (G, G2) con el nombre de la persona | El mock no trae ese estado | Por aprobar |
| 15 | Estados no dibujados | Dominio en punycode, «No se pudo cargar el archivo.», tope «10 de 10», 503 al subir, filtro sin resultados | Con el sistema visual y los textos de `contracts/ui.md` | El mock no los trae | Por aprobar |
| 16 | E: «Eliminar» | Sólido verde `confirmed`, sin rojo | Igual, con `ConfirmDialog` (tono `confirmed`, como el botiquín y los doctores) | Un solo diálogo de confirmación en la app (spec 066) | Por aprobar |
| 17 | Textos del mock distintos de la primera versión de `ui.md` | Vacío largo de A2; «Escribe un título.», «Elige un tipo.»; las fechas con la fecha entre paréntesis; «…pesa más de 10 MB. El límite para un PDF es 10 MB.»; «…solo se aceptan fotos y PDF.»; «Se abren con el visor de tu dispositivo, no dentro de PediTrack.»; «Agregar necesita conexión.»; «Editar y eliminar necesitan conexión.» | Los del mock | Manda el mock; `ui.md` se actualizó | Cerrada |
| 18 | D6: «Ver la versión nueva» | No dice qué se conserva | Muestra la versión guardada en un aviso y deja lo escrito en el formulario; guardar otra vez usa la versión nueva (como la ficha, spec 073) | La spec exige no perder lo escrito | Por aprobar |
| 19 | Datos de ejemplo | «Mateo · 4 años 9 meses» con nacimiento el 12 mar 2022 y hoy el 8 dic 2026 | La app calcula la edad (4 años 8 meses) | Error del dibujo | Cerrada |
| 20 | Barra de estado y bisel del teléfono | `9:41`, bisel de 10 px | No se construye | Es el dibujo del dispositivo | Cerrada |
