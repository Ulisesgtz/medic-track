# Modelo de datos: Modo oscuro (spec 107)

No hay tablas, migraciones ni endpoints. Los dos «datos» viven en el frontend.

## Preferencia de tema (por dispositivo)

| Campo | Valores | Dónde | Por omisión |
|---|---|---|---|
| `peditrack.theme` | `system` · `light` · `dark` | `localStorage` del navegador o de la PWA instalada | ausente = `system` |

- **Validación**: cualquier valor distinto de `light` o `dark` (ausente, vacío o corrupto) se trata como `system`.
  Leer y escribir van en `try/catch`: con el almacenamiento bloqueado (modo privado), la app sigue al sistema y la
  elección dura solo mientras la pestaña está abierta.
- **Tema resuelto** (no se guarda): `light` o `dark`. Es `light`/`dark` si se eligió uno, y si no, lo que diga
  `prefers-color-scheme`. Se refleja en `<html data-theme="…">`.
- **Transiciones**: el usuario cambia la elección desde «Apariencia» (se aplica al instante). Con `system`, el tema
  resuelto cambia cuando cambia el del dispositivo. Otra pestaña que cambia la elección dispara el evento `storage` y
  esta pestaña la toma.
- **No es un dato de salud ni de la cuenta**: no se sincroniza, no entra en «Descargar todos mis datos» y no se borra
  con la cuenta. Se borra con los datos del navegador.

## Paleta oscura

Para cada token `--color-*` de `@theme`, su valor en oscuro y el contraste medido. Está en
[research.md, R6](research.md#r6--paleta-oscura-aprobada-por-el-dueño-el-2026-12-13) (aprobada el 2026-12-13) y va a
`specs/005-identidad-visual-front-end/design-tokens.md` (FR-001). Tokens nuevos, todos con el valor claro de hoy:

| Token nuevo | Claro | Oscuro | Para qué |
|---|---|---|---|
| `band` | `#04252b` | `#0b3b44` | Fondo de encabezados, barra lateral, día elegido, «Tratamiento activo» y la franja del modal del plan |
| `on-action` | `#ffffff` | `#04252b` | Texto sobre `bg-action` (lo elegido) |
| `on-med` | `#ffffff` | `#04252b` | Número y etiqueta sobre los colores de medicamento |
| `field-border` | `#cbd5e1` | `#5f8790` | Borde de campo en reposo (hoy `border-slate-300`) |
| `error-soft` | `#fff1f2` | `#3b1416` | Fondo suave de error y hover de «Quitar» (hoy `bg-rose-50`) |
| `confirmed-hover` | `#065f46` | `#065f46` | Hover del botón sólido (hoy `hover:bg-emerald-800`) |
