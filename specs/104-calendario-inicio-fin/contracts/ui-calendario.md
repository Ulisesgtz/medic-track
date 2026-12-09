# Contrato de UI — Calendario del tratamiento con inicio y fin (spec 104)

No hay contrato de API nuevo (solo frontend). Este es el contrato que leen las pruebas (unitarias y E2E): roles, nombres
accesibles y textos visibles. Medidas en `referencia/README.md` y `research.md` R6.

## Calendario (`region` «Calendario del tratamiento», teléfono y web)

- Cada día es un `button` con `aria-label` según `data-model.md` («Nombre accesible del día»), `aria-pressed` si es el
  elegido y `aria-current="date"` si es hoy (sin cambio).
- Las etiquetas son texto visible «Inicio», «Fin», «Un día» (web: «Inicio 1·2·3»), dentro del botón y con `aria-hidden`.
- Teléfono: botón «Ver mes» / «Ver semana» (`aria-expanded`), sin cambio.
- Web: `list` «Medicamentos del calendario» en el encabezado, sin cambio de nombre.

## Leyenda del teléfono (nueva)

- `list` con nombre accesible «Medicamentos del calendario» bajo el calendario, solo en el teléfono; cada `listitem`:
  «<n> <nombre>» y, si se finalizó, el texto «finalizado el 20 oct».

## Tarjeta del día elegido (nueva; reemplaza al título «Tomas de hoy» / «Tomas del …»)

- `region` con nombre accesible igual a su título: «Lunes 19 oct» o «Hoy · lunes 19 oct»; el título es un `heading` de
  nivel 3 (el que había).
- Filas solo si las hay: término «Inicio» / «Fin» / «Un día» y los medicamentos «1 Amoxicilina, 2 Paracetamol y 3 Ambroxol»
  (con «(finalizado)» tras el nombre del medicamento finalizado, como en el nombre accesible del día).

## «Cómo leer el calendario» (web; `region`, sin cambio de nombre)

- Seis elementos: los tres de hoy más «Inicio: el primer día del medicamento», «Fin: el último día del medicamento»,
  «Un día: empieza y termina el mismo día», y el párrafo de ayuda del mock (texto exacto en `spec.md`, Historia 3).
- El título deja de ir en mayúsculas visuales (R6 #13); el texto sigue siendo «Cómo leer el calendario».
