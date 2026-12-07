# Investigación: Documentos y estudios (spec 103)

Cada decisión con su justificación y las alternativas que se descartaron. Las rutas de código son las que mapeó la lectura de
la base del 2026-12-07.

## R1. Dónde viven los archivos

- **Decisión**: en el bucket de fotos de la spec 084, cifrados con age por `photos.Service`, con un nombre opaco `p/<uuid>`.
  `Service` gana `SaveFile(ctx, data, kind)`: el llamador ya revisó la firma y el tipo, y la función cifra y sube con el mismo
  tiempo límite y los mismos errores (`ErrStorageUnavailable`). `Save` sigue igual para las fotos de siempre.
- **Tope de lectura**: hoy `MaxSealedBytes = 9 << 20` (`photos/service.go:22`) no deja pasar un PDF de 10 MiB cifrado. Se
  sube a `12 << 20`, y `Load` compara el tamaño descifrado con `Ref.Size`, como ya hace.
- **Justificación**: es el camino que ya tiene cola de borrado, barrido de huérfanas, rotación de llave y respaldo del bucket
  (FR-007).
- **Alternativas**:
  - Un bucket aparte para documentos: más llaves y más pasos del dueño, sin ganancia.
  - `bytea` en la base: un PDF de 10 MB por fila infla la base y los respaldos.

## R2. Sin almacenamiento configurado

- **Decisión**: los documentos **exigen** `photos.Service` (`Enabled()`).
  - Sin él, crear, subir, abrir y ver el detalle de un documento con ligas responden 503 `photo_storage_unavailable`.
  - La lista de un sujeto sin documentos responde con normalidad (`[]`).
  - En desarrollo y en las E2E se usa `PHOTOS_DRIVER=memory`, como ya hace `scripts/e2e-local.sh`.
  - Esto **corrige el supuesto de la spec** de «usar el respaldo de la spec 084»: se ajusta la línea de Supuestos.
- **Justificación**:
  - Las ligas se cifran con la llave de las fotos (R5), así que sin llave no hay dónde guardarlas.
  - El `bytea` de la spec 084 es solo un camino de transición para fotos que ya existían.
  - DEV y producción ya tienen el bucket.
- **Alternativas**: un `bytea` de respaldo y ligas en claro sin llave. Se descarta porque rompe FR-005c en silencio.

## R3. Cómo se sube un archivo de 10 MB

- **Decisión**: **un archivo por petición**, a una **zona de espera**: `POST …/document-uploads` con `{kind, name,
  dataBase64}` y un límite de cuerpo de 14 MiB solo en esa ruta.
  - El servidor revisa la firma, el tamaño, el permiso `Full` y el plan.
  - Cifra y sube **antes** de la transacción.
  - Inserta una fila de `document_files` **sin documento** (`document_id NULL`), con el sujeto y quien la subió.
  - Devuelve `uploadId`.
- **Adjuntar**: crear o editar el documento manda los `uploadId`. La transacción los adjunta solo si son de quien guarda, del
  mismo sujeto, siguen en espera y no han vencido.
- **Limpieza**: un proceso cada 10 min (`job:documents`) borra las filas en espera de más de 24 h y encola sus objetos en la
  misma transacción.
- **Tope**: 20 archivos en espera por persona (422 `pending_upload_limit_exceeded`).
- **Justificación**:
  - Mandar 10 PDF en un solo cuerpo serían ~134 MB.
  - Subir uno por uno da progreso por archivo en la app (pantalla D) y un error claro por archivo.
  - La fila en espera hace que el barrido de huérfanas (que ve cualquier fila de `document_files`) no la borre antes de tiempo.
- **Alternativas**:
  - Multipart con todo junto: el mismo tamaño enorme.
  - Firmas de subida directa a R2: expondría el bucket al navegador y el archivo llegaría sin cifrar con la llave del API.
  - Tabla de subidas aparte: dos listas que sincronizar.

## R4. Tipos de archivo y su revisión

- **Decisión**:
  - **Fotos**: JPEG, PNG y WebP por firma (`imagecheck.Kind`), hasta 8 MiB. La app las reduce con `shrinkPhoto` (lado largo
    2000 px, JPEG 0.85), que también convierte una HEIC en Safari.
  - **PDF**: los primeros 5 bytes son `%PDF-`, hasta 10 MiB (10 × 1024 × 1024). Nunca se abre ni se interpreta (FR-006).
  - El tipo guardado (`Ref.Type`) es `jpeg`, `png`, `webp` o `pdf`. HEIC y GIF se rechazan en el servidor.
- **Justificación**: la firma, no la extensión ni el `kind` que dice la app. Un `.pdf` que en realidad es HTML se rechaza.
- **Alternativas**: validar la estructura del PDF con una biblioteca. Es una dependencia nueva, y FR-006 prohíbe leerlo.

## R5. Ligas cifradas y su llave

- **Decisión**: `document_links.url_sealed BYTEA`, cifrada con age por `photos.Service.SealText(string)` y descifrada por
  `OpenText`.
  - Usa el mismo destinatario y las mismas identidades que las fotos: la primera cifra y todas abren.
  - El **nombre** de la liga va en claro, como el título.
  - El **dominio no se guarda**: se deriva al leer (R6), así la base no dice a qué hospital fue la familia.
- **Rotación**: `cmd/photos rekey` recorre también `document_links` y vuelve a cifrar en la base.
- **Respaldos**: el `pg_dump` lleva las ligas ya cifradas. Restaurarlas pide `PHOTO_AGE_IDENTITIES`, lo que se anota en
  `RESPALDOS.md`.
- **Justificación**: una liga de hospital suele dar acceso sin contraseña. Es una llave (FR-005c).
- **Alternativas**:
  - `pgcrypto` con una llave en la base: la llave quedaría junto a los datos.
  - Una llave nueva solo para ligas: un paso más del dueño, sin ganancia.

## R6. Regla de una liga válida (D1–D3)

- **Decisión**: `httpsurl.CheckLink(raw) (host string, err error)`, en el mismo paquete que `Valid`.
  1. Longitud de 1 a 2 000.
  2. Ningún rune con `unicode.IsSpace`, `unicode.IsControl` o formato invisible (`unicode.Is(unicode.Cf, r)`, p. ej. U+200B),
     y sin `\` (los navegadores la leen como `/` y sirve para disfrazar el destino).
  3. `url.Parse` sin error, `Scheme == "https"`, `Host != ""`, `User == nil`, sin `Opaque`.
  4. El nombre del host convertido con `idna.Lookup.ToASCII`; si falla se rechaza. El host devuelto va en minúsculas, en ASCII
     (punycode) y sin puerto.
- **Errores**: `link` `invalid` para todo; la app ya explica la regla.
- **En la app**: `parseLink` de `shared/links/safeLink.ts` aplica lo mismo con `new URL()`, cuyo `hostname` ya viene en
  punycode. Recorta los extremos de lo pegado (un salto de línea al final es común) y rechaza los espacios de en medio.
- **`Valid`** queda igual para citas y doctores. Endurecerlo es otro cambio (BACKLOG).
- **Alternativas**:
  - Lista de dominios permitidos: imposible de mantener con los hospitales de México.
  - Mostrar el host en Unicode: ocultaría las imitaciones.

## R7. Cómo se abre un archivo (D8)

- **Decisión**: `GET …/documents/{documentId}/files/{fileId}` responde **binario** con `Responder.Stream` y estas cabeceras:
  - `Content-Type`: de la lista cerrada, según `Ref.Type`.
  - `Content-Disposition: attachment; filename="documento.pdf"`: genérico, sin el nombre del usuario en una cabecera.
  - `X-Content-Type-Options: nosniff`.
  - `Content-Security-Policy: sandbox; default-src 'none'`.
  - `Cache-Control: no-store`.
- **En la app**:
  - `openDocumentFile` lo pide con el token, crea un `Blob` con el tipo de la lista (si la cabecera no está en la lista, usa
    `application/octet-stream`) y hace clic en un `<a href=blob: download="<nombre original>">`.
  - iPhone muestra la vista previa del sistema y Android y la computadora, su visor o la descarga.
  - Nunca hay `<iframe>`, `<embed>` ni `<object>`.
  - El `blob:` se revoca a los 60 s.
  - Sin conexión dice «Abrir el archivo necesita conexión.» sin intentarlo.
- **Riesgo**: el comportamiento de `download` con `blob:` dentro de la PWA instalada en iOS. Es una prueba del dueño en un
  iPhone real (quickstart). El plan B, si falla, es `navigator.share({files})` (se decide en la implementación con el
  resultado de esa prueba).
- **Alternativas**:
  - JSON con base64 como las fotos: +33 % de peso para un PDF de 10 MB y lo pondría en la caché de TanStack.
  - Liga firmada a R2: entregaría el archivo cifrado, o descifrado fuera del API.

## R8. Rutas y permisos

- **Decisión**: rutas **anidadas en el sujeto**, como la bitácora (spec 082):
  - `/children/{childId}/documents…` con `seesChild` para leer y `fullChild` para escribir.
  - `/accounts/{accountId}/documents…` con `seesPerson` y `fullPerson`.
  - El repositorio exige que el documento sea de ese sujeto (`child_id`, o `child_id IS NULL AND account_id`); si no, 404.
  - El teléfono del hijo no las alcanza: nunca bajo `/child-device/*`.
  - Un Tutor ve lo del titular solo con `own_consultation_sharing` encendido (`access.OwnLevelSQL`). Apagarlo corta en la
    siguiente petición.
- **Escribir** pide `Full` sobre el sujeto. A diferencia de la bitácora, cualquier `Full` corrige cualquier documento: no hay
  «solo lo suyo», porque un Cuidador no escribe aquí.
- **Alternativas**: una guarda `access.OnDocument` con rutas `/documents/{id}`. Es más código y otra consulta de nivel, sin
  ganancia.

## R9. Plan, bloqueo y topes

- **Decisión**: en la transacción de crear y editar:
  1. Se bloquea la fila del sujeto: `children … FOR UPDATE` para un hijo; `accounts … FOR UPDATE` del titular.
  2. Se decide el plan:
     - Para un hijo, el plan de la cuenta dueña (`accounts.plan = 'paid'`, como `illnesslog.Paid`).
     - Para el titular, `supplement.PersonalPlanSQL`.
  3. Crear, adjuntar un archivo nuevo o agregar una liga nueva **sin plan** responde 422
     `freemium_consultation_limit_exceeded` `reason: "documents"` sin escribir nada.
  4. Quitar archivos o ligas, cambiar textos y eliminar no piden plan.
  5. La subida a la zona de espera revisa el plan también, sin bloqueo, para no gastar el bucket. La revisión que manda es la
     de la transacción.
- **Topes** (422 con su código):
  - 300 documentos por sujeto: `document_limit_exceeded`.
  - 10 archivos por documento: `file_limit_exceeded`.
  - 5 ligas por documento: `link_limit_exceeded`.
  - 20 archivos en espera por persona: `pending_upload_limit_exceeded`.
- **Alternativas**: revisar el plan solo en la app. La constitución (Principio IV) lo pide en el servidor.

## R10. Editar con versión

- **Decisión**: `PUT` con el documento entero y `expectedVersion`. El cuerpo lleva:
  - `files`: la lista final en orden, con `{id}` de los que se quedan y `{uploadId}` de los nuevos.
  - `links`: la lista final, con `{id}` en las que se quedan (con `url`/`name`, que pueden cambiar) y sin `id` en las nuevas.
- **Comparación**: lo que falta se borra (los objetos van a la cola en la misma transacción) y lo nuevo se adjunta. Si nada
  cambió, no sube la versión ni el sello.
- **Conflicto**: versión distinta = 409 `document_conflict` con `currentVersion`; la app muestra «Ver la versión nueva» sin
  perder lo escrito. Un documento sin archivos ni ligas al final da 400 `attachments` `required`.
- **Sello**: «Corregido el … por Ana» con `corrected_by_account_id` y `corrected_at`.
- **Alternativas**: `PATCH` por campo. Más rutas y más casos de conflicto.

## R11. Fecha del estudio

- **Decisión**: la fecha no puede ser futura en Ciudad de México (`America/Mexico_City`, como vacunas y medidas). Para un
  hijo, tampoco anterior a su nacimiento: se revisa con `FOR SHARE` sobre la fila del hijo, ya bloqueada por R9.
- **Fecha de nacimiento**: `childprofile.conflicts()` suma `documents.study_date < $2` al conteo de la spec 064, que responde
  409 `birth_date_conflict`.
- **Alternativas**: no revisar el nacimiento. Rompería la regla de la spec 064, que ya cubre vacunas, medidas y bitácora.

## R12. Unión de hijos, purga y salir de la familia

- **Unión** (spec 074): `UPDATE documents SET child_id, account_id` y lo mismo en `document_files` (también los que están en
  espera); `document_links` cuelga del documento. Se agregan a `mergeMoves` en `childmerge/inventory_test.go`.
- **Purga** (spec 070):
  1. Encola los objetos de `document_files` de la cuenta y sus hijos (un `UNION` más en el paso de `photo_object_deletions`).
  2. Borra `documents` (en cascada caen archivos y ligas).
  3. En lo que hizo sobre hijos de otra familia deja `created_by_account_id`, `corrected_by_account_id` y
     `uploaded_by_account_id` en `NULL`.
  4. Borra sus archivos en espera de otros sujetos y encola sus objetos.
  5. `TestPurge_KnowsEveryTable` lo exige.
- **Salir de la familia**: el acceso se deriva en cada petición. No hay nada que hacer.
- **Barrido de huérfanas**: `photos/sweeper.go` suma `document_files` al `NOT EXISTS`. Sin esto, un archivo de documento se
  borraría a las 24 h.

## R13. «Descargar todos mis datos» y fórmulas (D11)

- **Decisión**: la descarga agrega tres tablas:
  - `documentos`: sujeto, título, tipo, fecha, lugar, nota, creado, corregido.
  - `documentos_archivos`: documento, nombre, tipo, tamaño y la ruta `documentos/<fileId>.<ext>` dentro del ZIP.
  - `documentos_ligas`: documento, nombre y la **liga descifrada**, porque es la portabilidad de la persona.
- **Archivos**: `readPhotos` suma un tipo `documentos` y `Extension` reconoce `%PDF-`.
- **Familia**: «Descargar los datos de los hijos» de los Tutores (spec 070) también los incluye, porque comparte la
  recolección.
- **Fórmulas**: `writeCSV` aplica `neutralizeCell` a **todas** las celdas. Si una empieza con `=`, `+`, `-`, `@`, `\t` o
  `\r`, se antepone `'` (la regla de OWASP). Un número negativo exportado quedaría como texto; hoy ninguna columna lo tiene.
  El JSON se queda tal cual. Esto corrige un riesgo que ya existía en la descarga de la spec 070.
- **Alternativas**:
  - Neutralizar solo el CSV nuevo: el riesgo ya existía.
  - Quitar los caracteres: cambiaría lo que escribió la familia.

## R14. Sin conexión (D10) y aviso del plan

- **Sin conexión**:
  - `PERSISTED_ROOTS` suma `documents` (lista y detalle).
  - `stripImages` pasa a `stripSensitive`: vacía `photoBase64` como antes y `links[].url`, conservando nombre y `host`. Así
    una liga nunca queda en el teléfono.
  - Los archivos se piden fuera de TanStack Query, sin llave persistida.
  - Sin red, «Abrir» un archivo o una liga y «Agregar», «Editar» y «Eliminar» dicen que necesitan conexión.
- **Plan**: `PlanLimitReason` y `LIMIT_MOTIVES` suman `documents`, porque son exhaustivos y el compilador lo exige. La sección
  lleva la marca «Plan completo» en el plan gratuito, y «+ Agregar documento» abre `FreemiumLimitModal` sin pedir nada al
  servidor.
