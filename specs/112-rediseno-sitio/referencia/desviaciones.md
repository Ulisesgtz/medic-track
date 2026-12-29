# Desviaciones frente al mock

Lo que el sitio construido tiene distinto del mock aprobado, con su motivo. **Decide el dueño**: lo que no apruebe se cambia.

## Decididas en la spec y el plan

| # | Dónde | El mock | El sitio | Motivo |
|---|---|---|---|---|
| 1 | Pie de todas las páginas | Sin aviso médico | Lleva «PediTrack es una herramienta de registro y recordatorio; no sustituye la consulta ni el criterio de tu médico» | Principio I y FR-012 (R15) |
| 2 | Pie | Siete enlaces | Se agrega «Preguntas». Correo y redes salen solo cuando están configurados, y «Blog» solo si hay guías publicadas | FR-013 (R15) |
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
