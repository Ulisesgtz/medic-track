# Guía de validación: «Tomada» al tocar el aviso

## Requisitos

- `backend/.env.local` con `DATABASE_URL`, `VAPID_*` y `REMINDER_ACTION_SECRET`.
- Para la prueba real: la app instalada en un iPhone (Safari → Compartir → Agregar a inicio) contra DEV o el túnel de `DEPLOY.md`.

## Pruebas automáticas

```bash
cd backend && go test ./internal/reminder/... -cover
cd frontend && npx vitest run --coverage src/features/reminders src/features/doseNotice
scripts/e2e-local.sh e2e/toma-desde-el-aviso.spec.ts
E2E_PROJECT=webkit scripts/e2e-local.sh e2e/toma-desde-el-aviso.spec.ts
```

Esperado: todo en verde; el spec E2E cubre marcar, «ya marcada por otra persona», cancelada, vencida y axe a 390 y 1280 px.

## Escenarios manuales

1. **iPhone, toma sin marcar**: activar avisos, crear una consulta con la primera toma 2 min después, esperar el aviso, tocarlo →
   se abre la pantalla con «Tomada»; tocarlo → «Marcada a las HH:MM»; «Ver detalle» muestra la toma marcada por ti.
2. **Ya marcada por otra persona**: con otra cuenta de la familia marcar la toma antes de tocar el aviso → «Ya está marcada · por …»,
   sin botón.
3. **Tratamiento finalizado**: finalizar el medicamento y tocar un aviso suyo pendiente → «Esta toma ya no está disponible.».
4. **Actividad**: el aviso de una actividad abre la pantalla con «Realizado».
5. **Teléfono del hijo**: el aviso abre la pantalla; la marca queda «por <nombre del hijo>».
6. **Android/computadora**: el botón «Tomada» del aviso sigue marcando sin abrir; tocar el cuerpo abre la pantalla.
7. **Privacidad**: en el historial del navegador solo aparece `/toma#<id aleatorio>`; en los registros del API no aparece el token.
