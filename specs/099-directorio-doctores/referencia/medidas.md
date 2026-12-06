# Medidas del mock — Directorio de doctores

Medido con Playwright (Chromium, vista de 2000 px) sobre `Directorio de doctores PediTrack.dc.html`: `getBoundingClientRect` y
`getComputedStyle` de cada elemento, relativo a su marco. Posiciones `[x, y  ancho×alto]` en px del marco. Sirve para construir (T017–T019,
y las fases 4 a 8) y para comparar la app antes de terminar (T046).

## Marcos

| | Teléfono | Web |
|---|---|---|
| Marco | 390 px de ancho, mínimo 844, radio 40, fondo `canvas`, dentro de un bisel de 10 px en tinta (410×864) | 1280 px de ancho, mínimo 760, radio 16, sombra |
| Barra lateral | no hay | 280 px en tinta (`aside`): logo en `[24,28]`, «Inicio» `[24,86 232×48]`, «Tus hijos», hijos de 44 px, «Familia» → «Botiquín» `[24,306]` y **«Doctores» `[24,354 232×44]` marcado** (`bg action`, radio 16, texto blanco 15/800), «Personal» → «Mi día» |
| Contenido | columna `[20 … 370]` (350 px): relleno `0 20 36`, separación 16 | `main` `[280 … 1280]` 1000 px: relleno `28 48 56`, separación 22 → columna `[328 … 1232]` (904 px) |
| Estado de barra | `10:24` en `[30,17]` (solo el dibujo del teléfono, no se construye) | — |

## A · Lista (A, A2, A3, A4, A5)

| Elemento | Teléfono | Web |
|---|---|---|
| «← Inicio» | `[20,47 54×44]` 15/700 `action` | `[328,28 54×44]` 15/700 |
| Título «Doctores» | `[20,95]` 28/900 tinta, alto 32 | `[328,76]` 34/900, alto 39 |
| Subtítulo | `[20,131]` 15/400 `body`, alto 23 | `[328,117]` 16/400 |
| «+ Agregar doctor» | `[20,170 350×52]` ancho completo, 17/800 blanco, `confirmed` (verde `#047857`), radio 16 | `[1047,76 185×52]` a la derecha del título |
| Enlace «Agregar desde tus consultas · N nombres» | `[20,234 283×44]` 15/800 `action` subrayado | `[328,163 283×44]` |
| Buscador (> 8) | `[20,294 350×48]` radio 14, borde 1 px `#94a3b8` (vacío) o 1 px tinta (con texto), lupa a 14 px | `[328,229 420×48]` |
| Conteo | `[20,358]` 14/700 tinta, alto 17 | `[328,299]` 15/700 |
| Tarjeta de la lista | `[20,327 350×272]` blanca, radio 22, sombra; filas de **68** (la 1.ª sin borde; las demás `border-top 1px #cffafe`) | `[328,269 904×256]`; filas de **64** |
| Fila (teléfono) | enlace `[20, y+5 227×58]` (o 330 de ancho sin «Llamar»): nombre 16/800 en `[36,+10]`, línea 14/400 `body` (`especialidad · consultorio`) | — |
| Fila (web) | rejilla: nombre `[348 · 261]` 16/800, especialidad `[625 · 218]` 15/400, consultorio `[859 · 218]` 15/400 (o «—»), «Llamar» `[1109 · 103]` a la derecha; columnas `1.2fr 1fr 1fr 119px`, separación 16 | |
| «Llamar» | `[255, y+7 103×44]` borde 2 px `action`, radio 14, 15/800 `action`, icono de teléfono 18 px a 16 px del borde | `[1109, y+12 103×44]` igual |
| Vacío (A2) | caja punteada 2 px `hint-border`, radio 22: `[20,166 350×246]`; texto 16/400 `body` en `[42,190 306×74]`; botón sólido **dentro** `[42,278 185×52]`; enlace a F `[42,344 283×44]` | `[328,163 904×237]`; texto 17/400 (520 de ancho); botón `[356,260 185×52]` |
| Nota de Cuidador (A3) | `[20,166 350×68]` fondo `hint`, borde 1 px `hint-border`, radio 14, 14/400 | `[328,163 904×47]` |
| Sin resultados (A5) | caja punteada `[20,298 350×121]`: título 17/800 `[42,322]`, texto 15/400 `[42,348]`; el buscador conserva lo escrito (borde tinta) | `[328,233 904×97]` |

## B · Detalle

| Elemento | Teléfono | Web |
|---|---|---|
| «← Doctores» | `[20,47 80×44]` | `[328,28]` |
| Título (nombre) y subtítulo | 28/900 `[20,95]`; `Pediatra · Hospital Ángeles` 15/400 `[20,131]` | 34/900 `[328,76]`; 16/400 |
| Tarjeta de datos | `[20,166 350×448]`, relleno 18 (contenido en x=38) | `[328,163 438×416]` (columna izquierda de 438 px; a la derecha `[794 … 1232]` van «Próximas citas» y «Consultas con este doctor») |
| Fila de teléfono | título `Teléfono · Consultorio` 13/700 tinta; número 17/800 tinta (enlace `tel:`); «Llamar» `[249,188 103×44]` a la derecha; separador 1 px `#cffafe` | igual con «Llamar» en `[639,191]` |
| Consultorio / Dirección / Nota | título 13/700; valor 16/400 `body`; «Abrir en Maps» `[189,425 163×44]` (borde 2 px `action`, radio 14, pin 18 px) a la derecha de la dirección; filas de ~81 px con separador | igual |
| Secciones «Próximas citas» / «Consultas con este doctor» | `h2` 18/900 con conteo 14/700 `muted` a la derecha; tarjeta con filas de 64 (fecha 16/800 + chip del sujeto `Mateo` 13/800 con borde 1 px `hint-border` + línea 14/400 + chevron 18 px) | `h2` 20/900; filas de 56 con fecha, chip y texto en línea |
| «Editar» y «Quitar del directorio» | «Editar» `[20,1110 105×48]` borde 2 px, radio 16, 16/800; «Quitar del directorio» `[135,1112 166×44]` botón de texto 15/800 `action` | `[328,595]` y `[443,597]` |

## C · Formulario (C, C2, C3)

| Elemento | Teléfono | Web |
|---|---|---|
| Título | «Agregar doctor» / «Editar doctor» 28/900 `[20,95]` | 34/900 `[328,76]` |
| Tarjeta | `[20,139 350×807]` relleno 18 (contenido x=38, ancho 314), separación entre campos 18 | `[328,137 640×813]` relleno 26 (contenido x=354, ancho 588) |
| Etiqueta | 13/700 tinta, alto 15, a 6 px del campo; «· Obligatorio» / «(opcional)» 13/600 `muted` | igual |
| Campo | alto **48**, radio 14, borde 1 px `#94a3b8`, texto 16 | igual |
| Teléfono + Etiqueta | en una fila: `169` + 10 + `135` | `327` + 10 + `251` |
| «+ Agregar otro teléfono» | `[38,410 314×48]` borde **2 px punteado** `hint-border`, radio 14, 15/800 `action` | `[354,416 588×48]` |
| «Son 2 teléfonos, el máximo.» | 14/600 `muted`, alto 17 | igual |
| Enlace «Buscar «…» en Google Maps» | `[38,650 314×54]` 15/800 `action`, pin 18 px a la izquierda, flecha 15 px a la derecha, hasta 2 líneas | `[354,656 588×44]` |
| Nota | `textarea` de 98 px de alto | igual |
| Error (C2) | campo con borde **2 px tinta**; texto debajo `[38,232 314×17]` 14/800 tinta (para el teléfono, debajo del campo de 169 px) | igual |
| Barra de acciones | `[0,975 390×91]` pegada abajo: fondo `canvas`, borde superior 1 px `#cffafe`; «Cancelar» `[20,988 110×52]` (contorno, 16/800) y «Guardar» `[140,988 230×52]` (sólido verde, 17/800), separación 10 | sin barra: «Cancelar» `[678,968 118×52]` y «Guardar» `[808,968 160×52]` a la derecha del final de la tarjeta, separación 12 |

## D–G (para las fases siguientes)

- **D** «Nueva consulta»: el campo «Doctor» `[38,352 314×48]` con borde **2 px tinta** (enfocado) y la lista de sugerencias debajo `[38,416 314×112]` (blanca, radio 22; opciones de 56 px: nombre 16/800 + especialidad 14/400; la primera con fondo `hint`). **D1**: bloque `[38,418 314×150]` fondo `hint`, borde 1 px `hint-border`, radio 14, texto 15/400 y «Guardar en el directorio» `[55,509 206×44]` de contorno. **D1b**: hoja inferior `[0,457 390×443]` radio 28 con manija `[175,467 40×5]`, título 22/900, texto 14/400, tres campos de 48 y «Ahora no» `[20,822 111×52]` + «Guardar» `[141,822 229×52]`; fondo `ink` al 55 %.
- **E** el doctor en la consulta/cita: enlace de 44 px con nombre y «Llamar»; **E1** texto simple + «Guardar en el directorio».
- **F** «Agregar desde tus consultas»: filas con «N consultas · última el …» y «Agregar» de contorno.
- **G** entradas: fila «Doctores» en «Lo demás» y en la barra lateral.
