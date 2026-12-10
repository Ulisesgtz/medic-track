# Quickstart: validar la liga del pediatra

## Prerrequisitos

- Postgres local con `DATABASE_URL` exportada en la terminal (`export DATABASE_URL=…`, el mismo valor de `backend/.env.local`; las pruebas con base se saltan sin ella); el API aplica la migración `0047` al arrancar.
- Una cuenta de prueba con el plan completo (`plan_source = manual`, `plan = paid`) y un hijo con datos en las cuatro
  secciones (consulta con medicamentos, ficha, una vacuna y una medida).

## Pruebas automáticas

```bash
# Desde la raíz del repo; cada comando en su subshell para no quedarse en otra carpeta.
(cd backend && go test -p 1 ./internal/doctorlink/... ./internal/securetoken/... ./internal/childdevice/... ./internal/server/... -cover)
(cd frontend && npx vitest run src/features/doctorLink --coverage)
scripts/e2e-local.sh e2e/liga-medico.spec.ts
```

## Escenarios a mano (DEV o local)

1. **Crear y abrir (US1)**: detalle del hijo → «Lo demás» → «Liga para el médico» → «Crear liga» con lo de omisión →
   copiar. Abrir la liga en una ventana privada: se ven el hijo y las cuatro secciones; no hay fotos, tomas ni menús.
2. **Datos al día**: con la liga abierta, agregar una consulta desde la app y recargar la ventana privada: aparece.
3. **Última apertura (US2)**: volver a la pantalla de ligas: «Abierta por última vez: hace un momento».
4. **Cortar (US2)**: «Cortar liga» → recargar la ventana privada: «Esta liga ya no está disponible.» La liga pasa a
   «Anteriores».
5. **Secciones (US3)**: crear otra liga solo con «Ficha»; en DevTools → Network, la respuesta de `view` no trae
   `consultations`, `vaccinations` ni `growth`.
6. **Plan (US4)**: poner la cuenta en `free` → la liga no abre y «Crear liga» muestra el aviso de planes; volver a
   `paid` → la liga abre otra vez.
7. **Cuidador**: con una cuenta Cuidadora del mismo hijo, la fila «Liga para el médico» no aparece y
   `GET /children/{id}/doctor-links` da 403.
8. **Privacidad**: la petición de `view` no lleva el identificador en la dirección; la respuesta trae
   `Cache-Control: no-store`; la página tiene `<meta name="robots" content="noindex, nofollow">`; `error_logs` no tiene
   filas tras abrir ligas inválidas.
9. **Límite**: 25 intentos con identificadores inventados en un minuto → los últimos devuelven 429. El limitador cuenta por la dirección que le da el proxy: con el API local sin proxy (`curl` desde `localhost`) no cuenta; arráncalo con `TRUSTED_PROXY_HOPS=1` y manda `-H 'X-Forwarded-For: 203.0.113.9'` en cada intento (un cliente que no sea loopback).
10. **Diseños**: repetir 1 y 4 a 390 px y a 1280 px; imprimir la vista del médico desde el navegador.
