# Contrato de interfaz: tema (spec 107)

No hay API de red. Este contrato fija lo que se ven entre sí `theme-boot.js`, React, el CSS y las pruebas.

## 1. Atributo en el documento

- `<html data-theme="light|dark">` siempre presente después del script de arranque. El CSS **solo** mira este
  atributo; nunca mira `prefers-color-scheme` por su cuenta, para que la elección del usuario gane.
- El bloque oscuro de `index.css` es `@media screen { :root[data-theme="dark"] { --color-…: …; color-scheme: dark; } }`.
  Al imprimir aplican siempre los valores claros.

## 2. Almacenamiento

- Clave `peditrack.theme` en `localStorage`; valores `light` | `dark`. `system` se guarda **quitando la clave**.
- `theme-boot.js` y `shared/theme/themePreference.ts` usan la misma clave y la misma regla de validación
  (ver [data-model.md](../data-model.md)).

## 3. `public/theme-boot.js`

- Se carga síncrono en el `<head>` de `index.html`, antes del CSS de la app y de `boot-guard.js`.
- Lee la clave, resuelve contra `matchMedia('(prefers-color-scheme: dark)')` y pone `data-theme`. Si algo falla,
  pone `light`.
- No escucha cambios: de eso se encarga React. No tiene dependencias ni llamadas de red.

## 4. `useTheme()` (`frontend/src/shared/theme/useTheme.ts`)

```text
useTheme(): {
  preference: 'system' | 'light' | 'dark'   // lo que eligió el usuario en este dispositivo
  resolved:   'light' | 'dark'              // lo que se ve ahora
  setPreference(p): void                    // guarda, aplica data-theme al instante
}
```

- Con `preference === 'system'` escucha `change` de la media query y actualiza `data-theme` y `resolved`.
- Escucha `storage` en `window` para tomar la elección hecha en otra pestaña.
- Se monta una vez cerca de la raíz (`main.tsx`) para que el seguimiento del sistema funcione en todas las rutas,
  incluidas `/hijo`, `/toma` y `/medico`.

## 5. Selector «Apariencia» (`/cuenta`)

- Tarjeta con título «Apariencia» y un `radiogroup` accesible (nombre «Tema») de tres opciones, en este orden:
  «Como el teléfono» · «Claro» · «Oscuro». En la web la primera dice «Como el dispositivo».
- La opción elegida usa `selectedFill` (spec 078) y lleva una segunda señal (marca ✓ o punto), no solo el color.
- Cada opción mide al menos 44 px de alto y se maneja con teclado (flechas dentro del grupo).
- Diseño de teléfono y de web por separado (`useIsDesktop`).
- Elegir una opción no navega ni muestra un aviso: el cambio se ve de inmediato.

## 6. Pruebas que lo fijan

- `shared/theme/*.test.ts`: lectura y validación de la clave, `setPreference`, seguimiento del sistema y de otras
  pestañas.
- `shared/theme/darkPalette.test.ts`: lee el bloque oscuro de `index.css` y comprueba las parejas de R6
  (≥ 4.5 en texto, ≥ 3 en controles y gráficas).
- `shared/ui/noColorLiterals.test.ts` (ampliada): ninguna clase de la paleta de Tailwind fuera de la lista permitida
  (R3).
- `e2e/modo-oscuro.spec.ts`: axe en oscuro a 390 y 1280 px; la elección se conserva al recargar; con el sistema en
  oscuro el primer cuadro ya es oscuro; la impresión de la vista del médico sale en claro.
