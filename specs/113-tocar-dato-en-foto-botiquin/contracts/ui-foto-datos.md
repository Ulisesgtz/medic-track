# Contrato de interfaz: leer datos de la foto (spec 113)

No hay API de red nueva. Este contrato fija la interfaz entre el lector, la pantalla de la foto y el formulario, y lo que ve la
persona. **El aspecto es el de [referencia/pantalla-foto.html](../referencia/pantalla-foto.html), aprobado por el dueño el 2026-12-29
para teléfono y web, sin cambios pedidos**; aquí va el comportamiento.

## 1. `useBoxReader()` (`features/medicineCabinet/boxReader/useBoxReader.ts`)

- `open(file)`: endereza la foto, abre el lector y detecta palabras. Llamarlo otra vez descarta lo anterior.
- `rotate()`: gira 90° y vuelve a detectar.
- `read(target, selection)`: devuelve una `Reading`, o `null` si no hay nada útil.
- `close()`: cierra el lector y libera la foto. También ocurre al desmontar.
- Expone `photo`, `words`, `status` y `progress`. Nunca lanza errores: un fallo deja `words` vacío o devuelve `null`.
- Un resultado de una foto o selección anterior nunca llega a la pantalla.

## 2. `parseReading(target, text)` (`features/medicineCabinet/boxReader/parseReading.ts`)

Función pura, con las reglas de [research.md](../research.md) R4.

| `target` | Leído | Resultado |
|---|---|---|
| `name` | `«TEMPRA®` | `TEMPRA` |
| `strength` | `160 mg/5 mI` | `160 mg/5 ml` |
| `strength` | `500` | `500` |
| `expires` | `03/27` | marzo 2027, sin día |
| `expires` | `EXP 08 2028` | agosto 2028, sin día |
| `expires` | `12/03/2027` | 12 de marzo de 2027 |
| `expires` | `LOTE 4471`, `45/99` | `null` |
| cualquiera | vacío o solo símbolos | `null` |
| `name` | `o` (menos de dos letras o cifras, lo que sale de una zona en blanco) | `null` |

## 3. `BoxPhotoPicker` (la pantalla de la foto)

- Recibe `reader`, `targets`, `values`, `knownName?`, `onAccept(reading)` y `onClose()`. No conoce la API ni guarda nada.
- Es un diálogo (`role="dialog"`, `aria-modal`) con `useDialogKeyboard` y `useBodyScrollLock`: foco adentro, Escape cierra y el
  foco vuelve a quien lo abrió.
- **Zona marcada**: mide como mínimo **44 px de pantalla de alto** (el ancho de un dedo), centrada en la altura media del arrastre y
  recortada a la foto; el ancho queda como se trazó. Vale a cualquier acercamiento y es lo que se dibuja mientras se arrastra. Así un
  trazo horizontal sobre un renglón lo lee. No cambia qué cuenta como toque.
- Teléfono: pantalla completa. Web: la foto a un lado y el dato a otro. Se dibuja una sola, según `useIsDesktop`.
- `targets` son los tres datos al elegir una foto, o uno solo al volver desde un campo (FR-013).
- Si el campo ya tiene texto, se muestra antes de reemplazarlo.
- La foto se oscurece un poco y las palabras detectadas quedan con su brillo normal; la letra chica se ilumina sin borde.
- Lo elegido lleva borde más grueso y una palomita, no solo color; una zona marcada lleva borde punteado.
- Los tres datos y lo ya aceptado están siempre a la vista: arriba en el teléfono, a la derecha en web.
- En el teléfono el panel de abajo mide lo mismo antes y después de leer, para que la foto no se mueva.
- Los avisos de estado se anuncian con `aria-live="polite"`.

### Textos (en `cabinetText.ts`; en web, «toca» pasa a «haz clic en»)

| Momento | Texto |
|---|---|
| Buscando | Buscando el texto de la foto… |
| Nombre | Toca el nombre del medicamento |
| Concentración | Toca la concentración |
| Caducidad | Toca la fecha de caducidad |
| Ayuda | Si no está marcado, pasa el dedo encima. |
| Ayuda (web) | Si no está marcado, arrastra el ratón encima. |
| Sin palabras | No encontramos texto. Pasa el dedo sobre el dato para leerlo. |
| Leído | Leímos esto. Corrígelo si hace falta. |
| No se leyó | No pudimos leer ahí. Marca otra vez o escríbelo a mano. |
| Fecha no leída | No pudimos leer la fecha. Marca otra vez o elígela a mano. |
| Campo con texto | Ahora dice «{valor}». Se cambia si usas lo leído. |
| Fecha entendida | Se pondrá {mar 2027} |
| Moviendo la foto | Estás moviendo la foto. Quita «Mover la foto» para marcar. |
| Dato en curso (web) | Ahora |
| Foto en el formulario | Ábrela para leer otro dato. Se guarda con el medicamento. · Abrir la foto · Cambiar foto |
| Nombre conocido | Ya lo escribiste antes: «{nombre}» |
| Acciones | Usar · Saltar · Listo · Acercar · Alejar · Girar · Mover la foto |
| Leyendo una selección | Leyendo lo que señalaste… |
| La foto no se puede abrir | No pudimos abrir la foto · Captúralo a mano. La foto se guarda con el medicamento. |
| Ayuda de la foto en el formulario | Con foto, señalas en la caja cada dato y la app lo lee en tu teléfono. (web: «en tu equipo») |
| Etiquetas | Lo que leímos · Datos de la foto · Palabras de la foto · Leer de la foto: {campo} (nombre accesible) |

La prueba de redacción que ya cuida el botiquín cubre también estos textos (Principio I).

## 4. `CabinetFormPage`

- Elegir foto llama a `open(file)` y abre la pantalla de la foto; ya no llena campos.
- `onAccept` pone el valor y la marca «Leído de tu foto».
- Con una foto recién elegida, el recuadro de la foto ofrece volver a abrirla y cada uno de los tres campos ofrece «Leer de la
  foto». Con una foto ya guardada, no.
- «Guardar en el botiquín» envía lo mismo que hoy.
