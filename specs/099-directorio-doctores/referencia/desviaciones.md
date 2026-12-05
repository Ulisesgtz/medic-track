# Desviaciones del mock — Directorio de doctores

Mock: `Directorio de doctores PediTrack.dc.html` (Claude Design, 2026-12-04, estados A–H). Lista inicial del plan; se completa al
medir la app contra el mock antes de terminar.

| # | Dónde | Mock | App | Motivo | Estado |
|---|---|---|---|---|---|
| 1 | C2 y D1: errores de campo | Tinta y negrita con borde de 2 px, sin rojo | Igual que el mock | El sistema tiene hoy **dos rojos** (`--color-error` en la ficha; `text-red-700` en citas y botiquín). El mock pide una sola regla. | **Pendiente del dueño**: ¿errores sin rojo en todas las pantallas, o el rojo del token en todas? |
| 2 | G: entrada del inicio | Fila «Doctores» en «Lo demás» debajo de una fila «Botiquín» | Fila «Doctores» en «Lo demás» (después de «Familia»); el botiquín sigue entrando por «Checa tus medicamentos» | «Lo demás» no tiene fila del botiquín (el mock lo supuso) | Por aprobar |
| 3 | H: plan gratuito | Marca «Plan completo» en «+ Agregar doctor» | No se construye | Decisión del dueño del 2026-12-04: cualquier plan | Cerrada |
| 4 | B: filas compactas de consultas | Supuestas por el diseño | Las filas compactas del detalle del hijo (spec 056) con el chip del sujeto y el resumen de síntomas | El diseño dijo no haber tenido esa pantalla abierta | Por medir |
| 5 | B: sección vacía | Línea punteada «neutral» sin texto exacto | «Sin citas por venir con este doctor.» / «Aún no hay consultas ligadas a este doctor.» | El mock no da el texto | Por aprobar |
| 6 | B2: «puedes volver a agregarla» | Femenino (la doctora del ejemplo) | «agregarlo» genérico | La app no sabe el género del doctor | Por aprobar |
| 7 | Decisiones: «el único color es el verde del botón sólido» | Botón sólido en `confirmed` (`#047857`), verde, igual que el mock | Medido (T002): el botón del mock es `rgb(4, 120, 87)` = `--color-confirmed`, que es el sólido de toda la app (`pageHeaderButton('primary')`) | **Cerrada**: no hay desviación (la fila decía `action` por error) |
| 8 | C, C2, D y buscador: borde de los campos | 1 px `#94a3b8` (slate-400) | 1.5 px `--color-field-edge` (`#6b8f97`) | El borde del mock sobre blanco es 2.56:1, debajo del 3:1 que pide un componente de formulario; `field-edge` ya existe para esto (spec 065) | Por aprobar |
| 9 | Lista y detalle: «Llamar» | Texto visible «Llamar» | Texto visible «Llamar»; nombre accesible «Llamar a Dra. Laura Méndez» (`aria-label`) | Con varias filas, un lector de pantalla oye siete «Llamar» iguales; el nombre accesible contiene el texto visible | Por aprobar |
| 10 | A, B, C: barra de estado del teléfono y bisel | `10:24`, batería y bisel de 10 px | No se construye | Es el dibujo del dispositivo, no de la app | Cerrada |
| 11 | C: al guardar | No dice adónde va | Va al detalle del doctor recién guardado (`replace`, así «atrás» no vuelve al formulario) | El botiquín hace lo mismo | Por aprobar |
| 12 | B web: columna derecha | «Próximas citas» y «Consultas con este doctor» a la derecha de la tarjeta | La tarjeta de datos ocupa la columna izquierda de 438 px y la derecha queda vacía hasta la historia 3 (T031) | Esas secciones necesitan el backend de la historia 3 | **Cerrada** (T031): en la web, las secciones van después de «Editar»; en el teléfono, antes |
| 13 | Iconos | Pin y flecha dibujados por el diseño | `MapPinIcon` y `ExternalIcon` propios con la misma forma (línea 2 px, 18 y 15 px) | El mock no entrega los SVG sueltos | Por aprobar |
| 14 | E, E1, E2: dónde va «Doctor» en el detalle de la consulta | Dentro de «Datos de la consulta» | Una tarjeta «Doctor» propia antes de «Datos de la consulta» | «Datos de la consulta» va plegada en el teléfono y el nombre del doctor debe verse sin abrirla | Por aprobar |
| 15 | D: nombre accesible de la lista de sugerencias | Sin nombre | «Sugerencias del directorio» | Un nombre «Doctor» repetido hacía ambiguo el campo para lectores de pantalla y pruebas | Por aprobar |
| 16 | E: a dónde lleva una cita en la lista del doctor | No dice | Al historial de citas del hijo (`/children/:id/citas`), o a `/yo` si es propia | No existe pantalla de una sola cita | Por aprobar |
| 17 | E: quien no puede abrir el directorio (integrante Hijo) | No dice | Ve el nombre como texto, sin enlace, y «Llamar» si hay teléfono | El detalle del doctor le daría 403 | Por aprobar |
