# Guía de Validación: Rediseño del sitio público y logo único

## Preparar

```bash
cd site && npm ci
cd ../frontend && npm ci
```

No hacen falta base de datos ni claves para el sitio.

## Durante el trabajo

```bash
cd site
npx vitest run <archivo>          # solo lo que se toca
npm run build && npx vite preview --port 4180
```

Comparar cada página con `specs/112-rediseno-sitio/referencia/<Página>.png` (1440) y `<Página>Tel.png` (390), sección por sección.

## Antes del PR

Los grupos no dependen entre sí: se corren al mismo tiempo, sin pasar de dos navegadores a la vez.

```bash
# Sitio, sin navegador
cd site && npx tsc --noEmit && npx eslint . && npx oxlint && npx vitest run --coverage

# App
cd frontend && npx tsc -b --noEmit && npx vitest run --coverage

# Correo
cd backend && go test ./internal/family/...

# Sitio en navegador (después de npm run build)
cd site && npx playwright test --project=chromium
cd site && npx playwright test --project=webkit

# App en navegador, como en CI
scripts/e2e-local.sh e2e/registro-web.spec.ts e2e/autenticacion.spec.ts
```

## Qué se comprueba

| # | Comprobación | Resultado esperado | Cubre |
|---|---|---|---|
| 1 | Cada página junto a su mock a 390 y 1440 | coincide; lo que no, en `referencia/desviaciones.md` | SC-001 |
| 2 | E2E de anchos: 390, 600, 768, 900, 1100, 1160, 1161 y 1440 | sin desborde; ninguna figura cortada; un solo menú | SC-002, FR-002 |
| 3 | Portada con el script bloqueado | todo se lee; Mateo elegido; el menú abre; se puede cambiar de hijo | H1 |
| 4 | Ficha por hijo con flechas del teclado | cambia la ficha y se ve cuál está elegido | H1 |
| 5 | Aviso en teléfono: índice → sección 7 | baja y queda abierta; «Abrir todas» funciona; al imprimir salen todas | H4 |
| 6 | Texto del aviso y de los términos contra `legal/*.md` | idéntico | SC-009 |
| 7 | Direcciones, títulos y datos para buscadores contra la copia previa | sin diferencias, salvo el H1 de `/` | SC-007 |
| 8 | Peticiones al cargar cada página | solo al propio sitio; cero cookies | SC-008 |
| 9 | `axe` en cada página, en los dos navegadores | cero faltas | FR-025 |
| 10 | Lighthouse móvil (`SITE_ENV=production SITE_AUDIT=1`) | 95 o más; contenido principal < 2.5 s; CLS 0 | SC-003, SC-004 |
| 11 | `npm run brand` dos veces | la segunda no cambia nada | FR-017 |
| 12 | Búsqueda del logo anterior | cero resultados en uso | SC-005 |
| 13 | App en claro y en oscuro: registro, inicio de sesión, inicio, error, sin conexión, vista del médico (e impresa) | logo nuevo y legible | H3 |
| 14 | `SITE_ENV=production npm run build` | sigue fallando por los pendientes del dueño | FR-026 |

**Lighthouse en este equipo**: «Buenas prácticas» marca 81 porque Kaspersky inserta un script; ver `specs/080-sitio-publico/quickstart.md`. Se mide con el antivirus en pausa o en otro equipo.

**Portada medida (T023, 2026-12-29)**, Lighthouse 13 móvil, tres corridas y la mediana:

| Corrida | Rendimiento | Accesibilidad | Buenas prácticas | SEO | Contenido principal | CLS |
|---|---|---|---|---|---|---|
| Con Kaspersky insertando su script | 80 | 100 | 81 | 100 | 3.8 s | 0 |
| Con su script bloqueado (`--blocked-url-patterns="*kaspersky-labs*"`) | 100 | 100 | 81 | 100 | 1.5 s | 0 |

CLS con la letra de títulos retrasada 1.5 s (Playwright `route`), a 390, 900 y 1440: 0, y los renglones de `h1` y `h2` no cambian al llegar la letra.

**Todas las páginas medidas (T055, 2026-12-29)**, Lighthouse 13 móvil sobre un armado con `SITE_ENV=production SITE_AUDIT=1`, una corrida por página y con el script de Kaspersky bloqueado:

| Página | Rendimiento | Accesibilidad | Buenas prácticas * | SEO | Contenido principal | CLS |
|---|---|---|---|---|---|---|
| `/` | 99 | 100 | 81 | 100 | 1.5 s | 0 |
| `/funciones` | 100 | 100 | 81 | 100 | 1.4 s | 0 |
| `/planes` | 100 | 100 | 81 | 100 | 1.5 s | 0 |
| `/preguntas-frecuentes` | 100 | 100 | 81 | 100 | 1.4 s | 0 |
| `/instalar` | 100 | 100 | 81 | 100 | 1.4 s | 0 |
| `/privacidad` | 100 | 100 | 81 | 100 | 1.4 s | 0 |
| `/aviso-de-privacidad` | 100 | 100 | 81 | 100 | 1.4 s | 0 |
| `/terminos` | 100 | 100 | 81 | 100 | 1.4 s | 0 |
| `/blog` (guías reales en una copia de prueba) | 100 | 100 | 81 | 100 | 1.4 s | 0 |
| `/blog/organizar-recetas-hijos` (ídem) | 100 | 100 | 81 | 100 | 1.4 s | 0 |

\* La única auditoría que falla es `is-on-https`, por las peticiones de Kaspersky en este equipo. Falta confirmar el 95 o más en otro equipo o ya en DEV.

## Lo que comprueba el dueño

- Ver las imágenes para compartir antes del PR (no venían en el mock).
- En DEV: instalar la app en un iPhone y en un Android y mirar el icono (SC-006). En el iPhone, desinstalar primero la anterior.
- Recibir un aviso y un correo de invitación, y generar un PDF.
