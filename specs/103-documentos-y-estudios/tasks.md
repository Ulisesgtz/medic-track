---
description: "Tareas de la spec 103: documentos y estudios por hijo y del titular"
---

# Tareas: Documentos y estudios (por hijo y del titular)

**Entrada**: `specs/103-documentos-y-estudios/`. Son spec.md, plan.md, research.md, data-model.md, contracts/api.md,
contracts/ui.md, quickstart.md y referencia/ (con el mock y desviaciones.md).

**Pruebas**: son obligatorias (constitución, Principio VI). Se exige cobertura unitaria mayor de 90 % en Go y en React, y
E2E del flujo crítico a 390 y 1280 px en Chromium y WebKit. Cada tarea de código escribe primero su prueba (TDD, ub-mode) en
el `_test.go` / `.test.ts(x)` que nombra. Al cerrar cada fase se corren `crapper`, `dryer` y `mutator`. Se hacen commits
pequeños y se hace push de la rama a medida que se avanza.

**Organización**: por historia de usuario (US1–US5 de spec.md). Las defensas D1–D11 del plan se citan donde se implementan.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- Las rutas son relativas a la raíz del repositorio.

---

## Fase 1: Configuración

- [X] T001 Crear `backend/migrations/0046_documents.sql` con las tablas del data-model.md.
  - **Reglas de la migración**: cabecera `-- specs/103: …`, sin `BEGIN`/`COMMIT` y solo aditiva.
  - **`documents`**:
    - `account_id UUID NOT NULL REFERENCES accounts(id)` y `child_id UUID NULL`, con
      `FOREIGN KEY (child_id, account_id) REFERENCES children (id, account_id)`.
    - `title TEXT NOT NULL CHECK char_length BETWEEN 1 AND 120`.
    - `doc_type TEXT NOT NULL CHECK IN ('lab_test','imaging','insurance','certificate','medical_summary','other')`.
    - `study_date DATE NOT NULL`.
    - `place TEXT NULL` (1–120) y `note TEXT NULL` (1–1000).
    - `created_by_account_id` y `corrected_by_account_id`, nulables, a `accounts(id)`.
    - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` y `corrected_at TIMESTAMPTZ NULL`, con
      `CHECK (corrected_at IS NOT NULL OR corrected_by_account_id IS NULL)`.
    - `version INTEGER NOT NULL DEFAULT 1`.
    - Índices parciales `idx_documents_child` y `idx_documents_person`.
  - **`document_files`**:
    - `document_id UUID NULL REFERENCES documents(id) ON DELETE CASCADE`.
    - `account_id`/`child_id` con la misma FK compuesta.
    - `uploaded_by_account_id` nulable.
    - `file_kind TEXT NOT NULL CHECK IN ('jpeg','png','webp','pdf')`.
    - `original_name TEXT NOT NULL CHECK char_length BETWEEN 1 AND 120`.
    - `photo_object TEXT NOT NULL UNIQUE`.
    - `photo_size INTEGER NOT NULL CHECK BETWEEN 1 AND 10485760`.
    - `sort_order SMALLINT NULL`, con `CHECK ((document_id IS NULL) = (sort_order IS NULL))` y
      `UNIQUE (document_id, sort_order)`.
    - `created_at`.
    - Índice `idx_document_files_pending (uploaded_by_account_id, created_at) WHERE document_id IS NULL`.
  - **`document_links`**:
    - `document_id UUID NOT NULL … ON DELETE CASCADE`.
    - `url_sealed BYTEA NOT NULL`.
    - `name TEXT NULL CHECK char_length BETWEEN 1 AND 80`.
    - `sort_order SMALLINT NOT NULL`, con `UNIQUE (document_id, sort_order)`.
  - Aplicarla con `cd backend && go run ./cmd/migrate apply`.
- [X] T002 [P] Agregar a `@theme` de `frontend/src/index.css` los tokens del mock (desviación 10): `--color-disabled-edge`
  `#cbd5e1`, `--color-disabled` `#f1f5f9`, `--color-doc-tile-from` `#dbe9ee` y `--color-doc-tile-to` `#eef5f7`. Verificar
  `noColorLiterals.test.ts`.

---

## Fase 2: Fundamental (bloquea todas las historias)

- [X] T003 [P] En `backend/internal/httpsurl/httpsurl.go` (+ `httpsurl_test.go`), agregar `CheckLink(raw string) (host string,
  err error)` (D1–D3, research R6).
  - **Rechaza**:
    - Longitud fuera de 1–2000.
    - Cualquier rune `unicode.IsSpace`, `unicode.IsControl` o de la categoría `unicode.Cf` (p. ej. U+200B), y `\`.
    - Un esquema distinto de `https`, un host vacío, `User != nil` o `Opaque`.
  - **Devuelve** el host con `idna.Lookup.ToASCII`, en minúsculas y sin puerto. Si la conversión falla, la liga se rechaza.
  - **Tabla de casos**: `http:`, `javascript:alert(1)`, `data:`, `//x`, `https://a:b@x.example`, `https://x\@y`, tab, salto
    de línea, U+200B, 2001 caracteres, `https://Imágenes.example` → `xn--…`, `https://аpple.example` (cirílico) → `xn--…`, y
    host con puerto.
  - `golang.org/x/net` pasa a dependencia directa en `backend/go.mod`, sin cambiar la versión.
  - `Valid` no cambia.
- [X] T004 [P] Neutralizar las fórmulas en **todos** los CSV de la descarga (D11, FR-016a), en
  `backend/internal/dataexport/write.go` (+ `export_test.go`).
  - Agregar `neutralizeCell(s string) string`: si la celda empieza con `=`, `+`, `-`, `@`, `\t` o `\r`, se antepone `'`.
  - `writeCSV` la aplica a cada celda no nula. `writeJSON` no cambia.
  - Prueba unitaria de la función.
  - Prueba de la descarga: siembra `=HYPERLINK("https://x")` en un campo de texto de cada tabla exportada (nombre del hijo,
    doctor de una consulta, nota de la bitácora, botiquín, doctores, ficha), abre cada CSV del ZIP y comprueba que **ninguna**
    celda empieza con un carácter de fórmula sin `'`, y que el JSON guarda el texto tal cual (SC-007).
- [X] T005 [P] En `backend/internal/photos/service.go` (+ `service_test.go`), preparar el servicio para archivos y ligas
  (research R1 y R5).
  - Agregar `SaveFile(ctx, data []byte, kind string) (Ref, error)`: el llamador ya revisó la firma; la función cifra y sube
    con el mismo tiempo límite y responde `ErrStorageUnavailable`.
  - Subir `MaxSealedBytes` a `12 << 20`.
  - Agregar `SealText(s string) ([]byte, error)` y `OpenText(b []byte) (string, error)`: age con el mismo destinatario y las
    mismas identidades.
  - **Pruebas**:
    - Ida y vuelta de un PDF de 10 MiB con la memoria de `objectstore`.
    - Un texto cifrado no contiene el texto en claro.
    - Una llave distinta no abre.
    - Con el bucket caído responde `ErrStorageUnavailable`.
- [X] T006 [P] En `backend/internal/photos/sweeper.go` (+ prueba), sumar `document_files.photo_object` al `NOT EXISTS`. La
  prueba: un objeto de un archivo en espera o adjunto **no** se encola a las 24 h.
- [X] T007 Crear la base del paquete `backend/internal/documents/`.
  - **`model.go`**:
    - `Subject` (ChildID *uuid / AccountID).
    - `Document`, `File`, `Link`, `Input`.
    - Las constantes `MaxPerSubject = 300`, `MaxFiles = 10`, `MaxLinks = 5`, `MaxPending = 20`, `MaxPhotoBytes = 8 << 20`,
      `MaxPDFBytes = 10 << 20` y `PendingTTL = 24h`.
    - Los tipos `lab_test`…`other`.
  - **`errors.go`**: `ErrTitle`, `ErrType`, `ErrDate{Future,BeforeBirth}`, `ErrPlace`, `ErrNote`, `ErrLinkInvalid`,
    `ErrLinkName`, `ErrAttachmentsRequired`, `ErrUploadInvalid`, `ErrFileNotAllowed`, `ErrFileTooLarge`, `ErrPlanRequired`,
    `ErrLimit{Documents,Files,Links,Pending}`, `ConflictError{CurrentVersion}` y `ErrNotFound`.
  - **`validate.go`** (+ `validate_test.go`):
    - Recorta los extremos de título, lugar y nota, y los deja vacíos como `nil`.
    - Revisa los topes de longitud.
    - La fecha no puede ser futura en `America/Mexico_City` (reloj inyectable).
    - Cada liga pasa por `httpsurl.CheckLink`.
    - Limpia `original_name`: quita `/`, `\` y caracteres de control, recorta a 120 y, si queda vacío, usa «Foto» o
      «Documento.pdf».
  - **`filecheck.go`** (+ prueba): `DetectKind(data, intent)` usa `imagecheck.Kind` (solo `jpeg`, `png` y `webp`) o el
    prefijo `%PDF-`, y rechaza si no coincide con `intent` o pasa del tope (D8).
- [X] T008 [P] Agregar las ligas seguras del frontend en `frontend/src/shared/links/` (D1–D3, D6, D7).
  - `safeLink.ts` (+ `safeLink.test.ts`): `parseLink(raw)` → `{ok: true, url, host} | {ok: false}`.
    - Recorta los extremos.
    - Rechaza espacios, controles, U+200B, `\`, `user:pass@`, cualquier esquema que no sea `https:` y más de 2000
      caracteres.
    - `host` es `new URL(x).hostname`, ya en punycode. La prueba lo comprueba con un dominio con «é» y con uno cirílico.
  - `ExternalLink.tsx` (+ prueba): `<a target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">`. Si
    `parseLink` no acepta la liga, dibuja texto sin `<a>`.
- [X] T009 [P] Crear `frontend/src/features/documents/documentText.ts` y `documentText.test.ts` (FR-019).
  - `documentText.ts` lleva todos los textos de la tabla de `contracts/ui.md`, los nombres de los tipos, el formato de tamaño
    («1.4 MB», «612 KB»), «1 archivo · 1 liga» con su singular y plural, y «Agregado/Corregido el … por …».
  - La prueba de redacción prohíbe «normal», «alterad», «revis», «urgente», «resultado», «riesgo», «anormal» y «preocup».
    La única excepción es la frase exacta del aviso de las ligas (desviación 6).
- [X] T010 [P] Crear la base del frontend en `frontend/src/features/documents/`.
  - `types.ts`.
  - `api.ts` (+ prueba): lista, detalle, crear, editar, eliminar y quitar una subida sobre `apiBase(subject)` de
    `shared/subject.ts`. Los textos van solo en el cuerpo. `ApiError` lleva su `kind` (`plan`, `conflict`, `storage`,
    `validation`, `limit`, `notFound`).
  - `upload.ts` (+ prueba): `XMLHttpRequest` con `upload.onprogress` y el token de `withAuthHeader`.
  - `hooks.ts` (+ prueba): llaves `['documents', subjectKey, …]` y la invalidación después de escribir.
- [X] T011 [P] Agregar `'documents'` a `PlanLimitReason` en `frontend/src/features/account-signup/FreemiumLimitModal.tsx` y su
  motivo a `LIMIT_MOTIVES` en `frontend/src/features/plans/planCopy.ts` (+ prueba del texto).
- [X] T012 Registrar las tablas en la unión de hijos (spec 074), en `backend/internal/childmerge/repository.go` (+
  `inventory_test.go`, `mergeMoves`). Mueve `documents` y `document_files`, también los que están en espera, con `child_id` y
  `account_id`. Así `TestMerge_KnowsEveryChildTable` y `…ThatHangsFromTheOwnerAccount` siguen en verde.
- [X] T013 Registrar las tablas en la purga, en `backend/internal/accountdeletion/purge.go` (+ `purge_test.go`).
  - Sumar a `photo_object_deletions` los objetos de `document_files` de la cuenta y de sus hijos.
  - `UPDATE … SET created_by_account_id/corrected_by_account_id/uploaded_by_account_id = NULL` en lo que hizo sobre otras
    familias.
  - Borrar sus archivos en espera de otros sujetos (con su objeto encolado) y `DELETE FROM documents` de sus sujetos.
  - `TestPurge_KnowsEveryTable` sigue en verde.
- [X] T014 Revisar los documentos al cambiar el nacimiento, en `backend/internal/childprofile/repository.go` `conflicts()` (+
  prueba). Sumar `documents.study_date < $2` del hijo, para que el 409 `birth_date_conflict` los cuente (research R11).

**Punto de control**: la migración aplica y pasa `go test ./internal/httpsurl/... ./internal/photos/... ./internal/dataexport/...
./internal/childmerge/... ./internal/accountdeletion/... ./internal/childprofile/...`. D11 queda listo y se puede subir solo.

---

## Fase 3: Historia 1 - Guardar un estudio de un hijo (P1) 🎯 MVP

**Objetivo**: con el plan completo, Ana agrega a Mateo «Biometría hemática» con un PDF y una foto, lo ve en la lista y abre
el archivo.

**Prueba independiente**: crear el documento con dos archivos, verlo primero en la lista y descargar el PDF idéntico byte a
byte (SC-002).

- [X] T015 [US1] Implementar la zona de espera en `backend/internal/documents/repository_uploads.go` (+ prueba contra Postgres)
  (research R3).
  - `AddUpload`: tope de 20 en espera por persona e inserta la fila sin documento.
  - `DeleteUpload`: solo quien lo subió y si sigue en espera. Encola el objeto con `photos.Enqueue` en la misma
    transacción.
  - `ExpirePending(ctx, now)`: borra las filas de más de 24 h y encola sus objetos.
- [X] T016 [US1] Implementar crear, listar, ver y leer un archivo en `backend/internal/documents/repository.go` y
  `repository_write.go` (+ pruebas contra Postgres).
  - **`Create`**, en una transacción:
    1. Bloquea el hijo con `FOR UPDATE`.
    2. Revisa el plan (`accounts.plan = 'paid'` de la cuenta dueña) y el tope de 300.
    3. Revisa que la fecha no sea anterior al nacimiento.
    4. Adjunta los `uploadId` (que sean de quien guarda, del mismo sujeto, en espera y sin vencer) con su `sort_order`.
    5. Exige al menos un adjunto.
  - **`List`**: el orden de FR-001, con `fileCount` y `linkCount`, sin leer el bucket.
  - **`Get`**: el detalle con los archivos, los nombres de pila de quien lo agregó y quien lo corrigió, y la versión.
  - **`FileRef`**: la referencia de un archivo de ese documento y de ese sujeto.
- [X] T017 [US1] Implementar `backend/internal/documents/service.go` (+ prueba).
  - `Upload` decodifica el base64, aplica `DetectKind` y `SaveFile`, y si el repositorio falla llama a `Discard`.
  - Pone `canWrite` y `planAllowsAdd`.
  - Abre un archivo con `photos.Load`.
  - Sin `photos.Service`, crear y subir responden `ErrStorageUnavailable` (research R2).
- [X] T018 [US1] Implementar `backend/internal/documents/handler.go` (+ `handler_test.go`) sobre `*httpx.Responder`.
  - Las rutas: `GET`/`POST {subject}/documents`, `GET {subject}/documents/{id}`, `POST {subject}/document-uploads` (con
    `MaxBytesReader` de 14 MiB solo ahí), `DELETE {subject}/document-uploads/{id}` y `GET …/files/{fileId}`.
  - La descarga es binaria con `Responder.Stream` y las cabeceras de D8: tipo de lista cerrada, `attachment;
    filename="documento.<ext>"`, `nosniff`, `Content-Security-Policy: sandbox; default-src 'none'` y `no-store`.
  - Los errores, códigos y mensajes fijos son los de `contracts/api.md`.
  - Pruebas: las cabeceras, un `.pdf` con HTML → 400 `file` `not_allowed`, un PDF de 10.5 MiB → `too_large`, y 503 con el
    bucket caído sin filas.
- [X] T019 [US1] Cablear las rutas y el proceso.
  - En `backend/internal/server/router.go`, registrar las rutas del hijo: lectura con `seesChild` y escritura con `fullChild`.
  - En `backend/cmd/api/main.go`, cablear el paquete y el proceso `ExpirePending` cada 10 min, que reporta como
    `job:documents` (spec 018) con mensajes fijos.
  - Prueba del router: ninguna ruta de documentos bajo `/child-device` y ninguna de escritura en `AllowedWhilePending`.
- [X] T020 [P] [US1] Crear las piezas de iconos y archivos.
  - `frontend/src/features/documents/DocTypeIcon.tsx` y `DocTypeChips.tsx` (+ pruebas): seis chips de 44 px con icono.
    Usan `role="radio"` con foco y flechas (desviación 4) y la selección en azul con `shared/ui/selection.ts`.
  - `FileTile.tsx`: recuadro de 52×52 con el degradado `doc-tile-*` y el icono de foto o «PDF» de 12 px como mínimo
    (desviación 7).
- [X] T021 [P] [US1] Crear `frontend/src/features/documents/FileAttachments.tsx` (+ prueba).
  - «Archivos N de 10».
  - «Agregar foto»: `accept="image/*"` **sin** `capture`, reducida con `shrinkPhoto` de `consultations/shrinkPhoto.ts`.
  - «Agregar PDF»: `accept="application/pdf"`, revisa 10 MiB antes de subir.
  - Fila «Subiendo · 64 %» con `upload.ts`, y «Quitar», que llama a `DELETE …/document-uploads/{id}`.
  - Los errores D3 y D4, y «No se pudo guardar. Intenta de nuevo.» con el 503.
- [X] T022 [P] [US1] Crear `frontend/src/features/documents/openDocumentFile.ts` (+ prueba) (D8).
  - Pide el archivo con el token y crea un `Blob` con un tipo de la lista cerrada (si no, `application/octet-stream`).
  - Lo abre con `<a href=blob: download="<nombre>">` y revoca el `blob:` a los 60 s.
  - Si falla, «No se pudo cargar el archivo.».
  - Sin conexión no lo pide.
- [X] T023 [US1] Crear `frontend/src/features/documents/DocumentEditorPage.tsx` en modo agregar (+ prueba en los dos diseños)
  (estados D, D3, D4 y D5).
  - Los campos y textos del mock.
  - Fecha con su selector nativo y límite de hoy.
  - `StickyActionBar` en el teléfono («Cancelar» y «Guardar» de 52 px).
  - `useDiscardGuard` y `useUnsavedWork`.
  - Al guardar, va al detalle con `replace`.
- [X] T024 [US1] Crear `frontend/src/features/documents/DocumentDetailPage.tsx` (+ prueba) (estado C, primero sin ligas).
  - Los campos, «Agregado el … por …» y «Archivos» con su texto.
  - Cada fila con `FileTile`, nombre, «Foto · 1.4 MB» y «Abrir».
  - «Editar» y «Eliminar documento».
- [X] T025 [US1] Crear `frontend/src/features/documents/DocumentsPage.tsx` (+ prueba) (estados B y B2).
  - «Documentos de Mateo» y «Del más reciente al más antiguo».
  - `DocTypeFilter`: botones con `aria-pressed` y conteo («Todos 12», solo los tipos con documentos). Es local y nunca va
    en la dirección.
  - «N documentos» o «4 documentos · Análisis de laboratorio».
  - Grupos por año en las filas del teléfono y la tabla «Documento / Tipo / Fecha / Adjuntos» en la web.
  - Filtro sin resultados con su línea.
- [X] T026 [US1] Crear `frontend/src/features/documents/DocumentsSection.tsx` (+ prueba) (estados A y A2).
  - «12 en total», tres filas, «Ver todos (N)» y «Agregar documento» punteado.
  - Agregarla al detalle del hijo y la pastilla «Documentos» a `SectionIndex` después de «Bitácora» (desviación 8).
  - Agregar las rutas `/children/:childId/documentos`, `/nuevo` y `/:documentId` en `frontend/src/App.tsx`.

**Punto de control**: la historia 1 se prueba sola (MVP).

---

## Fase 4: Historia 2 - Guardar la liga del hospital (P1)

**Objetivo**: una liga `https://` con su nombre y su dominio real, cifrada, que se abre fuera de la app.

**Prueba independiente**: agregar «Visor del hospital», ver «Se abre en: imagenes.hospital.example», comprobar que la base no
tiene el texto y que nadie visitó la liga.

- [X] T027 [US2] Guardar y leer las ligas cifradas en `backend/internal/documents/repository_write.go` y `repository.go` (+
  pruebas contra Postgres) (D4, D2).
  - Crear guarda cada liga con `SealText` en `url_sealed`, con su `sort_order`, y aplica el tope de 5.
  - `Get` descifra con `OpenText` y calcula `host` con `CheckLink`.
  - Si no se puede descifrar, 503.
  - Prueba: el `SELECT url_sealed` crudo no contiene la dirección.
- [X] T028 [US2] Probar que nadie visita una liga (D5, SC-003), en `backend/internal/documents/nofetch_test.go`.
  - Un `httptest.Server` hace de host de la liga.
  - Crear el documento y leer el detalle, la lista y la descarga de datos.
  - El contador de peticiones a ese servidor queda en **0**.
- [X] T029 [P] [US2] Crear `frontend/src/features/documents/LinkFields.tsx` (+ prueba) (estado D2).
  - «Ligas N de 5» y «Agregar liga», que abre «Dirección de la liga» (placeholder `https://`) y «Nombre (opcional)».
  - «Se abre en: {host}» en cuanto `parseLink` la acepta, y el error «Solo se aceptan ligas seguras…».
  - Los botones «Agregar liga» y «Cancelar», y el texto fijo de las ligas.
- [X] T030 [P] [US2] Crear `frontend/src/features/documents/LinkRow.tsx` (+ prueba).
  - El nombre, «Se abre en: {host}» y «Abrir liga ↗» con `ExternalLink` (desviación 3).
  - La prueba revisa `rel="noopener noreferrer"`, `referrerPolicy` y `target`, y que una dirección que no pasa `parseLink` se
    muestra como texto.
- [X] T031 [US2] Integrar las ligas en las pantallas: `LinkFields` en `DocumentEditorPage` y `LinkRow` con el aviso fijo en
  `DocumentDetailPage` (+ pruebas).

---

## Fase 5: Historia 3 - Ver, corregir y quitar (P2)

**Objetivo**: editar con versión y eliminar de verdad.

**Prueba independiente**: dos ediciones simultáneas dan conflicto sin perder lo escrito, y eliminar encola los objetos.

- [ ] T032 [US3] Implementar `Update` en `backend/internal/documents/repository_write.go` (+ prueba) (research R10).
  - Bloquea el sujeto y el documento con `FOR UPDATE`.
  - Una versión distinta responde `ConflictError`.
  - Compara las listas finales de archivos y ligas: lo que falta se borra (con el objeto encolado), lo nuevo se adjunta o se
    cifra, y se renumera `sort_order`.
  - Sin cambios, no sube la versión ni sella.
  - Con cambios, `corrected_by/at` y `version+1`.
- [ ] T033 [US3] Implementar `Delete` en `backend/internal/documents/repository_write.go` (+ prueba): borra el documento (en
  cascada caen archivos y ligas) y encola los objetos en la misma transacción (FR-014).
- [ ] T034 [US3] Agregar `PUT` y `DELETE {subject}/documents/{id}` a `handler.go` y `router.go` (+ pruebas), con 409
  `document_conflict` y `currentVersion`.
- [ ] T035 [US3] Agregar el modo editar a `DocumentEditorPage` y la ruta `/editar` (+ prueba) (estados D2 y D6).
  - Precarga lo guardado.
  - El conflicto «Alguien cambió este documento…» con «Ver la versión nueva»: muestra la versión guardada y conserva lo
    escrito, y guardar otra vez usa la versión nueva (desviación 18).
- [ ] T036 [US3] Agregar el diálogo de eliminar en `DocumentDetailPage` (+ prueba) (estado E): `ConfirmDialog` con tono
  `confirmed`, los textos del mock y foco inicial en «Cancelar»; al eliminar vuelve a la lista.

---

## Fase 6: Historia 4 - Mis documentos (titular) (P2)

**Objetivo**: la persona guarda sus propios documentos, privados por omisión.

**Prueba independiente**: un Tutor no los ve con «Compartir» apagado y los ve en solo lectura con él encendido. Nada aparece
en un hijo.

- [ ] T037 [US4] Sumar el sujeto titular al backend, en `repository.go`, `service.go` y `router.go` (+ pruebas).
  - Para el titular, `child_id IS NULL AND account_id`, con la fila de `accounts` bloqueada.
  - El plan sale de `supplement.PersonalPlanSQL`.
  - Las rutas `/accounts/{accountId}/documents…` y `/document-uploads…`: lectura con `seesPerson` (`access.OwnLevelSQL`) y
    escritura con `fullPerson`.
  - **Pruebas**:
    - Un Cuidador, un integrante Hijo y el teléfono del hijo reciben 403.
    - Un Tutor recibe 403 sin compartir y 200 al compartir.
    - Apagar «Compartir» corta en la siguiente petición.
    - Lo del titular nunca sale en la lista de un hijo (SC-005).
- [ ] T038 [US4] Llevar los documentos al titular en el frontend (+ pruebas en los dos diseños).
  - `DocumentsSection` en `frontend/src/features/profile/ProfilePage.tsx`, con la nota de privacidad (estado I).
  - Las rutas `/yo/documentos…`.
  - `/personas/:accountId/documentos…` en solo lectura dentro de `SharedProfilePage` (desviación 14).

---

## Fase 7: Historia 5 - Plan y familia (P2)

**Objetivo**: el servidor decide el plan, y la Cuidadora ve sin escribir.

**Prueba independiente**: el plan gratuito recibe 422 sin filas ni objetos y conserva lo de antes; la Cuidadora no tiene
botones de escritura y recibe 403.

- [ ] T039 [US5] Completar la revisión del plan en el backend (+ pruebas en `repository_write_test.go` y `handler_test.go`)
  (research R9).
  - Crear, subir y una edición que **agrega** un archivo o una liga sin plan responden 422
    `freemium_consultation_limit_exceeded` `reason: "documents"`, sin escribir y sin objetos.
  - Quitar, cambiar textos, eliminar, ver y abrir funcionan con el plan vencido (FR-010, SC-004).
  - Topes: 422 `document_limit_exceeded`, `file_limit_exceeded` y `link_limit_exceeded`.
  - Una Cuidadora y un Tutor de una familia vencida reciben 403 al escribir y 200 al leer.
  - Al salir de la familia, 403 en la siguiente petición.
- [ ] T040 [US5] Aplicar el plan y los permisos en el frontend (+ pruebas).
  - Estados F y F2: la marca «Plan completo», y «+ Agregar documento» de contorno abre `FreemiumLimitModal
    reason="documents"` sin pedir nada al servidor.
  - En la edición sin plan, «Agregar foto», «Agregar PDF» y «Agregar liga» abren el aviso.
  - Estados G y G2: la línea de la Cuidadora, sin «Agregar», «Editar» ni «Eliminar» (`canWrite = false`).
  - La ruta `/nuevo` sin plan abre el aviso.

---

## Fase 8: Pulido y aspectos transversales

- [ ] T041 Sumar los documentos a «Descargar todos mis datos» y a la descarga de los hijos de la familia, en
  `backend/internal/dataexport/collect.go` y `handler.go` (+ pruebas) (R13, FR-016).
  - Las tablas `documentos`, `documentos_archivos` (con la ruta `documentos/<fileId>.<ext>`) y `documentos_ligas` (la liga
    descifrada).
  - `readPhotos` suma el tipo `documentos` y `Extension` reconoce `%PDF-`.
  - Corre por `POST /family/children-export`.
  - El CSV nuevo pasa por la neutralización de T004.
- [ ] T042 Sumar los documentos a la rotación de la llave, en `backend/internal/photos/rekey.go` (+ prueba): recorre los
  objetos de `document_files` y vuelve a cifrar `document_links.url_sealed` con la llave nueva (con `--apply`). `migrate.go`
  no cambia, porque nunca hubo bytea.
- [ ] T043 Revisar la fecha contra el nacimiento al escribir, en `backend/internal/documents/repository_write.go` (+ prueba):
  `FOR SHARE` del hijo, igual que vacunas y medidas (spec 064). La prueba combina el cambio del nacimiento (T014) con un
  documento ya guardado.
- [ ] T044 Probar que los textos nunca llegan a `error_logs` (D9, SC-006), en `backend/internal/documents/privacy_test.go`.
  - Siembra un título, una nota, un lugar, una liga y un nombre de archivo únicos.
  - Provoca 400, 403, 404, 409, 422 y 503.
  - Ni `error_logs` ni las direcciones registradas los contienen.
- [ ] T045 [P] Agregar el modo sin conexión en `frontend/src/shared/offline/persistPolicy.ts` (+ `persistPolicy.test.ts`)
  (D10, FR-017, estados H y H2).
  - Sumar `documents` a `PERSISTED_ROOTS`.
  - `stripImages` pasa a `stripSensitive`, que vacía `photoBase64` y `links[].url` y conserva `name` y `host`.
  - Prueba: una respuesta del detalle guardada no contiene la dirección.
  - En las pantallas: «Sin conexión · datos de las HH:MM», «Agregar necesita conexión.», «Abrir el archivo necesita
    conexión.», «Abrir la liga necesita conexión.» y «Editar y eliminar necesitan conexión.».
- [ ] T046 [P] Agregar una prueba estática de que no hay `dangerouslySetInnerHTML`, `<iframe>`, `<embed>` ni `<object>` en
  `frontend/src/features/documents/` (D7, D8), en `frontend/src/features/documents/noUnsafeRender.test.ts`.
- [ ] T047 Escribir la E2E `frontend/e2e/documentos.spec.ts` (390 y 1280 px, Chromium y WebKit) y correrla con
  `scripts/e2e-local.sh e2e/documentos.spec.ts` y `E2E_PROJECT=webkit`.
  - Agregar un documento con un PDF y una foto; abrir y comparar los bytes (SC-002).
  - Una liga con «Se abre en:» y `page.route` sobre su dominio con 0 peticiones (SC-003).
  - Rechazar `javascript:` y `https://a:b@x`.
  - Editar, el conflicto y eliminar.
  - Plan gratuito, Cuidadora y titular privado.
  - axe sin violaciones.
- [ ] T048 Medir la app contra el mock a 390 y 1280 px, estado por estado (A a I), con capturas lado a lado en
  `referencia/comparacion/`. Completar `referencia/desviaciones.md` con lo que quede.
- [ ] T049 [P] Documentar.
  - Una entrada `specs/103-documentos-y-estudios/` en `CLAUDE.md`.
  - El mapa de `backend/CLAUDE.md` (`internal/documents`, `job:documents`, cambios en `photos`/`httpsurl`/`dataexport`).
  - El mapa de `frontend/CLAUDE.md` (`features/documents/`, `shared/links/`).
  - En `BACKLOG.md`: los documentos en el PDF del historial, buscar en los documentos, ligarlos a una consulta y endurecer
    `httpsurl.Valid` de citas y doctores con `CheckLink`.
  - En `RESPALDOS.md`: las ligas del respaldo de la base van cifradas con `PHOTO_AGE_IDENTITIES`.
- [ ] T050 Cerrar: corridas completas (`go test ./... -cover`, `npx vitest run --coverage` y `scripts/e2e-local.sh`) más
  `crapper`, `dryer` y `mutator` sobre `internal/documents`, `httpsurl` y `features/documents`; push y PR a `develop`.

---

## Dependencias

- La fase 1 va antes que todo.
- La fase 2 bloquea las historias. Dentro de ella, T003, T004, T005, T006, T008, T009, T010 y T011 son paralelas. T012, T013 y
  T014 dependen de T001.
- US1 (fase 3) va primero. US2 (fase 4) usa el repositorio de US1. US3 depende de US1 y US2 (las listas finales incluyen las
  ligas). US4 y US5 dependen de US1 y pueden ir en paralelo entre sí.
- La fase 8 va al final, aunque **T004 (D11) se puede subir en cuanto esté**: arregla un riesgo que ya existe.

## Paralelismo de ejemplo

- **Fase 2**: T003 (`httpsurl`), T004 (`dataexport`), T005 (`photos`), T008 (`shared/links`), T009 (textos) y T011
  (aviso del plan).
- **US1**: T020, T021 y T022 (componentes) mientras se hacen T015 a T018 (backend).

## Estrategia

1. **MVP** = fases 1 a 3 (documentos de un hijo con archivos).
2. Luego las ligas (US2), que completan las dos historias P1.
3. Después la edición (US3), el titular (US4) y el plan y la familia (US5).
4. Al final el pulido, la medición contra el mock y la E2E.
