# Medidas del mock — Documentos y estudios

Medido con Playwright (Chromium) sobre `Documentos y estudios PediTrack.dc.html`: `getBoundingClientRect` y `getComputedStyle` de cada
elemento, relativo a su marco. Posiciones `[x, y  ancho×alto]` en px. Sirvió para construir (T041 a T043) y para comparar la app antes de
terminar (T048); las capturas lado a lado (mock a la izquierda, app a la derecha) están en `comparacion/<estado>-phone.png` y `-web.png`.

## Marcos

| | Teléfono | Web |
|---|---|---|
| Marco | 390 px, relleno `0 20 36` (D: `0 20 120` por la barra fija), separación 16 | 1280 px, barra lateral de 280 px, `main` con relleno `28 48 56`, columna de 904 px |
| «← …» | 44 px de alto, 15/700 `action` | igual |
| Título | 28/900 tinta | 34/900 |
| Subtítulo | 15/400 `body` | 16/400 |
| Botón del encabezado | 52 px, 17/800, `confirmed`, radio 16 | igual, a la derecha del título |

## A, A2, F, F2, I · Sección «Documentos» del detalle del hijo

| Elemento | Medida |
|---|---|
| Título de la sección | h2 20/900; «N en total» 14/700 `muted`; chip «Plan completo» 12/800 mayúsculas, espaciado .06em |
| Tarjeta de filas | radio 22, sombra suave; 3 filas de mínimo 68 con icono de 44 px (radio 12, borde 1.5 `hint-edge`, fondo `hint`); fila «Ver todos (N)» de 52 |
| «Agregar documento» | 56 px, borde 2 px punteado `hint-border`, radio 22 |
| A2 (vacío) | caja punteada 2 px, relleno `22 20`, título 17/800, texto 15/400 |
| I (titular) | nota en caja `hint`, relleno `12 14`, radio 14, borde 1.5 `hint-border`, 14/1.5 |

## B, B2 · Lista

| Elemento | Teléfono | Web |
|---|---|---|
| Filtro | chips de 44 px, radio 999, relleno `0 16`, 15/800, separación 6, borde 1.5 (`action` el elegido) | igual, en varias líneas |
| Conteo | 14/700 | 15/700 |
| Año | h2 18/900 + conteo 13/700 `muted` | igual |
| Fila | mínimo 72, título 16/800, «Tipo · fecha» 14, adjuntos 13/700 `muted` | tabla de 5 columnas (`1.6fr 1fr 130px 160px 20px`), filas de 68, encabezado 13/700 |

## C · Detalle

Tarjeta de datos con relleno 18 (24 en web) y separación 14; icono del tipo de 48 px; etiquetas 13/700, valores 16/1.5; autoría 14 `muted`;
h2 18/900; filas de archivo de mínimo 60 con recuadro de 52 px (radio 10, borde 1.5); «Abrir» 44 px, radio 14, relleno 18, 15/800 con borde
2 px `action`; «Editar» 48 px, radio 16, relleno 28, 16/800. Web: rejilla `1fr / 1.2fr`, separación 28.

## D a D6 · Formulario

Tarjeta con relleno 18 (26 en web) y separación 20; campos de 48 px, borde 1.5, radio 14; chips de tipo con relleno `0 14 0 10`, separación 8; nota
mínimo 84; archivos de mínimo 60 con recuadro de 44 px; borrador de liga con relleno 14, radio 16, borde 1.5 `hint-border`, fondo `hint`; barra fija
del teléfono con relleno `12 20 26` y borde superior `hint-edge`; web: columna de 720 px y botones a la derecha (separación 12).

## E · Confirmar «Eliminar»

Teléfono: hoja con asidero de 40×5, título 22/900, botones en fila (Cancelar 166×52, Eliminar 174×52, sólido `confirmed`). Web: diálogo de 520 px.

## G, G2, H, H2

G: nota de Cuidadora en caja `hint`, sin «Agregar», «Editar» ni «Eliminar». H: franja «Sin conexión · datos de las 08:15»; botón deshabilitado con
`#cbd5e1` (borde), `#f1f5f9` (fondo) y `#64748b` (texto); nota bajo la fila en burbuja pálida con relleno `8 12`, radio 12, 14/700.
