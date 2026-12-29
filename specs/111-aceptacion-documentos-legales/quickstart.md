# Quickstart: validar la aceptación de los documentos

## Prerrequisitos

- Postgres local con `DATABASE_URL` y `CLERK_SECRET_KEY` como en las demás specs. El API aplica la migración al arrancar; en
  local no hace falta `LEGAL_ALLOW_DRAFTS`.
- Para la Historia 3: poder agregar una versión de prueba en `backend/internal/legal/texts/` (sin guardarla en git) y
  reiniciar el API.

## Pruebas automáticas

Las tres se pueden correr a la vez, cada una en su terminal:

```bash
(cd backend && go test -p 1 ./internal/legal/... ./internal/account/... ./internal/server/... ./internal/accountdeletion/... ./internal/dataexport/... ./internal/payments/... -cover)
(cd frontend && npx vitest run src/features/legal src/features/account-signup src/features/family src/features/home src/features/plans --coverage.enabled=false)
(cd site && npx vitest run src/content)
```

Después, `scripts/e2e-local.sh e2e/aceptar-documentos.spec.ts`. Antes del push, las suites completas de `CLAUDE.md`.

## Escenarios a mano (390 px y 1280 px)

**Historia 1 — crear la cuenta**

1. En `/signup`, llenar todo sin marcar casillas y enviar: se señalan las tres, el foco va a la primera y en Clerk no aparece
   ningún usuario nuevo.
2. Abrir los Términos desde la casilla y cerrarlos: lo escrito y lo marcado sigue.
3. Marcar las tres y crear la cuenta: llega al inicio, ve solo «Antes de empezar», y hay una fila en `legal_acceptances` con
   las versiones de `GET /legal/current`.
4. Con Google desde «Iniciar sesión» y con una invitación, sin cuenta previa: las dos piden las casillas.
5. `POST /accounts` con `curl` y sin `legalAcceptance`: 400 y ninguna cuenta.
6. Publicar otra versión con el formulario ya abierto, y otra vez en la pantalla del código: regresa al formulario, avisa y
   conserva lo escrito.

**Historia 2 — leer**

7. «Mi cuenta» muestra la fecha y abre cada documento con un toque.
8. Sin sesión, `/terminos` y `/aviso-de-privacidad` abren; los enlaces entre ellos funcionan.
9. La descarga trae `aceptaciones.csv` con la misma versión y fecha.

**Historia 3 — volver a aceptar**

10. Versión importante: al abrir la app sale la solicitud con el resumen. Aceptar en el teléfono; en la computadora ya no sale.
11. Cuenta sin aceptación (`DELETE` de su fila en la base local): se pide completa, sin «Qué cambió».
12. Con la solicitud abierta: descargar, eliminar (y cancelar la eliminación) y cerrar sesión funcionan. Tras cerrar sesión,
    ese dispositivo queda dado de baja en `reminder_devices`.
    - **Suscripción** (API con `PAYMENTS_DRIVER=fake` y app con `VITE_PAYMENTS_FAKE=true`): con una cuenta que pagó, «Tu
      suscripción» aparece; cancelar pide confirmar, dice hasta cuándo sigue el plan y la solicitud no se quita. Con una cuenta
      gratis, con el plan de la familia y sin cobro configurado, no aparece nada.
    - Con esa cuenta aún pendiente, `POST /accounts/{id}/subscription` responde 409.
13. Con la aceptación del padre pendiente: llega un recordatorio y «Tomada» lo marca, el teléfono del hijo marca una toma, la
    liga del médico abre y otro Tutor usa la app.
14. Escribir media consulta, publicar una versión importante y guardar: sale la solicitud; al aceptar, lo escrito sigue.
15. Sin conexión con la aceptación pendiente: se ve lo guardado, sin solicitud; al volver la señal, aparece.
16. Versión no importante: aviso en el inicio, se cierra y no vuelve en otro dispositivo.

**Candados**

17. Editar una palabra de `legal/terminos-y-condiciones.md`: `go test ./internal/legal/...` falla y dice qué hacer.
18. Arrancar el API con `FRONTEND_ORIGIN=https://app.pedi-track.com` y un borrador vigente: no arranca y lo explica.
19. Eliminar una cuenta de prueba y vencer su plazo: hoy se borra también su evidencia. **Provisional**: repetir cuando
    conteste el abogado (FR-020).

## Resultados del recorrido (2026-12-28, tercera entrega)

En una copia del repositorio, con el API y la app compilados, base propia y tres juegos de textos de prueba que se publicaron
a media sesión reiniciando el API (nada de eso se guardó en git). El navegador fue Chromium, manejado por un guion, a 390 y
1280 px; las pantallas se revisaron a la vista en claro, en oscuro y con la letra al 200 %.

| Escenario | Resultado |
|---|---|
| 6 — cambia la versión con el registro abierto (se notó al verificar el código) | Regresa al formulario, conserva lo escrito y las casillas empiezan de nuevo |
| 10 — versión importante | Sale la solicitud con «Qué cambió»; aceptada en un navegador, en el otro ya no sale; quedan dos filas en `legal_acceptances` |
| 11 — cuenta sin aceptación | Solicitud completa, sin «Qué cambió»; sin marcar, se señalan las tres casillas |
| 12 — suscripción | «Tu suscripción» aparece; el diálogo de cancelar va encima y Escape lo cierra sin quitar la solicitud |
| 14 — media consulta y versión nueva | Al guardar sale la solicitud; aceptada, todo lo escrito sigue y la consulta se guarda |
| 16 — versión menor | Aviso en el inicio, sin solicitud; «Leer» abre el documento; cerrado, no vuelve en el otro navegador |
| 17 — una palabra cambiada en los Términos | La prueba falla y dice qué archivo copiar |
| 18 — producción con borradores | El API no arranca y nombra los tres textos; con textos finales sí arranca |
| 19 — borrar la cuenta y vencer su plazo | Se borra también su evidencia. **Provisional** (FR-020, abogado) |
| SC-003 — aceptar en menos de 30 s | El guion tarda de 1 a 2 s: la app no agrega espera. Falta medirlo con una persona que lea |

Los escenarios 12 (descargar, eliminar, cancelar la eliminación, cerrar sesión) y 15 los cubre
`frontend/e2e/aceptar-documentos.spec.ts`; el 13, las pruebas de Go (`internal/server/legal_router_test.go` e
`internal/reminder/legal_pending_test.go`). 1 a 5 y 7 a 9, las
pruebas automáticas de las dos primeras entregas.
