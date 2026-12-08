# Contrato del API: Documentos y estudios (spec 103)

Toda respuesta se escribe con `*httpx.Responder`. Las rutas llevan **solo ids**: título, lugar, nota, ligas y nombres de
archivo viajan solo en el cuerpo (FR-015). Los errores llevan mensajes fijos y nunca un valor del usuario.

`{subject}` es una de estas dos raíces:

- `/children/{childId}`: lectura con `seesChild` (Mark) y escritura con `fullChild` (Full).
- `/accounts/{accountId}`: lectura con `seesPerson` y escritura con `fullPerson`.

Ninguna existe bajo `/child-device/*`. Un documento que no es de ese sujeto responde 404 `not_found`.

## Rutas

| Método y ruta | Guarda | Plan | Respuesta |
|---|---|---|---|
| `GET {subject}/documents` | lectura | ninguno | 200 lista |
| `POST {subject}/document-uploads` | escritura | completo | 201 `{uploadId, kind, size, name}` |
| `DELETE {subject}/document-uploads/{uploadId}` | escritura | ninguno | 204 (solo quien lo subió y si sigue en espera; encola el objeto) |
| `POST {subject}/documents` | escritura | completo | 201 detalle |
| `GET {subject}/documents/{documentId}` | lectura | ninguno | 200 detalle (con ligas descifradas) |
| `PUT {subject}/documents/{documentId}` | escritura | solo si agrega archivo o liga | 200 detalle |
| `DELETE {subject}/documents/{documentId}` | escritura | ninguno | 204 |
| `GET {subject}/documents/{documentId}/files/{fileId}` | lectura | ninguno | 200 **binario** |

## Lista

`GET {subject}/documents` → `200`:

```json
{
  "documents": [
    {
      "id": "uuid",
      "title": "Biometría hemática",
      "type": "lab_test",
      "studyDate": "2026-10-03",
      "place": "Laboratorio Central",
      "fileCount": 2,
      "linkCount": 1,
      "version": 1
    }
  ],
  "canWrite": true,
  "planAllowsAdd": true
}
```

- Va ordenada por fecha del estudio y luego por la más reciente.
- Trae los 300 documentos como máximo, sin paginar.
- No lee el bucket ni descifra.
- `canWrite` sale del nivel `Full` y `planAllowsAdd` del plan.

## Subir un archivo (a la zona de espera)

`POST {subject}/document-uploads`, con un cuerpo de **14 MiB** como máximo:

```json
{ "kind": "pdf", "name": "biometria.pdf", "dataBase64": "JVBERi0x…" }
```

- `kind` es `photo` o `pdf`. Es la intención de la app; el servidor decide por la firma.
- Respuesta `201`: `{ "uploadId": "uuid", "kind": "pdf", "size": 182344, "name": "biometria.pdf" }`.

| Error | Caso |
|---|---|
| 400 `file` `not_allowed` | La firma no es JPEG, PNG, WebP ni `%PDF-`, o no coincide con `kind` |
| 400 `file` `too_large` | Foto de más de 8 MiB o PDF de más de 10 MiB |
| 400 `file` `required` | Archivo vacío |
| 413 | El cuerpo pasa de 14 MiB |
| 422 `freemium_consultation_limit_exceeded` `reason: "documents"` | El sujeto no tiene el plan completo |
| 422 `pending_upload_limit_exceeded` | Ya hay 20 archivos en espera de esta persona |
| 503 `photo_storage_unavailable` | El bucket no respondió o no está configurado. No se guarda nada |

## Quitar un archivo en espera

`DELETE {subject}/document-uploads/{uploadId}` → `204`: borra la fila en espera de quien la subió y encola su objeto en la misma
transacción (mock D2, «Quitar» antes de guardar). Otro `uploadId`, uno ya adjunto o de otra persona: 404 `not_found`. Así el
cupo de 20 en espera se libera al instante.

## Crear

`POST {subject}/documents`:

```json
{
  "title": "Radiografía de tórax",
  "type": "imaging",
  "studyDate": "2026-11-28",
  "place": "Hospital Ejemplo",
  "note": "Indicada en la consulta del 27 nov",
  "uploads": ["uploadId-1", "uploadId-2"],
  "links": [{ "url": "https://imagenes.hospital.example/visor?id=abc", "name": "Visor del hospital" }]
}
```

Respuesta `201` con el **detalle**.

| Error | Caso |
|---|---|
| 400 `title` `required`/`too_long` | Título vacío o de más de 120 caracteres |
| 400 `type` `invalid` | Tipo fuera del catálogo |
| 400 `studyDate` `required`/`future`/`before_birth` | Fecha vacía, futura o anterior al nacimiento |
| 400 `place` `too_long`, `note` `too_long` | Lugar de más de 120 o nota de más de 1 000 caracteres |
| 400 `link` `invalid` | La liga no pasa `httpsurl.CheckLink` (D1–D3) |
| 400 `linkName` `too_long` | Nombre de la liga de más de 80 caracteres |
| 400 `attachments` `required` | Sin archivos ni ligas |
| 400 `upload` `invalid` | El `uploadId` no existe, no es de esta persona o de este sujeto, ya se adjuntó o venció |
| 422 `…` `reason: "documents"` | Sin plan, revisado bajo el bloqueo del sujeto. No se escribe nada |
| 422 `document_limit_exceeded`, `file_limit_exceeded`, `link_limit_exceeded` | Se pasa un tope |
| 503 `photo_storage_unavailable` | Sin almacenamiento: no hay llave para cifrar las ligas |

## Detalle

`GET {subject}/documents/{documentId}` → `200`:

```json
{
  "id": "uuid",
  "title": "Radiografía de tórax",
  "type": "imaging",
  "studyDate": "2026-11-28",
  "place": "Hospital Ejemplo",
  "note": "…",
  "files": [{ "id": "uuid", "kind": "pdf", "name": "rx.pdf", "size": 182344 }],
  "links": [{ "id": "uuid", "url": "https://imagenes.hospital.example/visor?id=abc", "host": "imagenes.hospital.example", "name": "Visor del hospital" }],
  "createdAt": "…",
  "createdBy": "Ana",
  "corrected": { "at": "…", "by": "Ana" },
  "version": 2,
  "canWrite": true,
  "planAllowsAdd": true
}
```

- `host` lo calcula el servidor en punycode (D2).
- `corrected` es `null` si nunca se corrigió; `createdBy` y `corrected.by` solo llevan el nombre de pila (o `null` sin autor).
- Si el bucket o la llave no responden al descifrar una liga: 503 `photo_storage_unavailable`.

## Editar

`PUT {subject}/documents/{documentId}` lleva los mismos campos que crear, más:

```json
{
  "expectedVersion": 2,
  "files": [{ "id": "fileId-que-se-queda" }, { "uploadId": "nuevo" }],
  "links": [{ "id": "linkId", "url": "https://…", "name": "…" }, { "url": "https://nueva…", "name": null }]
}
```

- **Formas distintas**: `uploads` (una lista de ids) es **solo de crear**. Al editar, los archivos nuevos van en `files` como
  `{ "uploadId" }`; mandar `uploads` en un `PUT` es 400 (`details`: campo `uploads`, código `not_allowed`) y no cambia nada.
- El orden de las listas es el orden final.
- Lo que no viene se quita y sus objetos van a la cola en la misma transacción.
- Guardar sin cambios no sube la versión ni pone el sello.
- Errores:
  - Los de crear (más 400 `uploads` `not_allowed`, arriba).
  - 409 `document_conflict` con `{currentVersion}`.
  - 422 `reason: "documents"`, **solo** si agrega un archivo (`uploadId`) o una liga sin `id` y no tiene el plan. Quitar y
    cambiar textos no lo piden.

## Eliminar

`DELETE {subject}/documents/{documentId}` → `204`.

- Borra el documento; sus archivos y ligas caen en cascada.
- Encola los objetos en la misma transacción.
- Funciona con cualquier plan.

## Abrir un archivo (D8)

`GET {subject}/documents/{documentId}/files/{fileId}` → `200` binario, con estas cabeceras:

```text
Content-Type: application/pdf | image/jpeg | image/png | image/webp
Content-Disposition: attachment; filename="documento.pdf"
X-Content-Type-Options: nosniff
Content-Security-Policy: sandbox; default-src 'none'
Cache-Control: no-store
```

- El nombre de la cabecera es genérico (`documento.<ext>`): el nombre original solo viaja en el JSON del detalle.
- Errores en JSON:
  - 404 `not_found`.
  - 503 `photo_storage_unavailable`, si el bucket no respondió o el objeto no se descifra (alterado o con otra llave).

## Cambios en rutas existentes

- **`PUT /children/{childId}`** (spec 064): el 409 `birth_date_conflict` también cuenta los documentos con fecha anterior a la
  nueva fecha de nacimiento.
- **Unir hijos** (spec 074, `POST /family/merges`): el resultado se informa **por pareja**, no como un 409 de toda la petición. La
  respuesta es 200 con `results[]` (una entrada por pareja) y una pareja que no se une trae `status: "failed"` y su `error`
  (solo una respuesta 500 `internal_error`, con `results`, si una falla fue inesperada).
  - La fecha de nacimiento resultante se revisa también contra las fechas de los documentos que pasan al hijo de la familia: si
    alguna es anterior, esa pareja trae `status: "failed"`, `error: "birth_date_conflict"` y nada se une (una fecha igual a la de
    nacimiento es válida). **No es un 409**: un cliente debe leer `results[].status`.
  - La unión de una pareja se rechaza si el hijo quedaría con más de 300 documentos: `status: "failed"`, `error:
    "documents_too_many"`, con `resulting` y `limit`. La vista previa (`POST /family/merges/preview`) lo trae como
    `documentsTooMany`, sin títulos.
- **«Descargar todos mis datos»** (`POST /accounts/{id}/data-export`) y **`POST /family/children-export`** (spec 070):
  - Agregan `documentos.csv`, `documentos_archivos.csv`, `documentos_ligas.csv` y la carpeta `documentos/`.
  - Todas las celdas de todos los CSV se neutralizan contra fórmulas (D11).
