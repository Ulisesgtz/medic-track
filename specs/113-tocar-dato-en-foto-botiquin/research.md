# Investigación: Tocar en la foto el dato que se quiere leer (spec 113)

## Punto de partida

- `CabinetFormPage` llama a `useOcrSuggestion().runOcr(file, { words: true })` y pasa el resultado a `parseMedicineText`, que
  adivina nombre, concentración y caducidad; `applyProposal` llena los campos vacíos.
- El lector es `tesseract.js` 7.0.0, en el teléfono, con el idioma `spa` (`4.0.0_best_int`).
- La app no fija el modo de segmentación, así que usa el de fábrica: `SINGLE_BLOCK` (6), **un bloque uniforme de texto**.
- De cada palabra solo se guarda la altura; su posición en la foto se descarta.
- El botiquín es el único que pide `words`; recetas y cartilla usan la lectura simple.

## Prueba exploratoria (2026-12-29)

Cuatro cajas **simuladas** (logotipo de color, 2400 × 1700 px, inclinación de hasta 3°, algo de desenfoque), leídas en la
computadora. Sirve para elegir entre opciones; **no demuestra que se cumpla SC-001**, que pide fotos reales.

**Leer toda la foto: ¿aparece el nombre?** (en grises)

| Lado largo | Un bloque (6, el de hoy) | Texto disperso (11) |
|---|---|---|
| 2400 px | 0 de 4 | 1 de 4 |
| 1200 px | 0 de 4 | 3 de 4 |

**Leer solo una zona** (en grises, contraste estirado, letra a unos 64 px de alto, modo de un renglón, 7)

| Dato | Zona con 25 % de holgura | Zona con 50 % de holgura |
|---|---|---|
| Nombre | 3 de 4 | 3 de 4 |
| Concentración | 3 de 4 | 1 de 4 |
| Caducidad | 4 de 4 | 4 de 4 |

Lo que se aprendió:

1. **El error de hoy empieza antes de adivinar**: con el modo actual el nombre del logotipo ni siquiera aparece en lo leído.
   Ninguna regla para escoger el nombre podía arreglarlo.
2. **Marcar la zona (Historia 2) es indispensable**, no un respaldo: el nombre que falta en la lectura completa sí se lee en
   su recorte.
3. El nombre que falló está en letra manuscrita («Sinuberase» → «Sinublerase»): el límite que la spec ya reconoce.
4. «ml» se leyó varias veces «mI» o «mi». Con 50 % de holgura entra texto vecino.
5. La opción `rectangle` del lector, que no cambia el tamaño, devolvió vacío un «500 mg»; el mismo recorte llevado a 64 px de alto se
   leyó bien.
6. Invertir los colores no mejoró la lectura completa.
7. Cada zona tardó menos de 0.12 s en la computadora; la foto completa, entre 0.2 y 0.9 s.

## R1 — Detectar palabras: texto disperso sobre una copia chica

- **Decisión**: primera lectura en modo `SPARSE_TEXT` (11), sobre una copia en grises de 1200 px de lado largo. Las posiciones se
  convierten a la foto derecha de hasta 3000 px. Se muestran las palabras con un número o al menos 2 letras, y confianza ≥ 40
  (al principio se pedían 2 caracteres, y el «2» de «2 g/100 ml» no se podía tocar).
- **Justificación**: encontró el nombre en 3 de 4 contra 0 de 4, y en menos tiempo.
- **Alternativas**: modo automático (3), sin mejora clara en la prueba; dos lecturas de distinto tamaño, el doble de espera
  (se reconsidera solo si las fotos reales lo piden); invertir colores, sin mejora.

## R2 — Leer lo señalado: recorte preparado, un renglón

- **Decisión**: recortar de la foto de 3000 px, pasar a grises, estirar el contraste, llevar la letra a unos 64 px de alto
  (ampliando o reduciendo), agregar 16 px de margen y leer en modo `SINGLE_LINE` (7). Si sale vacío o con confianza < 60, probar `SINGLE_WORD` (8) y
  `SINGLE_BLOCK` (6) y quedarse con la de mayor confianza.
- **Palabras tocadas**: cada una se recorta con 25 % de holgura y se lee aparte; se juntan en orden de lectura (renglón y luego
  izquierda a derecha). Si la lectura nueva sale vacía o solo con símbolos, queda la de R1.
- **Zona marcada con el dedo** (agregado tras la primera medición, `d853a7b`): se lee de tres formas y se propone el valor que más se
  repite; en empate, el de mayor confianza. Son: (1) como se describe arriba; (2) igual, con letra a 96 px; (3) ajustada al renglón: se
  mira un poco más allá de lo marcado para completar letras cortadas, se borra lo que no es del renglón y se lee cada uno por separado.
- **Justificación**: el recorte a tamaño fijo leyó lo que `rectangle` dejó vacío.
- **Alternativas**: `rectangle` (más simple, pero no ajusta el tamaño); usar solo el texto de R1 (contradice FR-005).

## R3 — Un lector abierto mientras se elige

- **Decisión**: un hook nuevo, `useBoxReader`, abre **un** lector al elegir la foto, lo usa para detectar y para cada zona, y lo
  cierra al salir de la pantalla de la foto. Reutiliza `uprightForOcr`, `bestRotation`, `rotatedCopy` y `ocrAssets`.
- **Justificación**: abrir un lector por zona repetiría la carga. Mantenerlo separado de `useOcrSuggestion` deja intactas
  recetas y cartilla (FR-021).
- **Consecuencia**: `useOcrSuggestion` pierde la opción `words`, que ya nadie usa.
- **Alternativa**: ampliar `useOcrSuggestion`; mezcla dos ciclos de vida y arriesga las recetas.

## R4 — De la lectura al campo

- **Nombre**: el texto tal cual, sin símbolos en las orillas y con espacios simples. No se cambian mayúsculas: se copia la caja.
- **Concentración**: si la lectura contiene una con unidad, se propone esa; si no, el texto leído, para corregirlo. Solo aquí,
  `mI`, `mi` y `m1` después de un número se toman como `ml`, porque es una confusión de letras del lector.
- **Número cortado** (`a29e936`, `beeabe9`): «O.5 mg» y «.5 mg» son «0.5 mg»; un número al que le falta el principio («D.5 mg») o que vale
  cero no se propone como concentración: queda el texto leído. El formulario actual usa la misma regla y en ese caso deja el campo vacío.
- **Caducidad**: se busca una fecha en cualquier parte de lo leído; ya no hace falta «CAD». Se conservan los formatos y la
  validación actuales y se agrega el espacio como separador numérico («08 2028»). Sin fecha posible, no se propone nada.
- **Nombre conocido**: se conserva `matchKnown`, ahora como atajo que hay que tocar (FR-014).
- **Se elimina**: elegir el nombre por tamaño de letra o por renglón limpio, y `applyProposal`.

## R5 — Gestos y accesibilidad

- **Decisión**, con Pointer Events y sin dependencia nueva:
  - **un toque** elige o quita la palabra más cercana, a 22 px de pantalla o menos; un hueco no hace nada;
  - **arrastrar** (más de 10 px) marca una zona, de **al menos 44 px de pantalla de alto** (el ancho de un dedo), centrada en la altura
    media del arrastre y recortada a la foto: un trazo horizontal sobre un renglón lo lee. Con letra más alta que 44 px en pantalla hay que
    marcar la zona en diagonal para cubrirla;
  - **dos dedos** acercan y mueven;
  - botones **Acercar**, **Alejar**, **Girar** y **Mover la foto**; con este último activo, un dedo o el ratón mueve la foto.
- **Teclado y lector de pantalla**: cada palabra es un botón con `aria-pressed`, dentro de un grupo con una sola parada de
  tabulador y flechas para recorrerlas. Marcar una zona no tiene equivalente con teclado; el camino es escribir el dato (FR-017).
- **Alternativas**: biblioteca de gestos (dependencia para tres gestos); que arrastrar mueva y marcar pida un botón (esconde la
  acción que la prueba mostró indispensable).

## R6 — Medir con fotos reales antes de la pantalla

- **Decisión**: construir primero R1, R2 y R4 sin interfaz, y un script que los corre **en Chromium y WebKit** sobre las fotos
  del dueño, con las zonas anotadas en un archivo. Informa, por caja, la forma actual contra la nueva.
- **Fotos**: `fotos-cajas/` en la raíz, agregada a `.gitignore` **antes** de copiar nada. El informe con textos de cajas tampoco se
  sube; a este archivo pasan solo los conteos.
- **Compuerta**: si no se cumple SC-001, el trabajo se detiene y decide el dueño.
- **Justificación**: es barato, y el código que mide es el mismo que usará la app.
- **Alternativa**: medir en Node; no prueba el recorte hecho por el navegador.

## R7 — Fotos que el navegador no puede mostrar

- **Decisión**: si la foto no se puede abrir como imagen (HEIC fuera de Safari), la pantalla de la foto no se abre; el formulario
  dice que se capture a mano y la foto se guarda como hoy (FR-020).

## Medición con fotos reales (T010, 2026-12-29)

10 fotos del dueño, con textos confirmados por él y zonas marcadas antes de medir. Solo conteos; los textos leídos no se suben.
Antes de medir se corrigió R4: las concentraciones de dos principios activos se proponen completas (`14098ce`).

| Dato | Navegador | Hoy | Marcando la zona | Tocando palabras |
|---|---|---|---|---|
| Nombre | Chromium | 0 de 10 | 5 de 10 | 0 de 5 (en las otras 5 no había qué tocar) |
| Nombre | WebKit | 0 de 10 | 6 de 10 | 0 de 6 (en las otras 4 no había qué tocar) |
| Concentración | Chromium | 1 de 8 | 5 de 8 | 2 de 3 |
| Concentración | WebKit | 0 de 8 | 5 de 8 | 1 de 4 |

- **SC-001 no se cumple** (pide 7 de 10): supera a la forma actual, pero no llega. **SC-002 tampoco** (5 de 8; hacían falta 6).
- El nombre completo se detecta en 2 (Chromium) y 3 (WebKit) de 10 fotos: tocar palabras no sirve como gesto principal para el nombre.
- La caducidad no se ve en ninguna foto; queda sin medir con cajas reales.
- Tiempo, en computadora: leer una zona, 81 ms (Chromium) y 246 ms (WebKit) de mediana. Sin medir en teléfonos.

**Valores de R1 y R2: ninguno cambió.** La app se midió una vez. Aparte, fuera del código, se exploraron 12 combinaciones de tamaño de
letra y contraste sobre las mismas fotos. La mejor para el nombre (letra a 96 px) dio 9 y 8 de 10, pero al repetir con cada zona movida
de 4 formas no ganó a 64 px: 20 contra 22 de 40 en Chromium y 19 contra 23 de 40 en WebKit. Era ajuste a estas fotos y se descartó.

**Lo que sí influye es qué tan justa es la zona** (nombre, letra a 64 px, misma prueba de zonas movidas, iguales en los dos
navegadores): 8 de 10 con la zona pegada al texto y 4 de 10 con la zona holgada, que deja entrar renglones vecinos. Es una pista, no una
prueba: habría que ajustar la zona al renglón automáticamente y medirlo con fotos nuevas.

**Fallo encontrado en R4**: si el lector tomaba el cero de «0.5 mg» por una letra «O», se proponía «5 mg», también en el formulario
actual. Corregido antes de la segunda medición.

**Decisión del dueño (2026-12-29)**: un intento más, sin pantalla: ajustar la zona al renglón, corregir el «0.5 mg» y volver a medir.

## Segunda medición (2026-12-29)

Mismas 10 fotos, mismos textos y mismas zonas; el código de `beeabe9`, medido una vez.

| Dato | Navegador | Hoy | Zona, primera medición | Zona, ahora |
|---|---|---|---|---|
| Nombre | Chromium | 0 de 10 | 5 de 10 | 7 de 10 |
| Nombre | WebKit | 0 de 10 | 6 de 10 | 7 de 10 |
| Concentración | Chromium | 1 de 8 | 5 de 8 | 6 de 8 |
| Concentración | WebKit | 0 de 8 | 5 de 8 | 6 de 8 |

**SC-001 y SC-002 se cumplen en estas fotos, justo en el mínimo, y eso todavía no basta**:

- El ajuste se eligió probando variantes sobre estas mismas 10 fotos (3 corridas de exploración más, fuera del código), así que el
  resultado es optimista.
- Con cada zona en 5 posiciones (la original y las 4 movidas), el nombre sale bien en 33 de 50 (Chromium) y 32 de 50 (WebKit): cerca de
  2 de cada 3, por debajo de la meta. La concentración, en 30 y 31 de 40: arriba de la meta.
- Aún puede salir una concentración equivocada que parece válida, por ejemplo solo una parte de lo impreso. El padre tiene que revisarla.
- El formulario actual ya no propone el número cortado, pero sigue proponiendo solo la primera de dos concentraciones.
- Leer una zona tarda más: 364 ms (Chromium) y 913 ms (WebKit) de mediana en computadora, con lecturas en paralelo. Sin medir en teléfonos.
- Tocar palabras sigue sin servir para el nombre: 0 de 6 y 1 de 8.

**Comprobación propuesta con unas 5 cajas nuevas**, sin cambiar el código antes de medir: si el nombre sale bien en 4 de 5 o más en los
dos navegadores, se construye la pantalla; con 2 o menos en alguno, se deja de autorrellenar; en otro caso decide el dueño.

**Decisión del dueño (T011, 2026-12-29)**: construir la pantalla ya, con la lectura actual y **sin** la comprobación con cajas nuevas.
Queda sin saberse si la meta se cumple con otras cajas; los números de arriba son los únicos que hay.
