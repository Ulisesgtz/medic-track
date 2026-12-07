# Contrato de la interfaz: Documentos y estudios (spec 103)

**Manda el mock**: `referencia/Documentos y estudios PediTrack.dc.html` (Claude Design, 2026-12-07). Las diferencias
aprobadas o por aprobar están en `referencia/desviaciones.md`. Antes de terminar, la app se mide contra el mock a 390 y a
1280 px, sección por sección.

Hay dos diseños por pantalla (`useIsDesktop`) y nunca se mezclan.

## Estados del mock

| Estado | Qué es | Componente |
|---|---|---|
| A | Sección en el detalle del hijo | `DocumentsSection` |
| A2 | Sección vacía | `DocumentsSection` |
| B | Lista completa | `DocumentsPage` |
| B2 | Lista filtrada | `DocumentsPage` |
| C | Detalle | `DocumentDetailPage` |
| D | Agregar | `DocumentEditorPage` |
| D2 | Editar, con un archivo subiendo y una liga nueva | `DocumentEditorPage`, `FileAttachments`, `LinkFields` |
| D3, D4 | Errores de campo | `DocumentEditorPage` |
| D5 | No se pudo guardar | `DocumentEditorPage` |
| D6 | Conflicto de versión | `DocumentEditorPage` |
| E | Eliminar | `ConfirmDialog` (tono `confirmed`) |
| F, F2 | Plan gratuito, con y sin documentos | `DocumentsSection`, `DocumentsPage` |
| G, G2 | Cuidadora: lista y detalle | Las mismas, sin escritura |
| H, H2 | Sin conexión: lista y detalle | Las mismas, deshabilitadas |
| I | Perfil «Yo» | `DocumentsSection` en `ProfilePage` |

## Rutas de la app

| Ruta | Pantalla |
|---|---|
| `/children/:childId/documentos` | B |
| `/children/:childId/documentos/nuevo` | D (sin plan, abre el aviso del plan en lugar del formulario) |
| `/children/:childId/documentos/:documentId` | C |
| `/children/:childId/documentos/:documentId/editar` | D2 |
| `/yo/documentos…` | Lo mismo del titular |
| `/personas/:accountId/documentos`, `…/:documentId` | Solo lectura, como G y G2 (desviación 14) |

**Encabezados**: «← Mateo» en la lista, «← Documentos de Mateo» en el detalle y el formulario (`PageHeader`).

## Medidas del mock

| Elemento | Teléfono | Web |
|---|---|---|
| Columna | `padding 0 20px 120px` | `max-width 760px` (lista, detalle); `720px` (formulario); barra lateral 280 px |
| Título h1 | 28/900 | 34/900 |
| h2 de sección | 18/900 o 20/900 | 20/900 |
| Tarjeta | Blanca, radio 22, padding 18, sombra `0 8px 20px rgba(4,37,43,0.07)` | Igual |
| Campo | Alto 48, radio 14, borde 1.5 px (`field-edge`, desviación 2) | Igual |
| Chip | Alto 44, radio 999; el elegido en `action` con texto blanco | Igual |
| Botón sólido | 52 px, radio 16, 17/800, `confirmed`; uno por pantalla | «Guardar» con `min-width 160px` |
| Botón de contorno | 44 px, borde 2 px (52 px en la barra fija) | Igual |
| «Agregar documento» de la sección | Punteado de 56 px, borde `hint-border` | Igual |
| Recuadro del archivo | 52×52, radio 10, degradado `doc-tile-from → doc-tile-to` con icono (foto o «PDF») | Igual |
| Barra fija | `padding 12px 20px 26px`, borde superior `hint-edge` | Sin barra: botones al final |
| Diálogo E | Hoja `28px 28px 0 0` con asidero 40×5 | `width 520px`, radio 22, padding 28, `role="alertdialog"` |

**Tokens nuevos** (desviación 10): `disabled-edge` `#cbd5e1`, `disabled` `#f1f5f9`, `doc-tile-from` `#dbe9ee` y
`doc-tile-to` `#eef5f7`.

## Pantallas

**A. Sección del detalle del hijo**:
- «Documentos» y «12 en total».
- Tres filas: título, «Tipo · 3 oct 2026» y «1 archivo · 1 liga» (13/700, `muted`).
- «Ver todos (12)» en una fila de 52 px y «Agregar documento» punteado.
- La pastilla «Documentos» en `SectionIndex` (desviación 8).

**A2. Sección vacía**: «Aún no hay documentos» y el texto de vacío.

**B. Lista**:
- «Documentos de Mateo», «Del más reciente al más antiguo» y «+ Agregar documento» sólido.
- Chips con su conteo: «Todos 12», luego cada tipo con al menos un documento.
- «12 documentos».
- Grupos por año («2026 · 3»).
- En el teléfono, filas con título, tipo · fecha y adjuntos. En la web, una tabla «Documento / Tipo / Fecha / Adjuntos».
- El filtro es local y nunca va en la dirección.

**B2. Lista filtrada**: «4 documentos · Análisis de laboratorio» y el chip elegido en azul.

**C. Detalle**:
- Título y «Tipo · fecha».
- Los campos «Tipo», «Fecha del estudio», «Lugar o laboratorio» y «Nota».
- «Agregado el 4 oct por Ana · Corregido el 8 dic por Ana».
- **Archivos**: «Se abren con el visor de tu dispositivo, no dentro de PediTrack.» y, por archivo, el recuadro, el nombre,
  «Foto · 1.4 MB» o «PDF · 612 KB» y «Abrir».
- **Ligas**: por liga, el nombre, «Se abre en: {host}» y «Abrir liga ↗» (enlace, desviación 3), y el texto fijo de las ligas.
- «Editar» de contorno y «Eliminar documento» como enlace-botón.

**D. Agregar** (y D2, editar):
- «Título · Obligatorio» y «Tipo · Obligatorio» (seis chips de 44 px con su icono).
- «Fecha del estudio · Obligatorio», «Lugar o laboratorio (opcional)» y «Nota (opcional)».
- **«Archivos N de 10»**: «Agregar foto», «Agregar PDF» y «Fotos y PDF de hasta 10 MB. Las fotos se reducen en tu teléfono
  antes de subirse.». Por archivo, el nombre, «Foto · 1.4 MB» o «Subiendo · 64 %», y «Quitar».
- **«Ligas N de 5»**: «Agregar liga» abre «Dirección de la liga» (placeholder `https://`) y «Nombre (opcional)», con «Se abre
  en: {host}» en cuanto `parseLink` la acepta, y los botones «Agregar liga» y «Cancelar». Debajo va el texto fijo de las ligas.
- Barra fija con «Cancelar» y «Guardar».

**E. Eliminar**: ver los textos.

**F y F2. Plan gratuito**:
- La marca «Plan completo» (12/700, `action`).
- «+ Agregar documento» va de contorno y abre `FreemiumLimitModal reason="documents"`.
- En la edición sin plan, «Agregar foto», «Agregar PDF» y «Agregar liga» abren el mismo aviso.

**G y G2. Cuidadora**:
- La línea «Puedes ver y abrir los documentos. Agregar, editar y eliminar es de la dueña y los Tutores.».
- Sin «Agregar», «Editar» ni «Eliminar documento».

**H y H2. Sin conexión**:
- El aviso «Sin conexión · datos de las 08:15».
- «+ Agregar documento» deshabilitado, con «Agregar necesita conexión.».
- Bajo cada «Abrir», «Abrir el archivo necesita conexión.»; bajo cada liga, «Abrir la liga necesita conexión.» (desviación 9).
- «Editar y eliminar necesitan conexión.».

**I. Yo**:
- «Ana · tu perfil», la sección con «3 en total» y la nota de privacidad.

## Textos fijos

Todos viven en `documentText.ts`.

| Clave | Texto |
|---|---|
| Vacío (título) | «Aún no hay documentos» |
| Vacío (texto) | «Guarda aquí los estudios y papeles de {nombre}: análisis, radiografías, ultrasonidos, la póliza del seguro, certificados e indicaciones del médico. Puedes agregar fotos, PDF o ligas.» |
| Aviso de las ligas (FR-005a) | «La liga se abre en el sitio de quien te la dio; PediTrack no revisa su contenido.» |
| Dominio | «Se abre en: {host}» |
| Archivos (detalle) | «Se abren con el visor de tu dispositivo, no dentro de PediTrack.» |
| Archivos (formulario) | «Fotos y PDF de hasta 10 MB. Las fotos se reducen en tu teléfono antes de subirse.» |
| Título vacío | «Escribe un título.» |
| Tipo vacío | «Elige un tipo.» |
| Fecha futura | «La fecha no puede ser posterior a hoy ({hoy}).» |
| Antes del nacimiento | «La fecha es anterior al nacimiento de {nombre} ({fecha}).» |
| Archivo grande | «Este archivo no se puede agregar: pesa más de 10 MB. El límite para un PDF es 10 MB.» |
| Archivo no permitido | «Este archivo no se puede agregar: solo se aceptan fotos y PDF.» |
| Liga no válida | «Solo se aceptan ligas seguras que empiezan con https://» |
| Sin adjuntos | «Agrega al menos un archivo o una liga» |
| Guardar falló (503) | «No se pudo guardar. Intenta de nuevo.» |
| Abrir falló | «No se pudo cargar el archivo.» |
| Conflicto | «Alguien cambió este documento mientras lo editabas» y «Ver la versión nueva» |
| Eliminar | «¿Eliminar este documento?», «Se eliminará con sus archivos y ligas. No se puede deshacer.», «Cancelar» (foco inicial) y «Eliminar» |
| Cuidadora | «Puedes ver y abrir los documentos. Agregar, editar y eliminar es de la dueña y los Tutores.» |
| Sin conexión | «Agregar necesita conexión.», «Abrir el archivo necesita conexión.», «Abrir la liga necesita conexión.» y «Editar y eliminar necesitan conexión.» |
| Autoría | «Agregado el {fecha} por {nombre}» y «Corregido el {fecha} por {nombre}» |
| Yo | «Tus documentos son privados. Solo los ven los Tutores de tu familia si compartes tus consultas.» |

**Errores de campo**: rojo `--color-error` (`text-error`, `border-error`), texto 14 semibold con `role="alert"`, como la
bitácora (`IllnessLogForm`) y la ficha (desviación 1, decisión del dueño).

**Prueba de redacción** (`documentText.test.ts`, FR-019): prohíbe «normal», «alterad», «revis», «urgente», «resultado»,
«riesgo», «anormal» y «preocup». La única excepción es la frase exacta del aviso de las ligas (desviación 6).

## Componentes

| Componente | Qué hace |
|---|---|
| `DocumentsSection` | Estados A, A2, F, F2 e I |
| `DocumentsPage` | Estados B y B2; también H y G |
| `DocumentDetailPage` | Estados C, G2 y H2 |
| `DocumentEditorPage` | Estados D a D6; `useDiscardGuard`, `useUnsavedWork` y `StickyActionBar` |
| `FileAttachments` | `accept="image/*"` sin `capture` y `shrinkPhoto`; `accept="application/pdf"` y revisión de 10 MB antes de subir; progreso con XHR; «Quitar» llama a `DELETE …/document-uploads/{id}` |
| `LinkFields`, `LinkRow` | `parseLink` (`shared/links/safeLink.ts`) y `ExternalLink` (`shared/links/`) |
| `DocTypeChips` | Elige el tipo del formulario (`role="radio"` con foco y flechas) |
| `DocTypeFilter` | Filtro con conteo (botones con `aria-pressed`) |
| `DocTypeIcon` | Icono de línea decorativo por tipo |
| `openDocumentFile` | La descarga binaria y el `Blob` de una lista cerrada de tipos (D8) |

## Permisos en pantalla

- Con `canWrite = false`: estados G y G2.
- Con `planAllowsAdd = false`: estados F y F2.
- La vista de un Tutor en `/personas/…` es como G y G2.
- El teléfono del hijo no tiene ninguna ruta de documentos.
