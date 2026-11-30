# Guía de validación: fotos cifradas en R2

## Pruebas automáticas

```bash
cd backend && go test ./internal/photos/... ./internal/objectstore/... ./internal/consultation/... ./internal/vaccination/... \
  ./internal/cabinet/... ./internal/dataexport/... ./internal/childmerge/... ./internal/accountdeletion/... ./internal/backup/... -cover
cd frontend && npx vitest run --coverage
scripts/e2e-local.sh e2e/fotos-r2.spec.ts e2e/botiquin.spec.ts e2e/cartilla.spec.ts
```

`scripts/e2e-local.sh` corre el API con `PHOTOS_DRIVER=memory` para el spec nuevo: guardar y ver una foto en los tres lugares, el
`503` (almacén caído a propósito) que no guarda nada y conserva el formulario, a 390 y 1280 px.

## En DEV (pasos del dueño, también en `RESPALDOS.md` y `DEPLOY.md`)

1. Aplicar `0043_photo_objects.sql`.
2. Crear el bucket `peditrack-photos-dev` en R2 y **dos** tokens: lectura y escritura (para el API) y solo lectura (para `backup`).
3. `go run ./cmd/photos keygen` → poner la privada en `PHOTO_AGE_IDENTITIES` del API y guardar una copia en el gestor de
   contraseñas (si se pierde, las fotos no se recuperan).
4. Variables del API y del servicio `backup` (tabla en [data-model.md](data-model.md)); desplegar.
5. Guardar una consulta con foto → se ve; en R2 aparece `p/<uuid>`; descargarlo desde el panel de Cloudflare → no abre como
   imagen (SC-004).
6. `go run ./cmd/photos migrate` (cuenta) → `--apply` → volver a correrlo: 0 pendientes; todas las fotos viejas se ven (SC-002).
7. Comparar el tamaño del respaldo de la base antes y después (SC-001).
8. Correr `backup run` → aparecen `photos/dev/p/…` en `peditrack-backups`.
9. Restauración de prueba con `backup restore-photos` en una base y un bucket de prueba (SC-006).
10. Purgar una cuenta de prueba con fotos → los objetos desaparecen del bucket en minutos (SC-005).
