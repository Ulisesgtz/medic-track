# Quickstart: validar la bitácora (spec 082)

## Requisitos

- `backend/.env.local` con `DATABASE_URL` local y las llaves de Clerk de desarrollo.
- Migración `0042_illness_log.sql` aplicada en la base local (y en DEV antes del merge).

## Pruebas

```powershell
cd backend; go test ./internal/illnesslog/... ./internal/childmerge/... ./internal/dataexport/... ./internal/accountdeletion/... ./internal/historyexport/... -cover
```

```powershell
cd frontend; npx vitest run src/features/illnessLog src/features/pdfExport src/shared/offline --coverage
```

```powershell
bash scripts/e2e-local.sh e2e/bitacora.spec.ts
```

## Escenarios a comprobar (390 px y 1280 px)

1. **Anotar** (Historia 1): dueña de pago → detalle del hijo → «Bitácora» → «Anotar» → 38.5, axilar, «Tos», nota → aparece arriba con «por <nombre>»; sin nada anotado sale «Anota la temperatura, un síntoma o una nota.»; hora futura y «385» se rechazan.
2. **Gráfica** (Historia 2): tres anotaciones con temperatura en días distintos → la gráfica tiene tres puntos, la lectura cambia con ‹ ›; cuenta gratuita → tarjeta «Ver la gráfica» y `GET …/illness-log/chart` devuelve 422 `illness_chart` sin `points`.
3. **Corregir y borrar** (Historia 3): corregir muestra «Corregida el … por …»; un Cuidador no tiene acción en una anotación de la dueña (y el `PUT` directo da 403); dos pestañas que corrigen a la vez → la segunda ve el aviso de conflicto.
4. **Titular** (Historia 4): anotar en `/yo/bitacora` → no aparece en ningún hijo; con el interruptor de la spec 058 encendido un Tutor la ve en `/personas/:id/bitacora` sin «Anotar».
5. **Datos** (Historia 5): PDF con «Bitácora» → tabla del periodo; «Descargar todos mis datos» → `bitacora.csv`; unir dos hijos → las anotaciones pasan con sus autores.
6. **Sin conexión**: app instalada en el teléfono, modo avión → la lista se ve, «Anotar» dice «Anotar necesita conexión.».
7. **Teléfono del hijo**: `/hijo/hoy` no muestra la bitácora y `/child-device/...` no tiene rutas de bitácora.
8. **Redacción**: `illnessLogText.test.ts` pasa; revisar a mano que ninguna pantalla use rojo ni ámbar.
