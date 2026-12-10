# Plan de Implementación: Liga de solo lectura para el pediatra

**Rama**: `feature/105-liga-del-pediatra` | **Fecha**: 2026-12-09 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `/specs/105-liga-del-pediatra/spec.md`

## Resumen

Un Tutor con el plan completo crea, para un hijo, una **liga** `/medico#<token>` que vence (24 h, 7 o 30 días), con las
secciones que elige (consultas, ficha, cartilla, crecimiento). El identificador son 32 bytes aleatorios; la base guarda solo
su SHA-256 (helpers de la spec 047 movidos a `internal/securetoken`). El médico abre la liga sin cuenta: la página pública
lee el fragmento y llama `POST /doctor-links/view` con el identificador **en el cuerpo**, detrás del limitador estricto; el
servidor revisa en cada petición que la liga esté vigente, que el hijo no esté oculto, que la cuenta no esté en eliminación
y que la familia tenga plan de pago, y devuelve **solo** las secciones elegidas con los datos al día (lectores existentes del
PDF de la spec 050, sin fotos ni tomas). Una liga que no está disponible (inventada, cortada, vencida, hijo oculto, cuenta en eliminación o familia sin plan) es siempre el mismo 404 `link_unavailable` **sin registro**; el limitador estricto responde 429, y una falla del propio servidor (la base caída) es un 500 que **sí** se registra en `error_logs`. Los Tutores ven sus ligas con la última
apertura y las cortan al momento. Paquete nuevo `internal/doctorlink`, migración `0047`, frontend
`features/doctorLink/` (`manage/` y `viewer/`). Detalle en [research.md](research.md), [data-model.md](data-model.md) y
[contracts/](contracts/).

## Contexto Técnico

**Lenguaje/Versión**: Go 1.27.2 (backend), TypeScript 5 + React 19 + Vite (frontend)

**Dependencias Principales**: las existentes — `pgx/v5`, `chi`, `internal/ratelimit`, `internal/access`/`authmw`,
`internal/consultation`, `internal/childrecord`, `internal/vaccination`, `internal/growth`, `internal/childhidden`;
TanStack Query, Tailwind v4. **Ninguna dependencia nueva**.

**Almacenamiento**: PostgreSQL, migración `0047_doctor_links.sql` (una tabla). Nada en IndexedDB: la vista del médico y la
lista de ligas no entran en `PERSISTED_ROOTS`.

**Pruebas**: `go test ./... -cover` (> 90 %), Vitest + Testing Library (> 90 %), Playwright con `scripts/e2e-local.sh`
(Chromium y WebKit, 390 y 1280 px); `crapper`/`dryer` cada fase y `mutator` al final sobre los archivos nuevos (ub-mode)

**Plataforma Objetivo**: API en Railway; PWA (Cloudflare Pages) en teléfono y escritorio; la vista del médico en cualquier
navegador moderno sin la app instalada

**Tipo de Proyecto**: aplicación web (backend + frontend)

**Objetivos de Rendimiento**: la vista del médico en < 3 s (SC-002): una petición, consultas leídas en lote (sin N+1),
como el PDF

**Restricciones**: el identificador nunca en una dirección, un registro ni el almacenamiento sin conexión; ningún dato de
una sección no elegida en la respuesta; corte con efecto en la siguiente petición (nada en caché); migración solo aditiva

**Escala/Alcance**: ≤ 5 ligas vigentes por hijo; 4 rutas, 1 tabla, 1 paquete backend nuevo + 1 movido (`securetoken`),
~10 componentes, 1 E2E nueva

## Verificación de la Constitución

| Principio | Estado |
|---|---|
| I. Registra, nunca interpreta | Cumple: la vista muestra lo registrado tal cual; sin colores de estado ni textos de juicio; crecimiento como lista (sin curvas); prueba de redacción `doctorLinkText.test.ts` |
| II. Privacidad | Cumple: la familia decide compartir (no PediTrack); identificador solo en el fragmento y en el cuerpo, guardado como huella; `noindex`, `no-referrer`, `no-store`; sin IP ni navegador del médico; sin fotos ni documentos; aviso de privacidad actualizado (FR-023; revisión del abogado pendiente del dueño) |
| III. Stack fijo | Cumple: Go + PostgreSQL + React PWA; sin dependencias nuevas |
| IV. Freemium | Cumple: el servidor decide el plan al crear y al abrir; en gratis la familia sigue viendo y cortando sus ligas; nada se borra |
| V. Simplicidad | Cumple: una tabla, estados derivados, guardas existentes (`fullChild`), lectores existentes; gráfica, filtros, PIN y QR al BACKLOG |
| VI. Cobertura | Cumple: TDD con pruebas de repositorio contra Postgres, de handler, de permisos (Tutor/Cuidador/Hijo/anónimo), de redacción y E2E del flujo crítico a 390 y 1280 px |
| Idioma del código | Inglés en código y esquema (`doctor_links`, `doctorlink`, `doctorLink`); documentos en español |

**Resultado**: aprobada antes y después del diseño; sin violaciones.

## Defensas de seguridad

| # | Defensa | Requisito | Dónde | Prueba |
|---|---|---|---|---|
| D1 | Identificador imposible de adivinar | FR-004, SC-006 | `securetoken.NewToken` (32 bytes `crypto/rand`) | Prueba de longitud/alfabeto; `TestOpen_TenThousandRandomIdentifiersOpenNothing`: 10 000 huellas al azar contra la base en **una** sola consulta (`token_hash = ANY(…)`: 10 000 llamadas a `Open` serían lo mismo en 10 000 viajes), más 300 pasadas por `Open` mismo → 0 aciertos, y la liga real sí abre como control |
| D2 | Solo la huella en la base | FR-004 | `token_hash BYTEA` (SHA-256); el token sale una vez en el 201 | Prueba de repositorio: la fila no contiene el token |
| D3 | Nada en direcciones | FR-004, FR-022 | Fragmento `#token` + `POST` con cuerpo | E2E: ninguna petición lleva el token en la URL (`page.on('request')`) |
| D4 | Corte inmediato | FR-008, SC-003 | Sin caché: cada `view` consulta la base; `Cache-Control: no-store` | Prueba de handler: cortar y la siguiente `view` da 404 |
| D5 | Respuesta neutra | FR-018 | Un solo 404 `link_unavailable` para las 7 causas | Prueba de tabla: las 7 causas dan cuerpo y estado idénticos |
| D6 | Sin registros de intentos | FR-022 | `WriteJSONErrorUnlogged` en `view` | Prueba: tras 404/429, `error_logs` vacío |
| D7 | Límite por origen | FR-020, SC-006 | Limitador estricto existente en `POST /doctor-links/view` | Prueba de router: la ruta usa `strictMW` |
| D8 | Solo las secciones elegidas | FR-011, SC-004 | DTO propio del médico; claves ausentes, no vacías | Prueba de handler por combinación de secciones; prueba de que no hay claves de fotos/tomas/familia |
| D9 | Sin indexar ni filtrar el origen | FR-019 | `X-Robots-Tag`, `Referrer-Policy: no-referrer` en la respuesta y en `_headers` de `/medico`; `<meta>` en el viewer | Prueba de componente y de cabeceras |
| D10 | Fuera del almacenamiento sin conexión | FR-019 | Clave `doctor-link-view` fuera de `PERSISTED_ROOTS` | Prueba de `persistPolicy` |
| D11 | Solo Tutores administran | FR-001, R10 | Crear: `fullChild`; listar y cortar: guarda «dueño o Tutor activo, sin importar el plan» (`OnChildAsTutor`, FR-024) | Prueba de permisos: Cuidador e Hijo 403, sin sesión 401; un Tutor de una familia que dejó de pagar lista y corta, pero no crea |

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/105-liga-del-pediatra/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api.md
│   └── ui.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Código Fuente

```text
backend/
├── migrations/0047_doctor_links.sql
├── internal/securetoken/            # NewToken, Hash, ParseToken (movidos de childdevice/token.go)
├── internal/childdevice/token.go    # delega en securetoken
├── internal/doctorlink/
│   ├── model.go                     # Link, Section, Validity, MaxActivePerChild = 5
│   ├── repository.go                # Create (tx + FOR UPDATE + plan), List, Revoke, Open (vigencia + oculto + eliminación + plan, last_opened_at)
│   ├── view.go                      # arma el DTO del médico con los lectores de consultation/childrecord/vaccination/growth
│   ├── handler.go                   # Create, List, Revoke (fullChild) y View (público)
│   └── *_test.go
├── internal/consultation/errors.go  # PlanLimitDoctorLink = "doctor_link"
├── internal/accountdeletion/purge.go  # doctor_links si la lista lo exige
└── internal/server/router.go        # 3 rutas con fullChild + POST /doctor-links/view con strictMW

frontend/
├── public/_headers                  # /medico: X-Robots-Tag, Referrer-Policy
├── src/App.tsx                      # /medico pública; /children/:childId/liga-medico en la sesión
├── src/features/childDetail/ChildDetailParts.tsx  # fila «Liga para el médico» (solo Full)
└── src/features/doctorLink/
    ├── doctorLinkText.ts (+ .test.ts)  # textos y palabras prohibidas
    ├── api.ts                         # create, list, revoke, view (view sin auth, cache no-store)
    ├── manage/                        # DoctorLinksPage (Phone/Web), CreateLinkForm, LinkCreated, LinkCard
    └── viewer/                        # DoctorViewPage (Phone/Web), secciones, NotAvailable, estilos de impresión

e2e/liga-medico.spec.ts
legal/aviso-de-privacidad.md, legal/terminos*.md   # FR-023
```

**Decisión de Estructura**: aplicación web existente; un paquete backend por funcionalidad como `documents`/`childdevice`
y una carpeta de feature en el frontend separada en la parte con sesión y la parte pública.

## Documentación al cerrar

- `FEATURES.md`: entrada de la spec 105.
- `backend/CLAUDE.md` y `frontend/CLAUDE.md`: el paquete `doctorlink`, `securetoken` y la ruta pública `/medico`.
- `BACKLOG.md`: gráfica de crecimiento en la vista, filtro por fechas, PIN, QR, aviso a la familia al abrir, bitácora de
  temperatura y fotos/documentos en la liga, purga de ligas viejas.
- `LANZAMIENTO.md`: el aviso de privacidad actualizado entra en la revisión del abogado.

## Seguimiento de Complejidad

Sin violaciones que justificar.
