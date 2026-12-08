# Guía de validación: Documentos y estudios (spec 103)

Cómo comprobar de punta a punta que la funcionalidad cumple la spec. El detalle está en [contracts/api.md](contracts/api.md),
[contracts/ui.md](contracts/ui.md) y [data-model.md](data-model.md).

## Requisitos previos

- Postgres local con `DATABASE_URL`. La `0046` la aplica el API al arrancar, o `cd backend && go run ./cmd/migrate apply`.
- Almacenamiento: en local y en las E2E, `PHOTOS_DRIVER=memory` con `FRONTEND_ORIGIN` en localhost, como ya hace
  `scripts/e2e-local.sh`. **Sin almacenamiento, crear un documento responde 503** (research R2).
- Llaves de Clerk de desarrollo para las E2E (`frontend/CLAUDE.md`, «E2E con Clerk»).

## Pruebas automáticas

```bash
cd backend && go test ./internal/documents/... ./internal/httpsurl/... ./internal/photos/... ./internal/dataexport/... \
  ./internal/childmerge/... ./internal/accountdeletion/... ./internal/childprofile/... -cover
cd backend && go test ./... -cover
cd frontend && npx vitest run --coverage
scripts/e2e-local.sh e2e/documentos.spec.ts
E2E_PROJECT=webkit scripts/e2e-local.sh e2e/documentos.spec.ts
```

Las herramientas de ub-mode (`crapper`, `dryer` y `mutator`) corren sobre `internal/documents`, `httpsurl` y
`features/documents`.

## Escenarios

| # | Escenario | Resultado esperado | Requisito |
|---|---|---|---|
| 1 | Plan completo: agregar a un hijo «Biometría hemática» con un PDF y una foto | Aparece primero en la lista con «2 archivos». Al abrir el PDF, el archivo descargado es idéntico byte a byte | US1, SC-001, SC-002 |
| 2 | Agregar una liga `https://imagenes.hospital.example/visor?id=1` llamada «Visor del hospital» | El detalle dice «Se abre en: imagenes.hospital.example» y el aviso fijo. «Abrir liga» abre una pestaña nueva sin `Referer`. La E2E cuenta **0** peticiones a ese dominio | US2, D2, D5, D6, SC-003 |
| 3 | Ligas `http://…`, `javascript:alert(1)`, `https://a:b@x.example`, con un espacio, un tab o U+200B, y de 2 001 caracteres | La app y el servidor las rechazan con «Solo se aceptan ligas seguras…». Nada se guarda | D1, D3, SC-007 |
| 4 | Liga con un dominio que imita otro (`https://аpple.example`, con «а» cirílica) | Se muestra «Se abre en: xn--…» | D2 |
| 5 | Archivo `.pdf` que en realidad es HTML, una imagen GIF y un PDF de 10.5 MB | 400 `file` `not_allowed` / `too_large` con su texto; nada en el bucket | FR-004, D8 |
| 6 | Cabeceras al abrir un archivo | `nosniff`, `CSP: sandbox`, `attachment; filename="documento.pdf"`, `no-store` y el tipo de la lista | D8 |
| 7 | La base después del escenario 2 | `document_links.url_sealed` no contiene el texto de la liga | D4 |
| 8 | Editar desde dos sesiones a la vez | La segunda ve «Alguien cambió este documento…» y «Ver la versión nueva» sin perder lo escrito | US3, FR-013 |
| 9 | Eliminar un documento con 2 archivos | Desaparece; sus 2 objetos quedan en `photo_object_deletions` y el proceso los borra | FR-014 |
| 10 | Plan gratuito: «+ Agregar documento» y `POST` directo | La app abre el aviso del plan sin pedir nada; el servidor responde 422 `reason: "documents"` sin filas ni objetos. Lo guardado antes se ve, se abre, se corrige y se elimina | US5, SC-004, FR-010 |
| 11 | Cuidador | Ve y abre, sin «Agregar», «Editar» ni «Eliminar». Sus `POST`/`PUT`/`DELETE` dan 403 | FR-011 |
| 12 | Titular con «Compartir» apagado y luego encendido | Un Tutor recibe 403, y luego ve en `/personas/:id/documentos` solo lectura. El teléfono del hijo nunca. Nada propio aparece en un hijo | US4, FR-012, SC-005 |
| 13 | Cambiar la fecha de nacimiento a una posterior a un documento | 409 `birth_date_conflict`, que cuenta el documento | R11 |
| 14 | Unir dos hijos (spec 074) | Los documentos y archivos pasan al hijo de la familia sin copiar objetos | FR-016 |
| 15 | «Descargar todos mis datos» con un título `=HYPERLINK("https://x")` y el nombre de un doctor `+1` | El ZIP trae los tres CSV de documentos y sus archivos en `documentos/`. **Ninguna** celda de **ningún** CSV empieza con `=`, `+`, `-`, `@`, tab ni CR sin `'`. El JSON guarda el texto tal cual | FR-016, FR-016a, D11 |
| 16 | Eliminar la cuenta y dejar vencer la gracia | Los documentos se borran y sus objetos se encolan; lo hecho sobre hijos de otra familia queda sin autor | FR-016 |
| 17 | Sin conexión (app instalada en el teléfono) | La lista y el detalle se ven; IndexedDB no tiene direcciones de liga ni archivos; «Abrir» dice «necesita conexión» | FR-017, D10 |
| 18 | Errores provocados con un título, una nota, una liga y un nombre únicos | Ninguno de esos textos está en `error_logs` ni en una dirección | SC-006, D9 |
| 19 | Subir un archivo y no guardar | A las 24 h el proceso `job:documents` borra la fila en espera y encola su objeto | R3 |
| 20 | Bucket caído (`X-Test-Photo-Storage: down`) | Subir responde «No se pudo guardar. Intenta de nuevo.» sin perder lo escrito; abrir dice «No se pudo cargar el archivo.» | Casos límite |

## Pasos del dueño (no automatizables)

- **iPhone real**, con la PWA instalada y en Safari:
  - «Abrir» un PDF y una foto muestran la vista previa del sistema.
  - «Abrir liga» sale a Safari.
  - Si el `blob:` con `download` no abre en la PWA instalada, avisar: el plan B es compartir el archivo (research R7).
- **Aviso de privacidad**: la familia puede guardar estudios, ligas de terceros y archivos de laboratorios y hospitales.
- **`RESPALDOS.md`**: las ligas del respaldo de la base están cifradas con `PHOTO_AGE_IDENTITIES` (lo agrega la
  implementación; revisarlo).
