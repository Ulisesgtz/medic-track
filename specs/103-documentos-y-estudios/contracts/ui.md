# Contrato de la interfaz: Documentos y estudios (spec 103)

Este contrato es **provisional**: si llega el mock de Claude Design (prompt en `referencia/prompt-claude-design.md`), **manda
el mock** y las diferencias se listan en `referencia/desviaciones.md`.

Hay **dos diseños** por pantalla (`useIsDesktop`, 390 y 1280 px) y nunca se mezclan. El encabezado es `PageHeader`; el botón
de guardar va fijo abajo en el teléfono (`StickyActionBar`). La opción elegida va en el azul de acción (`shared/ui/selection.ts`,
spec 078).

## Rutas de la app

| Ruta | Pantalla | Notas |
|---|---|---|
| `/children/:childId/documentos` | B. Lista | `RequireSession` |
| `/children/:childId/documentos/nuevo` | D. Agregar | Sin el plan, se abre el aviso del plan en lugar del formulario |
| `/children/:childId/documentos/:documentId` | C. Detalle | |
| `/children/:childId/documentos/:documentId/editar` | D. Editar | |
| `/yo/documentos`, `/yo/documentos/nuevo`, `/yo/documentos/:documentId`, `…/editar` | Lo mismo del titular | |
| `/personas/:accountId/documentos`, `…/:documentId` | Solo lectura (Tutor con lo compartido) | |

**Secciones**:

- **A. Sección «Documentos»**: va en el detalle del hijo, con su pastilla en `SectionIndex`; en `/yo`; y en
  `SharedProfilePage`.
- **I. Nota de `/yo`**: «Tus documentos son privados. Solo los ven los Tutores de tu familia si compartes tus consultas.»

## Textos fijos

Viven en `documentText.ts`, con su prueba de redacción (FR-019). La prueba busca en todos los textos «normal», «alterad»,
«revis», «urgente», «resultado», «riesgo», «anormal» y «preocup».

| Clave | Texto |
|---|---|
| Aviso de las ligas (FR-005a) | «La liga se abre en el sitio de quien te la dio; PediTrack no revisa su contenido» |
| Dominio (FR-005b) | «Se abre en: {host}» |
| Liga no válida | «Solo se aceptan ligas seguras que empiezan con https://» |
| Archivo no permitido | «Este archivo no se puede agregar: solo fotos o PDF.» |
| Archivo grande | «Este archivo no se puede agregar: el PDF pasa de 10 MB.» |
| Sin adjuntos | «Agrega al menos un archivo o una liga» |
| Fecha futura | «La fecha no puede ser posterior a hoy.» |
| Antes del nacimiento | «La fecha no puede ser anterior al nacimiento de {nombre}.» |
| Guardar falló (503) | «No se pudo guardar. Intenta de nuevo.» |
| Abrir falló | «No se pudo cargar el archivo.» |
| Conflicto | «Alguien cambió este documento mientras lo editabas» · «Ver la versión nueva» |
| Eliminar | «¿Eliminar este documento? Se eliminará con sus archivos y ligas. No se puede deshacer.» · «Cancelar» (foco inicial) · «Eliminar» |
| Sin conexión | «Abrir el archivo necesita conexión.» · «Agregar necesita conexión.» |
| Vacío | «Aquí puedes guardar estudios, radiografías, la póliza del seguro y otros documentos.» |
| Corregido | «Corregido el {fecha} por {nombre}» |

## Componentes

| Componente | Qué hace |
|---|---|
| `DocumentsSection` | Pantalla A. Muestra los 3 más recientes, «Ver todos (N)» y «+ Agregar documento». En el plan gratuito lleva la marca «Plan completo» y abre el aviso. Vacío con su línea |
| `DocumentsPage` | Pantalla B. Agrupa por año y filtra por tipo; el filtro es local, nunca va en la dirección |
| `DocumentDetailPage` | Pantalla C. Archivos con «Abrir», ligas con `LinkRow`, el aviso fijo, «Corregido…», «Editar» y «Eliminar documento» |
| `DocumentEditorPage` | Pantalla D (agregar y editar). `useDiscardGuard`, `useUnsavedWork`, conflicto sin perder lo escrito |
| `FileAttachments` | «Agregar foto» (`accept="image/*"` **sin** `capture`, `shrinkPhoto`) y «Agregar PDF» (`accept="application/pdf"`, revisa 10 MB antes de subir). Sube cada archivo al elegirlo, con su progreso, y deja quitarlo |
| `LinkFields` | «+ Agregar liga»: dirección y nombre opcional. Muestra «Se abre en: …» en cuanto `parseLink` la acepta |
| `LinkRow` | Nombre, «Se abre en: {host}» y «Abrir liga ↗» con `ExternalLink` (D6). Si `parseLink` no la acepta, la muestra como texto sin `<a>` |
| `ExternalLink` (`shared/links/`) | `<a target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">` |
| `openDocumentFile` | La descarga binaria con un `Blob` de tipo de lista cerrada y `<a download>` (D8). Sin conexión, el aviso |

## Permisos en pantalla

| Quién | Ve | Agregar | Editar | Eliminar | Abrir |
|---|---|---|---|---|---|
| Dueña, o Tutor de una familia de pago (hijo) | ✓ | ✓ con el plan | ✓ | ✓ | ✓ |
| Cuidador, o Tutor de una familia vencida (hijo) | ✓ | — | — | — | ✓ |
| Titular (lo suyo) | ✓ | ✓ con el plan | ✓ | ✓ | ✓ |
| Tutor, sobre lo del titular que comparte | ✓ (`/personas/…`) | — | — | — | ✓ |
| Teléfono del hijo | — | — | — | — | — |

- Con `canWrite = false` no se muestran «Agregar», «Editar» ni «Eliminar» (G).
- Con `planAllowsAdd = false`, «+ Agregar documento» abre `FreemiumLimitModal` `reason="documents"` (F).
- En la edición sin plan, «Agregar foto», «Agregar PDF» y «+ Agregar liga» abren el mismo aviso. Quitar y cambiar textos
  siguen disponibles.

## Sin conexión (H)

- La lista y el detalle se ven con la última copia (raíz `documents`) y con el aviso «Sin conexión · datos de las HH:MM».
- En esa copia las ligas no traen dirección (D10): «Abrir liga» queda deshabilitado con «necesita conexión».
- Agregar, editar y eliminar están deshabilitados con su explicación.
