# Investigación: Rediseño del sitio público y logo único

**Fecha**: 2026-12-29 | **Spec**: [spec.md](spec.md)

Medidas y comprobaciones hechas sobre `develop` y sobre el mock de `referencia/`.

## R1. Se rediseña el sitio que ya existe, no se hace otro

**Decisión**: conservar en `site/` todo lo que no es aspecto (armado estático, `pages.ts`, `seo.tsx`, contenido, `production-check`, redirecciones) y reescribir la capa visual: `theme.css`, `styles.css`, `src/ui/`, `src/layout/` y `src/pages/`. Sin dependencias nuevas de ejecución.

**Justificación**: FR-023, FR-024 y FR-026 piden que direcciones, buscadores, privacidad y candados sigan igual; ya funcionan y tienen pruebas.

**Alternativas**: un sitio nuevo al lado y cambiar al final (dos copias del contenido y de las pruebas); publicar los `.dc.html` del mock (repiten estilos en línea, traen letra de terceros y no tienen SEO).

## R2. Todo en un solo PR

**Decisión**: una rama y un PR, con commits por fase. `develop` se publica en DEV al fusionar, así que un PR por página dejaría el sitio mezclado (FR-007) y el logo a medias (FR-020).

**Alternativa**: varios PR detrás de una bandera. El sitio no tiene banderas y nadie más lo usa todavía.

## R3. Letra de títulos: Bagel Fat One servida por el sitio

**Hechos**: licencia OFL 1.1; un solo peso (400). El archivo latino pesa **24 376 bytes** y cubre `U+0000–00FF`, o sea todo el español (acentos, ñ, ¿, ¡) y las comillas «».

**Decisión**: guardar solo ese archivo en `site/public/fonts/bagel-fat-one.woff2`, sin modificarlo, con su licencia al lado (`OFL-BagelFatOne.txt`). Se precarga junto a Figtree porque dibuja el título de la portada. `font-display: swap` con una letra de respaldo ajustada (`size-adjust`, `ascent-override`) para que la página no salte. Los títulos llevan `font-weight: 400` y `font-synthesis: none`: hoy usan `font-black` y el navegador fabricaría una negrita falsa.

**Alternativas**: recortarla a las letras usadas (ahorra pocos KB; una versión modificada obliga a revisar el nombre reservado); pedirla a Google Fonts (prohibido por FR-024).

## R4. El nombre «PediTrack» se dibuja como figura, no con la letra

**Decisión**: convertir una vez las nueve letras a un trazo y usarlo en el sitio, la app y el PDF. Color único, el del texto que lo contiene (`currentColor`), como en el mock. Hoy «Pedi» y «Track» van en dos colores.

**Justificación**: la app no carga otra letra solo para una palabra, no parpadea al abrir, funciona sin conexión y es idéntico en todos lados. No hay que tocar la CSP ni el aviso de privacidad, que nombra lo que la app baja de terceros.

**Lectores de pantalla**: el símbolo conserva `role="img"` y «PediTrack»; el nombre va `aria-hidden`. Se lee una vez.

**Excepción**: el correo de invitación conserva el nombre en texto (Arial). Los programas de correo no dibujan SVG y muchos bloquean imágenes; con una imagen se perdería la marca. Cambian su icono y el color, que pasa a ser uno solo.

**Alternativas**: servir la letra en la app (24 KB en la copia sin conexión); usar una imagen PNG (borrosa y con color fijo).

## R5. Una definición del logo y una prueba que la vigila

**Decisión**: `logoShape.ts`, solo datos (trazos, medidas y nombres de color), en `frontend/src/shared/ui/` y su copia exacta en `site/src/ui/`. `site/src/sync.test.ts` ya compara colores y precios entre los dos proyectos; se le agrega que los dos archivos sean iguales byte a byte. Contrato en [contracts/logo.md](contracts/logo.md).

**Iconos**: `site/scripts/brand.ts` (`npm run brand`), hecho como `scripts/og.ts` con el Playwright que el sitio ya tiene, dibuja los SVG y PNG y los escribe en `frontend/public/` y `site/public/`. Deja en `site/brand.lock.json` la huella de la definición y de cada archivo; una prueba falla si alguien cambia la forma y no regenera, o edita un icono a mano.

**Alternativa**: un paquete compartido. Ya está en `BACKLOG.md` y obliga a reestructurar `frontend/` y su CI.

## R6. Colores del logo y modo oscuro

El mock trae dos versiones: placa de **tinta con mitad cian** sobre fondos claros o cian, y placa **cian con mitad verde** sobre tinta. La segunda es la de los iconos (la que el mock dibuja en la pantalla de inicio del teléfono).

**Problema**: en la app, `variant="light"` se usa sobre la superficie, que en modo oscuro es `#0a2f37`: una placa de tinta casi desaparecería. Además `--color-ink` se vuelve claro en modo oscuro, y pintaría la cara en claro sobre blanco.

**Decisión**: dos tokens nuevos que cambian con el tema, `--color-brand-tile` (tinta / cian) y `--color-brand-half` (cian / verde), y la cara con `--color-on-bright`, que es tinta en los dos temas. Así, la versión para fondo claro se convierte sola en la de fondo oscuro. Se copian al sitio, como todos los tokens.

## R7. Iconos

**Hechos**: `apple-touch-icon` apunta hoy a `icon-192.png`, que tiene las esquinas transparentes; iOS las rellena de negro. La cápsula nueva mide 44 de 64 de largo: cabe en un círculo del 69 % y la zona segura de Android es del 80 %.

**Decisión**:

- `icon-192.png` e `icon-512.png`: placa con esquinas redondeadas. **Conservan nombre y dirección**: los usan los correos ya enviados, los avisos y el PDF.
- `icon-maskable-512.png` y `apple-touch-icon.png` (180, nuevo): fondo cian hasta el borde, la misma cápsula.
- `favicon.svg`: versión pequeña, con la cápsula más grande, dos ojos más grandes y sin sonrisa, para que se reconozca a 16 px.
- Se retira `icon-maskable.svg`, que nadie usa salvo como fuente del PNG; `brand.ts` la reemplaza.
- En los manifiestos, los iconos llevan `?v=2`.

**App ya instalada**: Chrome en Android compara el manifiesto como máximo una vez al día y `icons` está entre lo que provoca la actualización; el cambio se aplica al cerrar la app, con el teléfono cargando y en Wi-Fi. Chrome de escritorio **no** cambia el icono de una app instalada. La [guía de web.dev](https://web.dev/articles/manifest-updates) no aclara si basta con cambiar la imagen, así que se cambia también la dirección. No menciona al iPhone: ahí se da por hecho que hay que reinstalar, y se comprueba con SC-006.

## R8. Cortes de pantalla: los del mock

**Decisión**: `web:` pasa de 1200 a **1161 px** y se agrega `tab:` en **821 px**, porque el mock cambia de diseño a 1160 y a 820. Se deja de usar `md:` (768).

| Ancho | Qué se ve |
|---|---|
| hasta 820 | teléfono: una columna, solo «Menú» |
| 821 a 1160 | intermedio: columnas, «Iniciar sesión» y «Menú» |
| desde 1161 | web: menú completo |

Con el corte de hoy, entre 1161 y 1199 px se vería un diseño que el mock no tiene (FR-002).

## R9. Interacción sin depender de scripts

- **Ficha por hijo**: tres botones de opción (`radio`) y CSS que muestra la ficha del elegido. Funciona con dedo, ratón y flechas del teclado, sin script; al abrir está elegido Mateo.
- **Menú**: el mock no abre una ventana encima, despliega el panel en su lugar. `menu.ts` se simplifica: abre, cierra, Escape y el texto «Menú» / «Cerrar»; se quita el encierro del foco, que era para el panel que tapaba la página. Sin script, `:target` lo abre, como hoy.
- **Preguntas**: `<details>`, como hoy.

## R10. Documentos legales que se abren y cierran

**Problema**: el mock muestra todas las secciones abiertas en web y solo las dos primeras en teléfono, pero el HTML es uno. Cerradas de origen, sin script no se podrían imprimir completas, y algunos navegadores no las encuentran al buscar en la página.

**Decisión**: el HTML sale con **todas abiertas**. Un módulo de pocas líneas (`legal.ts`, dentro del mismo script del menú) cierra de la tercera en adelante en pantallas de hasta 820 px. También abre la sección a la que lleva el índice o la dirección (`#seccion-7…`) y abre todas antes de imprimir.

**Buscar en la página**: abrir solas las secciones cerradas al buscar funciona en Chrome desde la 97, y según fuentes secundarias en Firefox 139 y Safari 26.2. No es universal. Por eso el índice «Contenido» lleva en teléfono un botón «Abrir todas», que el mock no tiene y va a `desviaciones.md`.

**Anclas**: no cambian (`#seccion-7-conservacion-y-eliminacion`).

**Alternativa**: dejarlas abiertas en teléfono (más simple, pero el aviso mide más de 6 000 px y se aparta del mock).

## R11. «Privacidad y seguridad» desde su único origen

El texto sale de `legal/privacidad-y-seguridad.md`, que es una lista de frases «**inicio en negritas** resto». El mock las parte en título y explicación, y tres quedan mal partidas («Para leerlas.», «(HTTPS) entre…», «De las páginas ni…»).

**Decisión**: partirlas por programa (negritas = título) y **ajustar esas tres líneas en el archivo**, sin cambiar lo que prometen:

| Hoy | Queda |
|---|---|
| **No mandamos tus recetas a servicios de inteligencia artificial** para leerlas. | **No mandamos tus recetas a servicios de inteligencia artificial para leerlas.** |
| **Conexión cifrada** (HTTPS) entre tu teléfono y nuestros servidores. | **Conexión cifrada.** Entre tu teléfono y nuestros servidores (HTTPS). |
| **Los textos de salud no viajan en las direcciones** de las páginas ni quedan en nuestros registros técnicos de errores. | **Los textos de salud no viajan en las direcciones de las páginas.** Tampoco quedan en nuestros registros técnicos de errores. |

Este documento no tiene versiones que la gente acepte. El **aviso** y los **términos** sí (spec 111) y no se toca ni una letra: una prueba compara el texto visible con el del archivo.

## R12. Contraste

Medido sobre la paleta del mock:

| Color | blanco | cian | celeste | menta | fondo suave | tinta |
|---|---|---|---|---|---|---|
| tinta `#04252b` | 16.1 | 8.9 | 12.9 | 14.2 | 15.5 | — |
| texto `#2f4d54` | 9.1 | 5.0 | 7.3 | 8.0 | 8.7 | 1.8 |
| enlace `#0e7490` | 5.4 | **2.96** | **4.3** | 4.7 | 5.2 | 3.0 |
| verde `#047857` | 5.5 | **3.0** | **4.4** | 4.8 | 5.3 | 2.9 |

**Decisión**: sobre cian y celeste, los enlaces y textos van en tinta, nunca en `#0e7490` ni en verde. El **marco del foco** del mock (`#0e7490`) no llega a 3:1 sobre cian: el foco va en tinta sobre fondos claros y en cian sobre tinta. Es la única desviación de color prevista. `axe` corre en todas las páginas.

## R13. Personajes

**Decisión**: un componente `Peg` que dibuja la cápsula con los datos de cada personaje ([data-model.md](data-model.md)), en lugar de seis dibujos sueltos; con `eyes="closed"` para Privacidad. Siempre `aria-hidden`. Los tonos de piel y pelo son tokens propios del sitio, en la lista `SITE_ONLY` que la prueba ya maneja.

Las figuras que asoman detrás de las tarjetas de Planes se cortaban en teléfono y tableta al hacer el mock; una E2E mide que ninguna quede tapada ni salga de su caja (SC-002).

## R14. Imágenes para compartir

El mock no las incluye. **Decisión**: conservar las dos plantillas y su medida (1200×630) y vestirlas con el estilo nuevo: la del inicio, fondo cian con el título de la portada y la familia; la del resto, fondo claro con el título de la página y dos personajes. Se generan con `npm run og`, como hoy, y **se le enseñan al dueño antes del PR**, porque no las ha visto.

## R15. Lo que el mock no dibuja y se conserva

Aviso «no sustituye la consulta…» en el pie, enlace a Preguntas y contactos configurados, «Saltar al contenido», nota de borrador y corchetes en la vista previa. Las migas dejan de verse, pero siguen en los datos estructurados. Todo va a `referencia/desviaciones.md`.

## R16. Las palabras de búsqueda que pierde la portada

«App para registrar los medicamentos» e «historial médico» ya están en el primer párrafo del mock. «**Expediente médico familiar**» no aparece en ninguna parte del diseño nuevo; hoy es un título de la portada.

**Decisión**: agregarla al párrafo de la sección de familia, sin tocar el título: «**Un expediente médico familiar**: comparte a tus hijos con hasta 4 personas en total: papás, abuelos o niñera…». Es el único texto que se agrega a la portada; va a `desviaciones.md`. Las otras tres frases siguen en los títulos de Funciones y del blog. Una prueba busca las seis.

## R17. Choques con otras ramas

`feature/110-esqueletos-de-carga` cambia `frontend/src/shared/ui/PageHeader.tsx`, `features/home/useSidebarSession.ts` y los esqueletos. Esta spec toca `Logo.tsx`, `HomePage.tsx`, `ChildrenSidebar.tsx`, `AuthLayout.tsx`, `ErrorScreen.tsx`, `InvitationPage.tsx`, `ViewerHeader.tsx` y las pantallas de registro, solo en el logo. **Decisión**: actualizar con `develop` antes de la fase del logo.
