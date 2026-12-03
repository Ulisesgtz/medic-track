# Contrato de interfaz: Medicamento «en caso de» (spec 095)

Sin mock: sistema visual (`specs/005-identidad-visual-front-end/design-tokens.md`), dos diseños con `useIsDesktop`, medidos a 390 y 1280 px. Textos en `features/asNeeded/asNeededText.ts`, vigilados por `asNeededText.test.ts`.

## Formulario de la consulta (`MedicationFieldset`)

- Arriba de cada medicamento, segmentado **«Con horario | En caso de»** (`shared/ui/selection.ts`, azul de acción; «Con horario» por omisión).
- «En caso de»: ocultar «Frecuencia», «Duración» y «Primera toma» y mostrar **«Indicación»** (textarea de 2 líneas, ayuda: «Cuándo se da, como lo indicó el médico. Ej.: en caso de fiebre»; contador desde 160/200). Error vacío: «Escribe cuándo se da, como lo indicó el médico.».
- Al editar una consulta guardada, el segmentado de un medicamento existente se ve **deshabilitado** con la ayuda «El tipo no se cambia una vez guardado.».
- Lo que propone el OCR se ve igual que hoy (campos rellenos, editables).

## Tarjeta del medicamento en el detalle de la consulta (`AsNeededCard`)

```text
Motrin 5 ml                                  [En caso de]   ← etiqueta neutra, como «Solo registro»
en caso de fiebre                                           ← indicación, text-body
Última: hoy 03:10 · por Luis                                ← o «Aún no hay tomas registradas.»
[ Registrar toma ]                                          ← botón secundario (el sólido de la pantalla sigue siendo el de siempre)

Tomas registradas (3)                                       ← plegable si > 5
  Hoy     03:10 · por Luis · medio sobre        [Corregir]
  Ayer    22:40 · por Ana                       [Corregir]
  1 dic   18:05 · por Ana
[ Ya no se usa ]                                            ← solo Full; confirmación neutral
```

- Finalizado: «Ya no se usa desde el 9 dic · 4 tomas registradas»; sin «Registrar toma».
- Sin calendario, barra, «Tomas de …», «Recorrer tratamiento» ni «Finalizar tratamiento». El calendario de la consulta se arma solo con los medicamentos con horario.
- Consulta «solo registro»: nombre, etiqueta e indicación; nada más.

## Diálogo «Registrar toma» (`RecordGivenDialog`)

- Hoja desde abajo en el teléfono, diálogo centrado en la web (patrón de `ConfirmDialog`).
- Campos: fecha y hora (por omisión ahora; `TimeField` de la spec 036 para la hora, fecha nativa), «Nota (opcional)».
- Botones: «Guardar» (sólido) y «Cancelar».
- Si la última toma la registró **otra persona** hace < 10 min: antes de guardar, «Luis registró una toma a las 03:10. ¿Registrar otra?» con «Registrar otra» y «Cancelar».
- Sin conexión: «Registrar una toma necesita conexión.» y no guarda.
- El mismo diálogo en modo «Corregir» (con «Borrar toma», confirmación neutral).

## Bloque «En caso de» (`AsNeededBlock`)

- En el detalle del hijo **después de «Hoy»** y en `/yo` después de «Hoy»; también en `/personas/:accountId` para quien puede registrar. No aparece si no hay elementos. La tarjeta del hijo del inicio no cambia.
- Cada fila: nombre, indicación, «Última: …» (o «Aún no hay tomas registradas.»), «Registrar toma» y enlace «Ver consulta» a la consulta.
- En el índice de secciones (`SectionIndex`) no lleva pastilla propia (es parte de «Hoy»).

## Redacción prohibida (prueba)

Ninguna cadena de `asNeededText.ts` ni de los componentes contiene: «próxima», «siguiente toma», «ya puedes», «puedes dar», «máximo», «faltan», «cada … horas» calculado, «demasiado», «alerta». Sin colores de estado (rojo, ámbar, verde) en estos componentes.
