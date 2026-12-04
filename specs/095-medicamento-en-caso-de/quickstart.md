# Quickstart: validar el medicamento «en caso de» (spec 095)

## Preparación

- Postgres local con `backend/.env.local`; el API aplica la `0044` al arrancar (`cd backend && go run ./cmd/migrate status` para verla pendiente).
- Pruebas: `cd backend && go test ./... -cover`; `cd frontend && npx vitest run --coverage`; E2E `scripts/e2e-local.sh e2e/en-caso-de.spec.ts` (y `E2E_PROJECT=webkit`).

## Escenarios

| # | Escenario | Resultado esperado | Spec |
|---|---|---|---|
| 1 | Nueva consulta con amoxicilina (c/8 h, 7 días, 08:00) y Motrin «En caso de» «en caso de fiebre» | Guarda; detalle: amoxicilina con calendario y tomas; Motrin con etiqueta «En caso de», indicación y «Aún no hay tomas registradas.» | US1-1, US1-3 |
| 2 | Motrin «En caso de» sin indicación | No guarda: «Escribe cuándo se da, como lo indicó el médico.» | US1-2 |
| 3 | Consulta solo con Motrin «en caso de» | El hijo no muestra «Tratamiento activo»; «Tomas de hoy» no lo trae; no llega ningún aviso | US1-4, SC-002 |
| 4 | Cuenta gratuita con un tratamiento activo guarda una consulta solo con «en caso de» | Se guarda (sin 422) | FR-025 |
| 5 | «Registrar toma» sin cambiar nada | «Última: hoy HH:MM · por <nombre>»; aparece en la lista | US2-2 |
| 6 | Registrar con hora futura / con un día anterior a la consulta | Rechazado con texto neutral | US2-3 |
| 7 | Otra persona registró hace 3 min y se registra otra | Pide «¿Registrar otra?» | US2-6 |
| 8 | Un Cuidador registra; luego intenta corregir una toma de Ana | Registra; «Corregir» no aparece en la de Ana y el servidor responde 403 | US2-7, FR-010 |
| 9 | Detalle del hijo y `/yo` | Bloque «En caso de» después de «Hoy»; registrar desde ahí aparece en la consulta | US3 |
| 10 | «Ya no se usa» sin tomas | 200; ya no ofrece registrar; sale del bloque | US5 |
| 11 | Editar la consulta: corregir la indicación; intentar cambiar el tipo; quitar el Motrin con tomas | Indicación corregida; tipo deshabilitado (400 `kind_change` por API); 409 `medication_has_marks` | FR-003 |
| 12 | OCR con «MOTRIN SUSP. 5 ML EN CASO DE FIEBRE» y «PARACETAMOL C/8 HRS SI HAY DOLOR» | Ambos propuestos «En caso de» con su indicación (la segunda conserva «C/8 HRS SI HAY DOLOR» como texto); sin frecuencia ni duración | US4, SC-005 |
| 13 | PDF del historial y «Descargar todos mis datos» | Medicamento con «En caso de», indicación y sus tomas; CSV `tomas_en_caso_de` | FR-020, FR-021 |
| 14 | Modo avión en la app instalada | Se ven el bloque y el detalle; «Registrar toma» dice que necesita conexión | FR-023 |
| 15 | Prueba de redacción | Pasa: ninguna frase de intervalo, máximo ni consejo | FR-006, SC-006 |
