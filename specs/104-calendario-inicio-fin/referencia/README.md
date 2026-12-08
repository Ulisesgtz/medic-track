# Handoff · Calendario del tratamiento — inicio y fin de cada medicamento (Turno 2)

Qué es: una **etiqueta de texto** («Inicio», «Fin» o «Un día») al pie de la píldora del día, con el color del medicamento.
Qué no cambia: puntos, día elegido, hoy, flechas, leyenda, colores por medicamento.
Qué sí cambia: la altura de la fila cuando hay etiquetas (necesario para que quepan).

Archivos: `referencia-telefono.html`, `referencia-web.html`, `referencia-casos.html` (se abren tal cual en el navegador), `reglas-marcas.js` (lógica), `tokens.json`.
Todo lo de abajo está medido sobre esas referencias.

## 1. Regla de negocio
- `e` (fin) es siempre el **último día con toma**. Si se finaliza antes: `e` = día en que se finalizó. Si se recorre: `e` = nueva última toma.
- Por día se dibuja **una etiqueta por tipo**, en este orden: Inicio, Fin, Un día. Nunca una por medicamento.
- Inicio = medicamentos con `s = día` y `e ≠ día`. Fin = `e = día` y `s ≠ día`. Un día = `s = e = día`.
- Si varios medicamentos comparten tipo, la etiqueta se divide en **tiras iguales de izquierda a derecha, en orden de medicamento** (igual que los puntos).
- Los días fuera del tratamiento no llevan etiqueta ni píldora (solo número gris).

## 2. Medidas · TELÉFONO (390 px)
| Elemento | Valor |
|---|---|
| Margen de pantalla | 12 px · tarjeta del calendario 366 px, radio 22, relleno 12, sombra `0 10px 28px rgba(4,37,43,.10)` |
| Encabezado | flechas 44 × 44, radio 12, borde 1 px #cffafe, fondo #ecfeff, glifo 22/800 #0e7490 · título 17/900 #04252b · separación 6 |
| Separación entre encabezado, días y «Ver mes» | 10 |
| Fila de letras L M M J V S D | alto 16, 12/800 #64748b |
| Cuadrícula | 7 columnas iguales, separación 4 · celda 45.4 px (a 360 px de pantalla: 41.1) |
| Píldora | radio 12, borde 1 px #cffafe, fondo #ecfeff · relleno superior 7 · número 15/18, 800 (elegido 900), #04252b |
| Puntos | rejilla 3 columnas de 9 px, separación 3, 5 px bajo el número, aro 2 px (sin cambios) |
| **Alto de píldora** | **56** sin etiquetas · **73** con 1 · **91** con 2 · **109** con 3. Fórmula: `55 + 18·k` (k ≥ 1). Todas las píldoras de la misma semana usan el mismo alto (k = máximo de la fila) |
| **Etiqueta** | a 3 px de izquierda, derecha y abajo · alto 15 · radio 8 · texto 11/15, peso 800, blanco, centrado, sin saltos · separación entre etiquetas 3 |
| Texto de la etiqueta | «Inicio», «Fin», «Un día» (sin números) |
| Etiqueta en día elegido | igual, más `box-shadow: 0 0 0 1.5px #a5f3fc` |
| Día elegido | fondo y borde #04252b, aro `0 0 0 2px #22d3ee`, número blanco 900, puntos #22d3ee (dado) o aro #a5f3fc (no dado) |
| Hoy (si no es el elegido) | `inset 0 0 0 1.5px #04252b` |
| Área táctil | la píldora completa, ≥ 45.4 × 56 (a 360 px: 41.1 × 56; ver nota 1) |
| «Ver mes» / «Ver semana» | botón de texto, alto 44, 15/800 #0e7490 |
| Leyenda (otra parte de la pantalla) | círculo 24 con número 13/900 blanco, nombre 14/800 #1e293b, 2 columnas, separación 6 × 12 |
| Texto del día elegido | tarjeta blanca radio 22, relleno 14 × 16; título 16/900; filas «Inicio / Fin / Un día» (columna 52 px, 800) + medicamentos 15/600 |

## 3. Medidas · WEB (1280 px)
| Elemento | Valor |
|---|---|
| Barra lateral | 220 px · contenido: relleno 28 / 32 / 36, columnas separadas 24, columna derecha 300 px |
| Tarjeta del calendario | blanca, radio 22, relleno 20, sombra `0 10px 28px rgba(4,37,43,.10)`, separación interna 14 |
| Fila de encabezado | flechas 36 × 36 (radio 12, glifo 20/800), título «Octubre 2026» 22/900 sin saltos; leyenda a la derecha en la misma fila, alineada a la derecha, máx. 430 px de ancho, 2 líneas, separación 6 × 16 |
| Cuadrícula | 7 columnas, separación 6 · celda ≈ 85.1 px |
| Número del día | 16/18 800 |
| **Alto de píldora** | **60** sin etiquetas · **76** con 1 · **97** con 2 · **118** con 3. Fórmula `55 + 21·k` |
| **Etiqueta** | igual que en teléfono pero alto 18, radio 9, texto **12/18 800**; **lleva los números**: «Inicio 1·2·3», «Fin 4», «Un día 5» |
| Tarjeta «Cómo leer el calendario» | blanca, radio 22, relleno 18, filas de 34 px mín., muestra en columna de 84 px, texto 14/600 #1f3d44 |
| Filas nuevas | separadas de las tres existentes por una línea de 1 px #cffafe: muestra «Inicio» (#0e7490), «Fin» (#7c3aed), «Un día» (#78350f), 84 × 18, radio 9, 12/800 blanco |
| Texto de ayuda | «El color de la etiqueta es el del medicamento. Si hay varios el mismo día, la etiqueta lleva sus números, como en la leyenda. Si finalizas un tratamiento antes, el fin queda en el día en que lo finalizaste.» 14/600 |

## 4. Colores y contraste (WCAG 2.1, calculados)
Texto blanco sobre cada etiqueta (mín. 4.5): #0e7490 5.36 · #7c3aed 5.70 · #db2777 **4.60** · #2563eb 5.17 · #475569 7.58 · #78350f 9.07.
Los seis pasan, así que no se cambió ningún color. Etiqueta sobre píldora #ecfeff (mín. 3): todas ≥ 4.42.
Sobre el día elegido #04252b, el color solo no basta: #7c3aed 2.82, #475569 2.12 y #78350f 1.77 no llegan a 3 : 1, y #0e7490 (3.00) y #2563eb (3.11) quedan al límite. Por eso la etiqueta lleva el aro #a5f3fc (12.9 : 1 contra #04252b). Ver la tabla completa en el canvas, sección «Contraste».

## 5. Estados que construir
Día (existente): fuera del tratamiento · dentro · elegido · hoy. Etiquetas nuevas:
1. Sin etiqueta (56 / 60 px)
2. Inicio (1 medicamento)
3. Fin (1 medicamento)
4. Un día
5. Inicio + Fin (dos etiquetas apiladas, 73 → 91)
6. Inicio ×2 y ×3 (tiras; web con números)
7. Fin ×2 y ×3
8. Cualquiera de los anteriores en día elegido (con aro #a5f3fc), en hoy (dentro del aro de 1.5 px) y en finalizado (se dibuja igual que Fin; el aria-label agrega «(finalizado)»)
9. Fila con 3 tipos (Inicio, Fin y Un día): 109 px teléfono / 118 px web. No está dibujada; la regla es la misma.
Vistas: teléfono semana · teléfono mes · web mes (siempre).

## 6. Accesibilidad
- Cada píldora es un `<button>` con `aria-label`: «19 de octubre, elegido, inicio de Amoxicilina, Paracetamol y Ambroxol» (usa `ariaDia` en `reglas-marcas.js`). Las etiquetas no son tocables ni se anuncian aparte.
- Nunca solo el color: la etiqueta dice Inicio / Fin / Un día con texto; el medicamento se identifica por orden de tiras, números (web) y texto del día elegido.
- Sin rojo, verde ni ámbar de significado, ni iconos de alerta.

## 7. Notas para quien construye
1. Con celdas de 41 px (pantallas de 360 px), «Un día» mide 32.2 px y cabe en la etiqueta de 35.1 px; no subas la fuente de 11 px sin revisarlo.
2. Alto de la fila: cámbialo por semana, no por píldora; si no, la fila se ve desalineada.
3. El orden de las tiras es el del medicamento (1 a 6), no el de la lista de eventos.
4. `e` ya trae el día de finalizado o recorrido: no hace falta lógica extra para los casos 7.
