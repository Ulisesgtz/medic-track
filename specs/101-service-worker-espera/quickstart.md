# Quickstart: validar la spec 101

## Local (antes de cada push)

```bash
cd frontend
npx vitest run src/shared/appVersion src/shared/offline/swRoutes --coverage   # activateUpdate, controllerChange, UpdateNotice, mensaje del SW y 404.html
cd .. && scripts/e2e-local.sh e2e/actualizar-version.spec.ts e2e/sin-conexion.spec.ts e2e/recordatorios.spec.ts
E2E_PROJECT=webkit scripts/e2e-local.sh e2e/actualizar-version.spec.ts
```

Esperado:

- `actualizar-version.spec.ts`: con una versión nueva simulada el SW nuevo queda en `waiting`, el controlador no cambia y los
  archivos del build siguen en el precache; «Actualizar» recarga una vez y el nuevo queda activo; con dos páginas, la vacía
  recarga sola y la del formulario conserva lo escrito y muestra el aviso; la primera visita no recarga sola.
- `sin-conexion.spec.ts` y `recordatorios.spec.ts` pasan sin cambios (la primera instalación sigue controlando la página).

## DEV, después del despliegue (dueño o sesión con navegador)

1. `https://dev.pedi-track.com/assets/no-existe.js` → **404** (antes: la página de la app).
2. `https://dev.pedi-track.com/familia` y `/hijo/hoy` → abren la app.
3. Con la app instalada abierta en el teléfono, hacer otro despliegue: aparece «Hay una versión nueva · Actualizar» y la app
   sigue funcionando; tocar «Actualizar» → recarga una vez con la versión nueva.
4. Cerrar la app del todo y abrirla tras otro despliegue → abre con la versión nueva sin avisos.
5. En la semana siguiente, el correo semanal de errores no trae archivos de la app que no cargaron (SC-006).
