# Prompt para Claude Design — Documentos y estudios (spec 103)

Pegar tal cual en Claude Design, en el proyecto «PediTrack Design System».

---

Diseña la funcionalidad **«Documentos y estudios»** de PediTrack, una app (PWA) mexicana para que madres y padres lleven el
registro de salud de sus hijos. Usa el sistema visual de PediTrack que ya está en este proyecto (tokens, tipografía Figtree,
componentes, encabezado común `PageHeader`, `StickyActionBar`, tarjetas, chips). Toma como referencia de tono y estructura
las pantallas que ya existen de **Cartilla de vacunación**, **Ficha del hijo** y **Directorio de doctores**.

Entrega **dos diseños separados para cada pantalla: teléfono (390 px) y web (1280 px, con la barra lateral de la app)**.
No los mezcles: el de teléfono no es el web encogido.

## Qué es

La familia guarda, por cada hijo y también para sí misma (perfil «Yo»), sus **estudios y documentos**: análisis de
laboratorio, radiografías, ultrasonidos, la póliza del seguro, certificados, indicaciones del médico. Cada documento tiene:

- **Título** (obligatorio, p. ej. «Biometría hemática»).
- **Tipo** (obligatorio, uno de: Análisis de laboratorio · Estudio de imagen · Póliza o seguro · Certificado o constancia ·
  Indicaciones o resumen médico · Otro). Un icono de línea por tipo, decorativo; **sin color propio por tipo**.
- **Fecha del estudio** (obligatoria).
- **Lugar o laboratorio** (opcional) y **nota** (opcional).
- **Al menos un archivo o una liga**:
  - **Archivos**: fotos (se reducen en el teléfono) y **PDF** (hasta 10 MB). Hasta 10 por documento. Se abren con el
    visor del teléfono, nunca dentro de la app.
  - **Ligas**: p. ej. la liga que da el hospital para ver la radiografía en su sistema. Solo `https://`. Hasta 5. Cada liga
    lleva un nombre opcional («Visor del hospital») y **siempre se muestra su dominio real**: «Se abre en:
    imagenes.hospital.mx». Junto a las ligas va el texto fijo: «La liga se abre en el sitio de quien te la dio; PediTrack no
    revisa su contenido».

## Regla de oro (no negociable)

La app **registra y nunca interpreta**. Ningún texto evalúa un estudio: nada de «normal», «alterado», «revisa», «urgente»,
«resultados», semáforos ni colores de alerta. La app no lee el contenido de los archivos ni abre las ligas por su cuenta.

## Pantallas y estados

**A. Sección «Documentos» dentro del detalle del hijo** (y la misma en el perfil «Yo»): una tarjeta con los 3 más recientes
(título, tipo, fecha, y un indicador discreto de cuántos archivos/ligas trae: «2 archivos · 1 liga») y «Ver todos (12)»,
más «+ Agregar documento». Estado vacío con una línea que explique qué se puede guardar.

**B. Lista «Documentos de Mateo»**: todos, del más reciente al más antiguo, agrupados por año; un filtro por tipo
(segmentado o chips; la opción elegida va en el azul de acción, no en tinta). Botón «+ Agregar documento».

**C. Detalle de un documento**: título, tipo, fecha, lugar, nota; lista de **archivos** (miniatura de la foto o icono de PDF,
nombre, tamaño, «Abrir») y de **ligas** (nombre, «Se abre en: dominio», «Abrir liga ↗»), el texto fijo de las ligas,
«Corregido el 8 dic por Ana» cuando aplique, y las acciones «Editar» y «Eliminar documento».

**D. Formulario «Agregar documento» / «Editar documento»** (uno solo para los dos): campos de arriba; zona «Archivos» con
«Agregar foto» y «Agregar PDF» y la lista de lo adjuntado (quitar cada uno; en un PDF que se está subiendo, progreso);
zona «Ligas» con «+ Agregar liga» (campo de la dirección + nombre opcional, y en cuanto la dirección es válida, la vista
«Se abre en: dominio»). Guardar fijo abajo en el teléfono. Estados de error **por campo**, con palabras neutras:
- liga que no es `https://` o trae usuario y contraseña: «Solo se aceptan ligas seguras que empiezan con https://».
- PDF de más de 10 MB / archivo que no es foto ni PDF: «Este archivo no se puede agregar: …».
- sin archivo ni liga: «Agrega al menos un archivo o una liga».
- fecha futura o antes del nacimiento.
- «No se pudo guardar. Intenta de nuevo.» (el almacenamiento no respondió; no se pierde lo escrito).
- conflicto: «Alguien cambió este documento mientras lo editabas» con «Ver la versión nueva», sin perder lo escrito.

**E. Confirmación de eliminar**: diálogo neutral (hoja desde abajo en teléfono, diálogo centrado en web): «¿Eliminar este
documento? Se eliminará con sus archivos y ligas. No se puede deshacer.» · «Cancelar» (foco inicial) · «Eliminar».

**F. Plan gratuito**: la sección con la marca «Plan completo»; «+ Agregar documento» abre el aviso del plan que ya existe
(no lo rediseñes, solo indica dónde se abre). Si tiene documentos de cuando tenía el plan, los ve y los abre.

**G. Vista de Cuidadora** (solo lectura): ve y abre, sin «Agregar», «Editar» ni «Eliminar».

**H. Sin conexión**: la lista y el detalle se ven con la última copia y el aviso «Sin conexión · datos de las 08:15»;
«Abrir» un archivo dice «Abrir el archivo necesita conexión.»; agregar y editar están deshabilitados con su explicación.

**I. Perfil «Yo»**: la misma sección, con la nota de que sus documentos son privados y solo los ven los Tutores de su familia
si comparte sus consultas.

## Requisitos de diseño

- Contraste mínimo 4.5:1 en texto; objetivos táctiles de 44 px en teléfono.
- Textos en español de México, cortos, sin imperativos alarmantes.
- Fechas como «3 oct 2026».
- Datos de ejemplo inventados (Mateo, 4 años; Ana, su mamá; Laura, Cuidadora); nada de nombres reales de pacientes.
- Señala cualquier decisión que tomes que no esté aquí para que la revisemos.
