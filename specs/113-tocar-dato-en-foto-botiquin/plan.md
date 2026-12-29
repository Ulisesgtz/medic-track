# Plan de Implementación: Tocar en la foto el dato que se quiere leer (botiquín)

**Rama**: `feature/113-tocar-dato-en-foto-botiquin` | **Fecha**: 2026-12-29 | **Especificación**: [spec.md](spec.md)

**Entrada**: Especificación de la funcionalidad desde `/specs/113-tocar-dato-en-foto-botiquin/spec.md`

## Resumen

Al elegir la foto de una caja se abre una pantalla con la foto grande. La persona toca una palabra o marca una zona, la app lee
**solo eso** en el teléfono y lo propone para el dato que está pidiendo. Se elimina el código que adivinaba.

Una prueba con cajas simuladas ([research.md](research.md)) mostró que hoy el nombre del logotipo ni siquiera aparece en la
lectura completa (0 de 4), pero sí al leer su recorte (3 de 4). De ahí salen las tres piezas:

1. **Detectar** palabras en modo de texto disperso sobre una copia chica (R1).
2. **Leer** el recorte señalado, llevado a un tamaño fijo y en modo de un renglón (R2), con un lector que queda abierto (R3).
3. **Elegir** con toque, arrastre o teclado en `BoxPhotoPicker` (R5), y pasar al formulario solo lo aceptado (R4).

## Contexto Técnico

**Lenguaje/Versión**: TypeScript 5 + React 19 (frontend). Sin cambios en el backend.

**Dependencias Principales**: `tesseract.js` 7.0.0 (ya instalada). No se agrega ninguna.

**Almacenamiento**: ninguno nuevo; todo en memoria. Sin migración.

**Pruebas**: Vitest + Testing Library (>90 %), Playwright con axe a 390 y 1280 px, y la medición con fotos reales (R6).

**Plataforma Objetivo**: PWA en iOS Safari 16.4+, Chrome Android y navegadores de escritorio.

**Tipo de Proyecto**: aplicación web (solo cambia `frontend/`, más un script de medición).

**Objetivos de Rendimiento**: lectura de una zona en menos de 3 s en un teléfono de gama media (SC-005).

**Restricciones**: la foto no sale del aparato; la CSP no cambia (mismas direcciones del lector); objetivos táctiles de 44 px;
lienzos de 3000 px de lado como máximo, por el límite de iOS.

**Escala/Alcance**: una pantalla nueva (teléfono y web), un formulario modificado, unas 50 palabras por foto.

## Verificación de la Constitución

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Registra, nunca interpreta | Copia lo que la persona señaló. No usa catálogos ni opina sobre la fecha. La prueba de redacción cubre los textos nuevos. | ✅ |
| II. Privacidad | Todo se lee en el aparato, con el mismo motor de hoy. Las fotos de prueba del dueño no entran a git. | ✅ |
| III. Stack fijo | Sin dependencias nuevas; la foto se elige con el mismo `<input type="file">`, sin `getUserMedia`. | ✅ |
| IV. Freemium disciplinado | No cambian planes ni topes. | ✅ |
| V. Simplicidad | Quita reglas de adivinar. Gestos con lo que ya trae el navegador. | ✅ |
| VI. Cobertura | Unidad para lector, texto, geometría y pantalla; E2E en los dos tamaños. | ✅ |
| Convención: web y móvil separados | `BoxPhotoPicker` dibuja uno u otro con `useIsDesktop`. | ✅ |
| Convención: mocks | El dueño aprobó el diseño de teléfono y web el 2026-12-29 (`referencia/pantalla-foto.html`). | ✅ compuerta 2 |

Sin violaciones que justificar. **Re-verificación tras el diseño (Fase 1)**: sin cambios; el
[contrato](contracts/ui-foto-datos.md) no agrega peticiones ni guarda datos.

## Orden de trabajo y compuertas

1. **Lector sin interfaz**: detectar, recortar, leer y convertir (R1, R2, R4), con sus pruebas.
2. **Compuerta 1, fotos reales**: medir (R6). Si no se cumple SC-001, se detiene y decide el dueño. *Necesita las fotos.*
3. **Compuerta 2, diseño**: propuesta de teléfono y web, aprobada por el dueño. Puede avanzar en paralelo con 1 y 2.
4. **Historias 1 y 2 juntas**: tocar y marcar zona, para el nombre. No se entrega una sin la otra (hallazgo 2 de la prueba).
5. **Historia 3**: concentración, caducidad y «Leer de la foto» por campo.
6. **Historia 4**: atajo del nombre conocido.
7. **Cierre**: quitar lo que ya no se usa, E2E, `mutator` sobre los archivos nuevos, `FEATURES.md`, `BACKLOG.md`,
   `frontend/CLAUDE.md` y una nota en la spec 062.

## Estructura del Proyecto

### Documentación (esta funcionalidad)

```text
specs/113-tocar-dato-en-foto-botiquin/
├── spec.md
├── plan.md                    # este archivo
├── research.md                # decisiones R1–R7 y la prueba exploratoria
├── data-model.md              # tipos en memoria y estados de la pantalla
├── quickstart.md              # cómo validar, empezando por la compuerta 1
├── contracts/
│   └── ui-foto-datos.md       # lector, conversión, pantalla, textos y formulario
├── checklists/requirements.md
└── tasks.md                   # lo crea /speckit-tasks
```

### Código Fuente (raíz del repositorio)

```text
frontend/src/features/medicineCabinet/
├── boxReader/                 # nuevo
│   ├── useBoxReader.ts        # ciclo de vida del lector y de la foto
│   ├── detectWords.ts         # R1: lectura dispersa y posiciones
│   ├── readRegion.ts          # R2: recorte, preparación y modos
│   ├── parseReading.ts        # R4: texto → dato
│   └── geometry.ts            # pantalla ↔ foto, palabra más cercana, orden de lectura
├── BoxPhotoPicker.tsx         # nuevo: la pantalla de la foto
├── usePhotoGestures.ts        # nuevo: toque, arrastre, dos dedos, mover
├── CabinetFormPage.tsx        # cambia: abre la pantalla y recibe lo aceptado
├── cabinetForm.ts             # cambia: aceptar una lectura en lugar de applyProposal
├── cabinetText.ts             # cambia: textos nuevos; se van los de «Propusimos…»
└── parseMedicineText.ts       # se reduce a lo que se reutiliza (fechas, concentración, nombre conocido)
frontend/src/features/consultations/
└── useOcrSuggestion.ts        # cambia: pierde la opción `words`
frontend/e2e/botiquin-foto.spec.ts   # nuevo
scripts/medir-lectura-cajas.mjs      # nuevo: compuerta 1
.gitignore                           # fotos-cajas/
```

**Decisión de Estructura**: el lector por zonas vive dentro del botiquín porque es su único uso. Si después se aplica a las
recetas, se mueve a `shared/`.

## Riesgos

| Riesgo | Qué se hace |
|---|---|
| Las cajas reales se leen peor que las simuladas | Compuerta 1, antes de invertir en la pantalla |
| Muchos recuadros estorban en cajas con letra chica | Se filtran por confianza (R1); se revisa en el diseño y con las fotos reales |
| Los gestos chocan con el desplazamiento o el zoom de iOS | La foto no cede sus gestos al navegador; se prueba en un iPhone en DEV |
| Memoria en teléfonos viejos | Un solo lector, fotos de 3000 px como máximo y cierre al salir |
| Alguien extraña el llenado automático | Es la decisión de la spec; el nombre conocido queda a un toque |
