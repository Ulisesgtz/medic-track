# Contrato: formas de los esqueletos

**Ficha: aprobada por el dueño el 2026-12-27.** Dibujos: [teléfono](../referencia/formas-telefono.png) y [web](../referencia/formas-web.png).

## Reglas

- Color `skel` sobre tarjetas `surface` con borde `hint-edge` de 1.5 px y esquinas de 22 px, en claro y en oscuro.
- Fijas: sin parpadeo ni brillo. Sin texto, sin cifras, sin verde ni ámbar.
- «← Inicio» se ve de verdad desde el principio: no depende de ningún dato.
- El lugar de «Nueva consulta» solo se reserva en web; si la persona no puede agregar, se quita sin mover nada.

## Ficha del niño

| Parte | Teléfono | Web |
|---|---|---|
| Barra lateral | no existe | 280 px, misma banda oscura |
| Encabezado | círculo de 52 px y 2 barras | círculo de 60 px, 2 barras y botón de 52 px |
| Hoy | alta: toda la pantalla (`100dvh`) con renglones grises (ver abajo) | tarjeta de 230 px, 3 columnas y 1 bloque |
| Columna derecha | no existe | 1 tarjeta de 100 px |
| Índice | una fila de pastillas de 44 px | pastillas de 44 px en dos filas |
| Consultas | título y 2 filas | igual |
| Suplementos | título, 1 fila y botón | igual |
| Actividades | título y 2 filas | igual |
| Bitácora | título, 1 fila y botón | igual |
| Documentos | título, 3 filas y botón de 56 px | igual |
| Cartilla | título, 1 fila y nota | igual |
| Crecimiento | título y 1 fila | igual |
| Ficha | título y tarjeta de 180 px con 3 barras y el botón (150x44) | igual |
| Lo demás | 4 filas de 52 px | tira de 64 px |

**Decisión del dueño, 2026-12-27: en teléfono, «Hoy» alta con renglones grises; sustituye los 240 px del dibujo aprobado.** Mientras «Hoy» no llega, en teléfono solo se dibuja su forma, sin nada debajo: la barra del título y
renglones como los de una toma (60 px: cuadro de 36, dos barras y un botón de 96x44 a la derecha, línea `hint-edge`), 24
renglones recortados por la tarjeta, que alcanzan para la pantalla más alta con diseño de teléfono. La tarjeta mide `100dvh`,
así pasa del borde inferior sin tener que restar la cabecera. Al llegar «Hoy» aparecen debajo las formas de lo que falte. Si
vencen los 3 s sin «Hoy», vuelve a su forma de 240 px (2 bloques) para que lo que ya llegó quede a la vista. Web no cambia.

Fila: 68 px en teléfono y 64 px en web, con cuadro de 36 px y 2 barras. Título: renglón de 44 px.

«En caso de», el tratamiento y «Resumen del día» no tienen forma mientras esperan (FR-009), ni la cita en teléfono. En web la
cita es la que guarda la tarjeta de 100 px de la columna derecha mientras no responde.

Anchos de los títulos, como en los dibujos: Consultas 90, Suplementos 120, Actividades 110, Bitácora 80, Documentos 120,
Cartilla 180, Crecimiento 110 y Ficha 60 px. Los espacios son los de la pantalla real: entre secciones 20 px (teléfono) y 24 px
(web); dentro, 10 y 12 px (Documentos, 16).

Las formas de las Historias 2 y 3 salen de estas mismas piezas y se enseñan al dueño al empezar cada historia.
