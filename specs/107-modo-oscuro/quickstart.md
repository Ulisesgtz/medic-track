# Quickstart: validar el modo oscuro (spec 107)

## Requisitos

- El backend local y su base, como en el resto de las specs (`backend/.env.local`).
- `frontend/` con sus dependencias instaladas.

## Pruebas automáticas

```powershell
cd frontend; npx vitest run src/shared/theme src/shared/ui/noColorLiterals.test.ts; cd ..
```

Resultado esperado: pasa la prueba del hook, la de contraste de la paleta oscura y la que rechaza las clases de la
paleta de Tailwind.

```powershell
bash scripts/e2e-local.sh e2e/modo-oscuro.spec.ts
```

Resultado esperado: axe sin infracciones en oscuro a 390 y 1280 px, en los flujos críticos. Después se corre la suite
completa (`bash scripts/e2e-local.sh`, desde la raíz del repositorio) para confirmar que en claro nada cambió.

## Recorrido a mano (navegador del Browser pane o un teléfono)

1. Con el sistema en **claro**, abrir `/home`: se ve igual que antes de la spec.
2. En «Mi cuenta» → «Apariencia», elegir **Como el teléfono** (o **Como el dispositivo** en web) para que la app siga al sistema. Después emular `prefers-color-scheme: dark` (DevTools → Rendering) o poner el teléfono en oscuro: la app pasa a oscuro sin
   recargar. Recargar: **no** hay destello blanco.
3. Recorrer inicio, detalle del hijo, nueva consulta, marcar una toma, calendario (día elegido, puntos y etiquetas
   «Inicio»/«Fin»), crecimiento y «Lo demás». Verde = tomada, ámbar = por marcar, y todo se lee.
4. En «Mi cuenta» → «Apariencia», elegir **Claro** con el sistema en oscuro: la app queda clara. Cerrar y volver a
   abrir: sigue clara. Elegir **Como el teléfono**: vuelve a oscuro.
5. Con dos pestañas abiertas, cambiar la elección en una: la otra la toma.
6. Abrir una liga del pediatra en oscuro: la pantalla se ve oscura. Imprimir (vista previa): sale en blanco.
7. Exportar el PDF del historial en oscuro: sale igual que siempre, en claro.
8. En la PWA instalada en iPhone y en Android (DEV), con el teléfono en oscuro: el arranque y la barra del sistema
   son oscuros y no hay un cuadro blanco (SC-002).
