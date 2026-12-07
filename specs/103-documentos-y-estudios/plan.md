# Plan de Implementación: Documentos y estudios (por hijo y del titular)

**Rama**: `feature/103-documentos-y-estudios` | **Fecha**: 2026-12-07 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `/specs/103-documentos-y-estudios/spec.md`

## Resumen

Cada hijo y cada titular tiene una lista de **documentos** (título, tipo de un catálogo cerrado, fecha del estudio, lugar, nota)
con **archivos** (fotos reducidas en el teléfono y PDF de hasta 10 MB) y **ligas** `https://`. Los archivos se cifran con age
y se guardan en el bucket de la spec 084 (`photos.Service`, nombre opaco `p/<uuid>`, cola de borrado); **las ligas también se
guardan cifradas**, en la base, con la misma llave. Se suben **un archivo por petición** a una zona de espera
(`document_files` sin documento, 24 h) y el documento se crea o se edita en **una transacción** que los adjunta, revisa el plan
bajo el bloqueo de la fila del sujeto y aplica los topes. Crear y agregar archivos o ligas piden el plan completo (422
`documents`); ver, abrir, corregir, quitar y eliminar, cualquier plan. Permisos como la bitácora (spec 082): rutas anidadas
en el sujeto con `seesChild`/`fullChild` y `seesPerson`/`fullPerson`; el teléfono del hijo nunca. Un archivo se entrega como
**descarga binaria** con su tipo de una lista cerrada, `nosniff` y `CSP: sandbox`, y la app lo abre con el visor del teléfono.
Entra en «Descargar todos mis datos», la purga, la unión de hijos, la revisión de la fecha de nacimiento y la vista sin
conexión. Además, **todos** los CSV de la descarga neutralizan las fórmulas (FR-016a). Paquete nuevo `internal/documents`,
migración `0046`, frontend `features/documents/`. Detalle en [research.md](research.md), [data-model.md](data-model.md) y
[contracts/](contracts/).

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27.2 (backend), TypeScript 5 + React 19 + Vite (frontend)

**Dependencias Principales**: las existentes — `pgx/v5`, `filippo.io/age`, `internal/objectstore`, `internal/photos`,
`internal/imagecheck`, `internal/httpsurl`, TanStack Query, Tailwind v4. `golang.org/x/net/idna` pasa de indirecta a directa
(el módulo ya está en `go.mod`, sin versión nueva). **Ninguna dependencia nueva** en el frontend (el dominio en punycode lo da
`URL.hostname` del navegador).

**Almacenamiento**: PostgreSQL (migración `0046`: `documents`, `document_files`, `document_links`); archivos cifrados en R2
(bucket de fotos de la spec 084); IndexedDB `peditrack-offline` (lista y detalle sin archivos ni direcciones de liga)

**Pruebas**: `go test ./... -cover` (> 90 %), Vitest + Testing Library (> 90 %), Playwright con `scripts/e2e-local.sh`
(`PHOTOS_DRIVER=memory`), Chromium y WebKit a 390 y 1280 px; `crapper`/`dryer`/`mutator` de ub-mode

**Plataforma Objetivo**: API en Railway; PWA en iPhone (Safari e instalada), Android (Chrome) y navegadores de escritorio

**Tipo de Proyecto**: aplicación web (backend + frontend)

**Objetivos de Rendimiento**: subir un PDF de 10 MB en una petición (cuerpo ≤ 14 MiB, cifrado + subida ≤ 10 s como las
fotos); la lista sin leer el bucket (solo metadatos y conteos); abrir un archivo = una lectura del bucket

**Restricciones**: nada de salud en direcciones ni en `error_logs`; ni la app ni el servidor visitan una liga ni leen un
archivo; las ligas nunca en claro en la base, en un registro ni en el teléfono sin conexión; la versión anterior del API
convive con el esquema nuevo (migración solo aditiva)

**Escala/Alcance**: hasta 300 documentos por sujeto, 10 archivos y 5 ligas por documento, 20 archivos en espera por persona;
~9 rutas, 3 tablas, 1 paquete backend, ~12 componentes, 1 E2E nueva

## Verificación de la Constitución

| Principio | Estado |
|---|---|
| I. Registra, nunca interpreta | Cumple: sin OCR, sin leer PDF, sin evaluar; textos fijos neutros; prueba de redacción `documentText.test.ts` (FR-019) |
| II. Privacidad | Cumple: archivos y ligas cifrados; nombres opacos; textos solo en el cuerpo; ligas fuera del teléfono sin conexión; ninguna liga visitada; descarga con nombre genérico en la cabecera; pendiente del dueño: aviso de privacidad |
| III. Stack fijo | Cumple: Go + PostgreSQL + React PWA; reutiliza `photos`/`objectstore`; sin dependencias nuevas |
| IV. Freemium | Cumple: el servidor decide el plan para crear y agregar; lo ya guardado siempre se ve, se abre, se corrige y se elimina |
| V. Simplicidad | Cumple: rutas anidadas como la bitácora (sin guarda nueva); una tabla de archivos con zona de espera en lugar de un servicio de subidas aparte; catálogo cerrado con CHECK |
| VI. Cobertura | Cumple: TDD con pruebas de repositorio contra Postgres, de manejador, de permisos, de redacción y E2E del flujo crítico |
| Idioma del código | Inglés en código y esquema; documentos en español |

**Resultado**: aprobada antes y después del diseño; sin violaciones.

## Defensas de seguridad (ligas, archivos y CSV)

Pedido del dueño: el plan implementa las defensas que se agregaron a la spec. Cada una tiene su lugar y su prueba.

| # | Defensa | Requisito | Dónde se implementa | Prueba que la vigila |
|---|---|---|---|---|
| D1 | Solo `https://`; se rechaza `javascript:`, `data:`, `http:`, `//host` | FR-005 | Servidor: `httpsurl.CheckLink` (nueva, junto a `Valid`). App: `shared/links/safeLink.ts` `parseLink` antes de guardar **y** antes de dibujar el `<a>` (si no pasa, se muestra como texto sin liga) | `httpsurl_test.go` (tabla de casos); `safeLink.test.ts`; manejador responde 400 `link` `invalid` |
| D2 | Dominio real a la vista, en punycode | FR-005b | Servidor: `CheckLink` devuelve el host con `idna.Lookup.ToASCII` y el detalle lo manda como `host`. App: el formulario muestra «Se abre en: …» con `new URL(x).hostname` (ya en ASCII) | Casos con `é`, cirílico que imita latín (`аpple`) → `xn--…`; prueba de componente `LinkRow` |
| D3 | Sin usuario y contraseña; sin espacios ni caracteres de control | FR-005b | `CheckLink`: rechaza `u.User != nil`, cualquier rune `unicode.IsSpace`/`IsControl`, `\`, y más de 2 000 caracteres; la app recorta los extremos de lo pegado y aplica la misma regla | Casos `https://a:b@x`, `https://x\@y`, tab, salto de línea, U+200B, 2 001 caracteres |
| D4 | Ligas cifradas en la base | FR-005c | `document_links.url_sealed BYTEA` con `photos.Service.SealText`/`OpenText` (age, la misma llave de las fotos); se descifran solo en el detalle, la edición y la descarga de datos, para quien tiene permiso; `cmd/photos rekey` también las vuelve a cifrar | Prueba de repositorio: el `SELECT` crudo no contiene la dirección; rekey cubre `document_links` |
| D5 | Ninguna liga se visita | FR-006, SC-003 | Sin cliente HTTP en `internal/documents`; sin vista previa en la app | Backend: servidor de prueba en la dirección de la liga cuenta 0 peticiones; E2E: `page.route` sobre el dominio de la liga cuenta 0 |
| D6 | Robo de la pestaña y fuga del origen | FR-005 | `<a target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">` en un solo componente (`ExternalLink`) | Prueba de componente de los atributos |
| D7 | Inyección al mostrar | — | React escribe texto; ningún `dangerouslySetInnerHTML` en `features/documents/` | Prueba estática del directorio |
| D8 | Archivo con contenido activo | FR-008 | Descarga binaria: `Content-Type` de una lista cerrada (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`), `Content-Disposition: attachment; filename="documento.<ext>"` (nunca el nombre del usuario en la cabecera), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`, `Cache-Control: no-store`. El servidor revisa la firma (`%PDF-` o `imagecheck`), no la extensión. La app crea el `Blob` con un tipo de la misma lista, nunca lo dibuja en su página | Prueba de manejador de cabeceras; firma falsa (`.pdf` con HTML) → 400 `file` `not_allowed` |
| D9 | Textos fuera de direcciones y `error_logs` | FR-015, SC-006 | Rutas solo con ids; mensajes de error fijos; cuerpos nunca registrados | Prueba que siembra un título/nota/liga/nombre únicos, provoca 400/403/409/422/503 y revisa `error_logs` |
| D10 | Ligas fuera del teléfono sin conexión | FR-005c, FR-017 | `persistPolicy.ts`: `stripSensitive` reemplaza `stripImages` y vacía `photoBase64` **y** `links[].url` (se quedan nombre y dominio); el archivo nunca se pide con una llave persistida | `persistPolicy.test.ts` |
| D11 | Fórmulas en **todos** los CSV de la descarga | FR-016a, SC-007 | `dataexport/write.go` `writeCSV`: cada celda que empieza con `=`, `+`, `-`, `@`, tab o CR lleva un `'` delante; el JSON sin cambios | Prueba unitaria de la función y prueba de la descarga que siembra `=HYPERLINK(…)` en cada columna de texto de cada tabla y revisa todas las celdas |

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/103-documentos-y-estudios/
├── spec.md
├── plan.md                # este archivo
├── research.md            # R1–R14
├── data-model.md          # migración 0046
├── quickstart.md
├── contracts/
│   ├── api.md             # rutas, cuerpos, errores, cabeceras de la descarga
│   └── ui.md              # pantallas, rutas de la app, textos fijos, estados
├── referencia/
│   └── prompt-claude-design.md
├── checklists/requirements.md
└── tasks.md               # /speckit-tasks
```

### Código Fuente (raíz del repositorio)

```text
backend/
├── migrations/0046_documents.sql                  # NUEVO
├── internal/
│   ├── documents/                                 # NUEVO: model, validate, repository(_write), service, handler, uploads, pending job
│   ├── httpsurl/httpsurl.go                       # + CheckLink (host en punycode; D1–D3)
│   ├── photos/
│   │   ├── service.go                             # + SaveFile(kind), SealText/OpenText; tope de lectura por Ref.Size
│   │   ├── sweeper.go                             # + document_files en el NOT EXISTS
│   │   └── migrate.go / rekey.go                  # rekey: + document_files y document_links (migrate no: nunca hubo bytea)
│   ├── childprofile/repository.go                 # conflicts(): + documents.study_date
│   ├── childmerge/                                # mueve documents y document_files; inventory_test lo exige
│   ├── accountdeletion/purge.go                   # encola objetos y borra; autores a NULL fuera de la cuenta
│   ├── dataexport/                                # tablas documentos*, archivos en documentos/, ligas descifradas; writeCSV neutraliza (D11)
│   └── server/router.go                           # rutas nuevas con su guarda
└── cmd/api/main.go                                # job de archivos en espera (job:documents)

frontend/src/
├── features/documents/                            # NUEVO: api, hooks, documentText(+test), documentTypes, DocumentsSection,
│                                                  # DocumentsPage, DocumentDetailPage, DocumentEditorPage, FileAttachments,
│                                                  # LinkFields, LinkRow, openDocumentFile
├── shared/links/                                  # NUEVO: safeLink.ts (parseLink), ExternalLink.tsx
├── shared/offline/persistPolicy.ts                # + 'documents' en PERSISTED_ROOTS; stripSensitive (D10)
├── features/account-signup/FreemiumLimitModal.tsx # PlanLimitReason + 'documents'
├── features/plans/planCopy.ts                     # LIMIT_MOTIVES.documents
├── features/childDetail/ , features/profile/      # sección «Documentos» y pastilla del índice
└── App.tsx                                        # rutas /children/:childId/documentos…, /yo/documentos…, /personas/:accountId/documentos…

frontend/e2e/documentos.spec.ts                    # NUEVO
```

**Decisión de estructura**: aplicación web existente (backend + frontend); un paquete backend nuevo y una carpeta de
funcionalidad nueva, como la bitácora (spec 082), sin tocar la forma de los paquetes que se reutilizan más allá de los puntos
listados.

## Orden de implementación (para `/speckit-tasks`)

1. Migración `0046` y `photos` (SaveFile, Seal/OpenText, tope de lectura, sweeper, rekey).
2. `httpsurl.CheckLink` y `writeCSV` neutralizado (D1–D3, D11): independientes, primero con TDD.
3. `internal/documents` de un hijo (US1 + US2): subir, crear, listar, detalle, abrir archivo.
4. Editar y eliminar (US3), con versión y cola de borrado.
5. Titular (US4) y plan/permisos (US5).
6. Integraciones: fecha de nacimiento, unión de hijos, purga, descarga de datos, job de espera.
7. Frontend por pantallas (A–I) en los dos diseños; sin conexión; aviso del plan.
8. E2E y documentación (`CLAUDE.md`, `backend/CLAUDE.md`, `frontend/CLAUDE.md`, `BACKLOG.md`, `RESPALDOS.md`).

**Manda el mock** de Claude Design (`referencia/Documentos y estudios PediTrack.dc.html`, llegó el 2026-12-07): medirlo y
compararlo a 390 y 1280 px; desviaciones en `referencia/desviaciones.md`. El mock agregó la ruta `DELETE …/document-uploads/{id}`
(«Quitar» antes de guardar) y el progreso de subida con XHR.

## Seguimiento de Complejidad

Sin violaciones de la constitución que justificar.
