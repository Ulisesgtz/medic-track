---
description: "Lista de tareas de la spec 113 — Tocar en la foto el dato que se quiere leer (botiquín)"
---

# Tareas: Tocar en la foto el dato que se quiere leer (botiquín)

**Entrada**: Documentos de diseño desde `specs/113-tocar-dato-en-foto-botiquin/`

**Prerrequisitos**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R7), [data-model.md](data-model.md),
[contracts/ui-foto-datos.md](contracts/ui-foto-datos.md), [quickstart.md](quickstart.md)

**Pruebas**: obligatorias por el Principio VI (>90 %) y por ub-mode: primero la prueba que falla, después el código. Los E2E se
corren con `scripts/e2e-local.sh` antes de subir, nunca por primera vez en CI.

**Organización**: por historia, con dos compuertas que detienen el trabajo hasta que el dueño responda.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes).
- **[US1]…[US4]**: historia de spec.md.
- Rutas relativas a la raíz del repositorio. `M` = `frontend/src/features/medicineCabinet`, `B` = `M/boxReader`,
  `C` = `frontend/src/features/consultations`.
- Las funciones que usan lienzo o lector reciben esas piezas como parámetro, como ya hace `C/orientation.ts`, para probarlas sin
  navegador.

---

## Fase 1: Configuración

- [X] T001 Agregar `fotos-cajas/` a `.gitignore` y comprobar con `git check-ignore fotos-cajas/x.jpg` que se ignora. **Va antes de copiar cualquier foto**

---

## Fase 2: Base — el lector por zonas, sin pantalla (bloquea todas las historias)

**Propósito**: detectar palabras, leer una zona y convertir el texto en un dato. La app no cambia todavía.

- [X] T002 [P] Prueba y código de `B/geometry.ts` (`geometry.test.ts`), con los tipos `Box`, `DetectedWord`, `Target`, `Selection` y `Reading` de data-model.md en `B/types.ts`. Funciones puras: escalar una caja entre tamaños de imagen, agregar holgura sin salirse de la foto, y ordenar palabras por renglón y luego de izquierda a derecha
- [X] T003 [P] Prueba y código de `parseReading(target, text)` en `B/parseReading.ts` (`parseReading.test.ts`), con todos los casos de la tabla del contrato, sección 2. Nombre: quita símbolos en las orillas, deja espacios simples y conserva las mayúsculas de la caja; máximo 120 caracteres. Concentración: la que tenga unidad o el texto leído; `mI`, `mi` y `m1` después de un número pasan a `ml` solo aquí; máximo 60. Caducidad: fecha posible en cualquier parte del texto, sin exigir «CAD», también con espacio como separador («08 2028»); si no hay, `null`. Reutiliza de `M/parseMedicineText.ts` la concentración y las fechas, exportándolas sin cambiar lo que hace hoy
- [X] T004 Prueba y código de `B/detectWords.ts` (`detectWords.test.ts`), con T002 (R1): copia en grises de 1200 px de lado largo, modo `SPARSE_TEXT`, y posiciones convertidas a la foto de hasta 3000 px. Conserva las palabras con un número o al menos 2 letras, y confianza ≥ 40
- [X] T005 Prueba y código de `B/readRegion.ts` (`readRegion.test.ts`), con T002 (R2): recorte de la foto de 3000 px, grises, contraste estirado, letra a unos 64 px de alto, 16 px de margen, modo `SINGLE_LINE`; si sale vacío o con confianza < 60 prueba `SINGLE_WORD` y `SINGLE_BLOCK` y devuelve la de mayor confianza. Para palabras: 25 % de holgura, una lectura por palabra, unidas en orden; si una sale vacía, usa el texto detectado
- [X] T006 Prueba y código de `B/useBoxReader.ts` (`useBoxReader.test.ts`), con T003 a T005 (R3; contrato, sección 1): `open`, `rotate`, `read`, `close`, `photo`, `words`, `status`, `progress`. Un solo lector abierto, con las rutas de `C/ocrAssets.ts`; reutiliza `uprightForOcr`, `bestRotation` y `rotatedCopy`. Pruebas: cambiar de foto o de selección descarta lo anterior; un fallo no lanza errores; `close` y desmontar cierran el lector y liberan la URL; una foto que no se puede abrir como imagen se informa en `status` (R7)
- [X] T007 Cierre de la base: `npx vitest run src/features/medicineCabinet src/features/consultations src/features/vaccinations` en verde desde `frontend/`, y `crapper` (< 10) y `dryer` (≥ 0.8) sobre `B/`

**Punto de control**: el lector funciona con pruebas y la app se comporta igual que antes.

---

## Fase 3: Compuerta 1 — medir con cajas reales ⛔

**Necesita del dueño**: de 5 a 10 fotos de cajas reales variadas, en `fotos-cajas/`.

- [X] T008 Crear `scripts/medir-lectura-cajas.mjs` (R6): recibe la carpeta (por omisión, `fotos-cajas/`), levanta el servidor de desarrollo de `frontend/`, abre Chromium y WebKit con el Playwright de `frontend/` y corre los módulos reales de la app. Compara, por caja, la forma actual (`useOcrSuggestion` con `words` y `parseMedicineText`) con la nueva, para nombre, concentración y caducidad, e informa también si el nombre quedó entre las palabras detectadas y cuánto tardó cada lectura. Imprime la tabla y los totales, no guarda textos fuera de `fotos-cajas/` y detiene lo que inició
- [X] T009 Anotar en `fotos-cajas/zonas.json`, por foto, el texto correcto y la zona de cada dato visible, con la holgura normal de un dedo. El dueño confirma los textos correctos. Las zonas se marcan **antes** de ver resultados y no se retocan para que salgan mejor
- [X] T010 Correr T008 y anotar en `specs/113-tocar-dato-en-foto-botiquin/research.md` solo los conteos. Si hace falta, ajustar los valores de R1 y R2 y decir cuáles cambiaron y cuántas veces se midió
- [X] T011 ⛔ **PAUSA**: presentar los resultados al dueño y anotar su decisión en `specs/113-tocar-dato-en-foto-botiquin/research.md`. Se sigue solo si el nombre sale correcto en al menos 7 de cada 10 cajas y en más que hoy (SC-001). Si la concentración no llega a 7 de cada 10 (SC-002), también se le dice

---

## Fase 4: Compuerta 2 — diseño aprobado ⛔

**Puede avanzar en paralelo con las fases 2 y 3.**

- [X] T012 Dibujar la pantalla de la foto en `specs/113-tocar-dato-en-foto-botiquin/referencia/pantalla-foto.html`, a 390 y 1280 px, con los tokens de `specs/005-identidad-visual-front-end/design-tokens.md` y los textos del contrato: buscando, nombre con palabras marcadas, palabra elegida con lectura, zona marcada, no se leyó, sin palabras, caducidad, nombre conocido, y el formulario con «Leer de la foto». Incluir una caja con mucha letra chica. **Si el dueño entrega un mock, se guarda ahí y esta tarea se omite**
- [X] T013 ⛔ **PAUSA**: el dueño aprueba el diseño de teléfono y el de web. Anotar la fecha y los cambios pedidos en `specs/113-tocar-dato-en-foto-botiquin/contracts/ui-foto-datos.md`

---

## Fase 5: Historias 1 y 2 — Tocar el nombre o marcar su zona (P1) 🎯 MVP

**Objetivo**: poner el nombre desde la foto, esté o no detectado. Las dos historias van juntas: el nombre del logotipo suele no
detectarse, y sin la zona la Historia 1 falla justo ahí.

**Prueba independiente**: elegir una foto con varios textos, ver el formulario vacío, tocar el nombre y usarlo; repetir marcando
la zona de un nombre sin recuadro.

**Necesita**: T011 y T013.

### Pruebas

- [X] T014 [US1] Crear `frontend/e2e/botiquin-foto.spec.ts`, a 390 y 1280 px, con una imagen hecha para la prueba en `frontend/e2e/fixtures/caja-prueba.png` (marca inventada): elegir la foto no llena campos; tocar el nombre, usarlo, completar a mano y guardar; axe en claro y oscuro. Debe fallar antes de T019
- [X] T015 [US2] En `frontend/e2e/botiquin-foto.spec.ts`: marcar la zona del nombre y usar la lectura; marcar una parte sin texto avisa y no propone; con la foto acercada, moverla no marca nada; ninguna petición lleva la foto ni texto mientras se lee (SC-007)

### Implementación

- [X] T016 [P] [US1] Textos de la pantalla en `M/cabinetText.ts` (tabla del contrato, sección 3), en versión de teléfono y web. Los textos actuales no se tocan hasta T019. La prueba de redacción de `M/cabinetLogic.test.ts` cubre los nuevos
- [X] T017 [P] [US2] Prueba y código de `M/usePhotoGestures.ts` (`usePhotoGestures.test.ts`), con las conversiones entre pantalla y foto en `B/geometry.ts` (R5): un toque elige la palabra más cercana a 22 px o menos, y en un hueco no hace nada; arrastrar más de 10 px marca una zona; menos de 10 px por lado cuenta como toque; dos dedos acercan y mueven sin marcar; con «Mover la foto» activo, arrastrar mueve
- [X] T018 [US1] [US2] Prueba y código de `M/BoxPhotoPicker.tsx` (`BoxPhotoPicker.test.tsx`), según el diseño aprobado y el contrato, sección 3, por ahora con el nombre. Diálogo con `useDialogKeyboard` y `useBodyScrollLock`; teléfono o web con `useIsDesktop`, nunca los dos. Palabras como botones con `aria-pressed`, una sola parada de tabulador y flechas; elegir varias y quitarlas; última zona reemplaza a la anterior; lectura corregible antes de «Usar»; avisos con `aria-live`; Acercar, Alejar, Girar y Mover la foto de 44 px; lo elegido se distingue sin depender del color; «Ahora dice «…»» si el campo ya tiene texto; se puede marcar una zona mientras se detecta
- [X] T019 [US1] [US2] `M/cabinetForm.ts` y `M/CabinetFormPage.tsx` (contrato, sección 4): elegir foto llama a `open` y abre `BoxPhotoPicker` sin tocar los campos; `acceptReading` reemplaza el campo y pone «Leído de tu foto», que se quita al editar; cerrar conserva lo aceptado; el recuadro de la foto permite volver a abrirla. Se quitan `applyProposal` y los textos de «Propusimos nombre, concentración y caducidad», y se cambian los `photoHelp*`. Una foto que no se puede mostrar no abre la pantalla y se guarda igual (R7). `CabinetFormPage.test.tsx`: se reemplazan las pruebas del llenado automático y se agregan: nada se llena solo, texto ya escrito, cambio de foto, llegada desde una consulta y edición con foto nueva y con foto guardada
- [X] T020 [US1] [US2] Comparar la app con el diseño aprobado, a 390 y 1280 px, en claro y oscuro, sección por sección, y anotar cada diferencia y su motivo en `specs/113-tocar-dato-en-foto-botiquin/referencia/desviaciones.md`
- [X] T021 [US1] [US2] Cierre: `crapper` y `dryer` sobre lo tocado, cobertura > 90 %, `scripts/e2e-local.sh` completo (y `botiquin-foto.spec.ts` con `E2E_PROJECT=webkit`) y abrir el PR 1 a `develop`

**Punto de control**: el dueño prueba en su teléfono, en DEV, los puntos 1 a 5 de quickstart.md. En esta entrega concentración y
caducidad se escriben a mano.

---

## Fase 6: Historia 3 — Concentración y caducidad (P2)

**Objetivo**: los tres datos en orden, cada uno opcional, y volver a la foto para uno solo.

**Prueba independiente**: señalar «500 mg» y «CAD 03/27» y verlos en sus campos; repetir saltando ambos.

- [X] T022 [US3] En `frontend/e2e/botiquin-foto.spec.ts`: los tres datos seguidos; saltar la caducidad y leerla después con «Leer de la foto». Debe fallar antes de T023
- [X] T023 [US3] `M/BoxPhotoPicker.tsx` y su prueba: nombre, concentración y caducidad en ese orden, siempre diciendo cuál se pide; «Saltar» en cada uno; en caducidad se muestra la fecha entendida («mar 2027») y, si no hay una posible, «No pudimos leer la fecha…» sin proponer nada. Al corregir el texto de la fecha se vuelve a validar
- [X] T024 [US3] `M/cabinetForm.ts`, `M/CabinetFormPage.tsx` y sus pruebas: aceptar la caducidad reemplaza mes, año y día (vacío si no hay); «Leer de la foto» en los tres campos, solo con una foto recién elegida, abre la pantalla para ese dato. Cantidad, unidad y nota nunca cambian desde la foto

**Punto de control**: el recorrido completo de quickstart.md, sección 3, funciona.

---

## Fase 7: Historia 4 — Un nombre que la familia ya escribió (P3)

**Objetivo**: ofrecer el nombre conocido como atajo, sin ponerlo solo.

**Prueba independiente**: con «Tempra» ya registrado, elegir otra foto de la misma caja, ver el atajo y comprobar que el campo
sigue vacío hasta tocarlo.

- [X] T025 [US4] Prueba y código en `M/BoxPhotoPicker.tsx` y `M/CabinetFormPage.tsx`: `matchKnown`, exportada de `M/parseMedicineText.ts`, compara las palabras detectadas con los nombres del botiquín y de las consultas en caché; si hay uno, aparece «Ya lo escribiste antes: «…»» y un toque lo pone como se guardó. Sin coincidencia no aparece nada

---

## Fase 8: Pulido y cierre

- [X] T026 Quitar lo que ya nadie usa: en `M/parseMedicineText.ts`, elegir el nombre por tamaño de letra o renglón limpio y `parseMedicineText`; en `C/useOcrSuggestion.ts`, la opción `words`; y sus pruebas. `scripts/medir-lectura-cajas.mjs` deja de comparar con la forma anterior. Las pruebas de recetas y cartilla siguen en verde sin cambiar sus afirmaciones (FR-021)
- [X] T027 `mutator` sobre `B/` y `M/usePhotoGestures.ts`, una sola vez; reforzar las pruebas que dejen pasar cambios. *Hecho, también sobre `M/photoView.ts`: 481 de 495 cambios detectados. De los 14 restantes, 11 eran huecos y ya los cubren pruebas nuevas (foto apaisada, centro del pellizco, bordes de lo visible, dedo que tiembla, giro a mano); 3 no cambian nada observable (`canvas.ts` 80 y 94, contador inicial en `session.ts` 36)*
- [X] T028 [P] Documentos: entrada de la 113 en `FEATURES.md`; actualizar `frontend/CLAUDE.md`; cerrar en `BACKLOG.md` la idea de las 3 o 4 palabras y conservar la lista de COFEPRIS; nota en `specs/062-botiquin/spec.md` de que la 113 reemplaza su FR-009 y su Historia 2
- [X] T029 Suite completa (`npx vitest run --coverage` en `frontend/` y `scripts/e2e-local.sh`), `crapper` y `dryer`, y abrir el PR 2 a `develop`
- [ ] T030 Recorrido de quickstart.md, sección 3, en un iPhone y un Android reales, en DEV. Anotar en `specs/113-tocar-dato-en-foto-botiquin/quickstart.md` los toques (SC-004), el tiempo de lectura (SC-005) y el registro completo con teclado (SC-006). *Lo hace el dueño con la guía*

---

## Dependencias

```text
T001 → T002, T003 → T004, T005 → T006 → T007 → T008 → T009 → T010 → T011 ⛔ ─┐
T012 → T013 ⛔ ───────────────────────────────────────────────────────────────┤
                                                                              ▼
                               Historias 1 y 2 (T014–T021, PR 1) → Historia 3 (T022–T024)
                                                                 → Historia 4 (T025)
                                                                 → Cierre (T026–T030, PR 2)
```

- La Historia 4 no necesita la 3, pero ambas tocan `BoxPhotoPicker.tsx`: se hacen una después de la otra.
- T026 va al final porque la compuerta 1 necesita la forma actual para comparar.

## En paralelo

- T002 y T003 (archivos distintos).
- T012 junto con toda la base y la medición.
- T016 y T017, antes de T018.

## Estrategia

**Cambio del 2026-12-29**: el dueño pidió construir la pantalla ya. Como el diseño aprobado pide los tres datos, las historias 1 a 4 y el
cierre (T014–T029) van en un solo PR; ya no hay PR 1 y PR 2.

1. **Primero lo que puede echar abajo la idea**: base y compuerta 1. Si no lee mejor las cajas reales, no se construye pantalla.
2. **MVP**: Historias 1 y 2 (PR 1). Resuelve el dato que hoy falla casi siempre.
3. **Después**: concentración, caducidad, atajo y cierre (PR 2).
