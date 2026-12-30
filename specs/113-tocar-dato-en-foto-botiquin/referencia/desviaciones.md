# Desviaciones del mock «pantalla-foto» (spec 113)

Comparación del 2026-12-29 entre `pantalla-foto.html` y la app, a 390 y 1280 px, en claro y oscuro, estado por estado, con la caja
dibujada por el propio mock como foto (la leyó el lector real). La app se montó sin sesión ni servidor, con la cuenta simulada.

## Diferencias que se quedan

| Dónde | Mock | App | Motivo |
|---|---|---|---|
| Qué palabras se marcan y qué se lee | Cajas perfectas; «160 mg/5 ml», «CAD 03/27» | Las que detecta el lector («infantil» partida; la letra chica con huecos) | Son datos del lector, que no se cambia en estas tareas |
| Borde de las palabras sin elegir | Según el tamaño de letra de la foto | En las palabras de 9 px o más de alto con la foto completa | El lector da cajas, no tamaños de letra |
| Palomita y grosor de los bordes en web | Escalados con la foto (algo más grandes que en teléfono) | La misma medida en teléfono y web | Las marcas se dibujan en píxeles de pantalla para que no cambien al acercar |
| «Listo» al abrir | Sin contorno de foco | Puede verse el contorno de foco del navegador | El foco empieza en «Listo» (diálogo accesible) |
| Mientras lee lo señalado | No se dibujó | «Leyendo lo que señalaste…», barra y «Saltar» | El contrato pide indicarlo y no daba texto |
| Fecha corregida sin una fecha posible | No se dibujó | «No pudimos leer la fecha. Marca otra vez o elígela a mano.» bajo el texto, con «Usar» apagado | El contrato pide validar otra vez y no proponer |
| Barra de «Buscando» | Fija al 45 % | Sigue el avance del lector (mínimo 45 %) y late, salvo con `prefers-reduced-motion` | Indica que sigue trabajando |
| Panel del teléfono con «Se pondrá» y «Ahora dice» a la vez | No se dibujó | Menos relleno arriba y abajo | Para que quepa sin cambiar el alto de 212 px |
| Formulario: encabezado, «Foto de la caja (opcional)», unidad, nota, «Guardar» y los rótulos Mes, Año y Día | No se dibujan | Como estaban | El mock solo dibuja lo nuevo |
| Formulario: etiqueta con «Leído de tu foto» y «Leer de la foto» sin sitio | No se dibujó (concentración vacía) | La etiqueta pasa debajo del nombre del campo y el botón queda a la derecha; con muy poco ancho (web de 1024 px) baja el botón | Caben los tres sin encimarse |
| Formulario web: columna de concentración de 314 px | A 1280 px | Solo desde 1280 px; más angosto, dos columnas iguales como antes | A 1024 px con barra lateral no cabe junto a la cantidad |
| Foto que el navegador no puede mostrar | No se dibujó | «No pudimos abrir la foto» y «Captúralo a mano. La foto se guarda con el medicamento.», con «Cambiar foto» | R7; el contrato no daba texto |
| Ayuda del recuadro sin foto | No se dibujó | «Con foto, señalas en la caja cada dato y la app lo lee en tu teléfono.» (web: «en tu equipo») | La anterior prometía proponer los datos sola |
