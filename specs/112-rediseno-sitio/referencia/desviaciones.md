# Desviaciones frente al mock

Lo que el sitio construido tiene distinto del mock aprobado, con su motivo. **Decide el dueño**: lo que no apruebe se cambia.

## Decididas en la spec y el plan

| # | Dónde | El mock | El sitio | Motivo |
|---|---|---|---|---|
| 1 | Pie de todas las páginas | Sin aviso médico | Lleva «PediTrack es una herramienta de registro y recordatorio; no sustituye la consulta ni el criterio de tu médico» | Principio I y FR-012 (R15) |
| 2 | Pie | Siete enlaces, sin «Familia» ni «Preguntas», y la página de privacidad con otro nombre que en el menú | Primero los cinco del menú de arriba, con el mismo nombre y orden (Funciones, Planes, Familia, Privacidad, Preguntas); después Instalar la app, Aviso de privacidad y Términos. Correo y redes salen solo cuando están configurados, y «Blog» solo si hay guías publicadas | **Aprobado por el dueño** (2026-12-29); FR-013 (R15) |
| 3 | Todas las páginas | No lo dibuja | «Saltar al contenido», visible solo al llegar con el teclado | Accesibilidad, FR-025 (R15) |
| 4 | Foco del teclado | Marco de 4 px en `#0e7490` | Marco de 4 px en tinta sobre fondos claros y en cian sobre tinta | El color del mock da 2.96:1 sobre cian; el mínimo es 3:1 (R12) |
| 5 | Aviso y términos, en teléfono (fase 6) | Sin botón | Botón «Abrir todas» en el índice | No todos los navegadores encuentran texto en secciones cerradas (R10) |
| 6 | Portada, sección de familia | «Comparte a tus hijos con hasta 4 personas…» | «Un expediente médico familiar: comparte a tus hijos con hasta 4 personas…» | Conserva una de las seis frases de búsqueda, FR-009 (R16) |
| 7 | Correo de invitación (fase 5) | Nombre con la letra redonda | Nombre en texto, con la letra del correo | Los programas de correo no dibujan SVG y muchos bloquean imágenes (R4) |

## Encontradas al construir

| # | Dónde | El mock | El sitio | Motivo |
|---|---|---|---|---|
| 8 | Pie | El logo es solo un dibujo | El logo lleva al inicio | Igual que en el encabezado y que en el sitio de hoy |
| 9 | Pie | No dibuja el aviso (ver 1) | El aviso va en un renglón propio bajo los enlaces, 14 px, en celeste muy claro | Lugar discreto y legible para lo que pide la 1 |
| 10 | Panel del menú | No marca la página actual | La subraya, como la barra de la web | FR-003 |
| 11 | Portada, «Antes de crear tu cuenta» | Respuestas resumidas | Las respuestas de `content/faq.ts`, las mismas de la página de Preguntas; la sección queda entre 28 y 55 px más alta | Un solo origen, FR-010 |
| 12 | Portada, sección de familia | Párrafo de 3 renglones (1440) | Con la frase del punto 6 suma un renglón a 390 y a 900 (unos 30 px); a 1440, ninguno | FR-009 |
| 13 | Portada, la familia junto al teléfono, de 821 a unos 880 px y de 1161 a unos 1285 px | Las figuras se enciman con el teléfono (hasta 123 px) | Encogen juntas hasta caber; a 390, 900 y 1440 miden lo del mock | FR-002: ninguna figura cortada ni tapada |
| 14 | Portada, botones | «Crear cuenta gratis» abre Planes | Abre el registro de la app | SC-005 de la spec 080; el mock no tenía a dónde ir |
| 15 | Portada, ficha por hijo | Botones | Botones de opción, con el nombre «Hijo del ejemplo» solo para lectores de pantalla. Se ven igual | Funciona sin scripts y con flechas (R9) |
| 16 | Portada con la letra al 200 % | No lo define | Las tarjetas crecen y pasan de renglón; una palabra muy larga de un título puede partirse | FR-025: nada se corta |

**Medido el 2026-12-29** (portada, texto por texto contra el mock a 390, 900 y 1440 px): fuera de esta lista, mismos textos, tamaños, pesos, colores, renglones y posiciones, y secciones de la misma altura.

## Encabezados y títulos de las páginas interiores (2026-12-29)

A petición del dueño se adelantaron los encabezados y la letra de títulos de todas las páginas. Los cuerpos siguen con su diseño anterior hasta su fase (Funciones, Planes y Preguntas ya se hicieron en la 4).

| # | Dónde | El mock | El sitio | Motivo |
|---|---|---|---|---|
| 17 | Blog, texto de apoyo | «Ideas de organización, no de salud: lo médico lo decide tu pediatra.» | «Guías de organización para mamás y papás. No son consejos médicos: para cualquier duda de salud, consulta a tu médico.» | Conserva el aviso médico explícito, Principio I |
| 18 | 404 | Funciones, Planes y Preguntas | Además «Blog y guías», solo si hay guías publicadas | Ya estaba (spec 080) |
| 19 | Artículo, línea de datos | Solo la fecha | Autor, fecha y minutos de lectura | Datos que ya mostraba |
| 20 | Privacidad y seguridad, encabezado | Sin fecha | «Última actualización: …»; el encabezado crece un renglón | La fecha ya se mostraba y no se quita sin decisión del dueño |
| 21 | Todas las interiores | Sin migas de pan | Dejan de dibujarse, pero siguen en los datos para buscadores | Como el mock, sin perder el SEO |
| 22 | Aviso y términos, en teléfono | El título empieza unos 14 px más abajo | A la misma altura que en las demás páginas | Todas las páginas alineadas igual |

## Funciones, Planes y Preguntas (fase 4, 2026-12-29)

| # | Dónde | El mock | El sitio | Motivo |
|---|---|---|---|---|
| 23 | Funciones y Preguntas, anclas de grupos y temas | `#consultas`, `#cada-hijo`, `#sobre`… | Las de siempre: `#grupo-consultas`, `#grupo-hijo`, `#sobre-peditrack`… | Las direcciones publicadas no cambian (contracts/sitio.md) |
| 24 | Funciones, etiqueta de Crecimiento | «Gráfica: plan completo» | «Gráfica: Plan completo» | El texto de `content/features.ts`; el plan se escribe igual en todo el sitio |
| 25 | Planes, título en tableta y web | Sin ajuste entre letras (7 a 9 px más ancho) | El ajuste de las demás interiores; mismos renglones | Todos los títulos iguales |
| 26 | Planes, los personajes entre 391 y 820 px | Siguen creciendo y se les corta la cabeza | Con tope en el tamaño de la web | FR-002: ninguna figura cortada |
| 27 | Planes y Funciones con la letra al 200 % | No lo define | Las tomas dibujadas pasan de renglón y las palabras largas de la tabla pueden partirse | FR-025: nada se corta |

**Medido el 2026-12-29** (texto por texto a 390, 900 y 1440 px): fuera de esta lista y del pie, todas las secciones miden y dicen lo mismo que el mock.

## Privacidad, Aviso y Términos (fase 6, 2026-12-29)

| # | Dónde | El mock | El sitio | Motivo |
|---|---|---|---|---|
| 28 | Privacidad, nota de borrador | No la dibuja | Sale al principio de la primera sección, solo en la vista previa, con el estilo del mock `Legal` | Sigue siendo un borrador hasta que lo revise un abogado (spec 080) |
| 29 | Privacidad, pendientes entre corchetes y fila «[Better Stack]» | Los omite | Se ven, y bloquean producción | Supuesto de la spec: los completa el dueño |
| 30 | Privacidad, «Clerk» | Texto | Enlace a clerk.com, en tinta y subrayado | El documento trae el enlace; sobre cian, el color de los enlaces no llega a 4.5:1 |
| 31 | Aviso y Términos, hasta 820 px | Sin botón | «Abrir todas», entre el índice y el texto | No todos los navegadores encuentran texto en una sección cerrada (R10) |
| 32 | Aviso y Términos, índice | Entradas más juntas | 44 px de alto por entrada; el índice mide más | Tamaño mínimo para tocar |
| 33 | Aviso, tabla de encargados (sección 5) | Lista sin encabezados | Igual que el mock: no se leen «Encargado», «Servicio» y «Ubicación de servidores», que sí están en el archivo | Así se mostraba ya; el resto del texto es idéntico, palabra por palabra |

Términos no tiene mock propio: usa la plantilla del aviso.

**Medido el 2026-12-29** (texto por texto a 390, 900 y 1440 px): fuera de esta lista, de la fecha del encabezado (20) y del pie, mismos textos, tamaños, colores y renglones que el mock; un renglón del aviso puede partir en otra palabra.

## Instalar, blog y 404 (fase 7, 2026-12-29)

| # | Dónde | El mock | El sitio | Motivo |
|---|---|---|---|---|
| 34 | Blog, guía sin dibujo propio | No lo define (sus tres guías tienen el suyo) | Portada con mamá y el bebé sobre ámbar claro | Una guía nueva no sale con un cuadro vacío |
| 35 | Blog y «Sigue leyendo», cuando queda una sola guía en la rejilla | No lo define | A lo ancho: portada a la izquierda y texto a la derecha | Sin huecos (Historia 5) |
| 36 | Instalar, dibujos | Alto fijo de 260 px | 260 px como mínimo | Con la letra al 200 % el menú dibujado crece y no se corta (FR-025) |
| 37 | Todas las páginas, fondos grandes | cian #22d3ee | celeste #a5f3fc | Decisión del dueño, 2026-12-30: el cian llenando la pantalla era muy llamativo |

El artículo ya no lleva la tarjeta «Ver planes» ni el enlace «Funciones de PediTrack»: el mock cierra con «Crear cuenta gratis».

**Medido el 2026-12-29** (texto por texto a 390, 900 y 1440 px, con las tres guías reales en una copia de prueba): fuera de esta lista, de la 17 a la 19 y del pie, igual que el mock; algún renglón parte en otra palabra.

## Imágenes para compartir y cierre (fase 8, 2026-12-29)

El mock no trae las imágenes para compartir: se hicieron con su estilo (research, R14) y las ve el dueño antes del PR.

**Comparación final (T054)**: las páginas a 390, 900 y 1440 px, texto por texto contra su mock. No hay diferencias fuera de esta lista.
