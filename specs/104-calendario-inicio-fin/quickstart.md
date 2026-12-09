# Quickstart — validar la spec 104

## Requisitos

- Backend y frontend locales (ver `backend/CLAUDE.md` y `frontend/CLAUDE.md`), o el flujo de CI con `scripts/e2e-local.sh`.
- Una consulta de un hijo con estos medicamentos (inspirada en el mock; las fechas se ajustan a la semana actual):
  1. Amoxicilina, 19 → 25; 2. Paracetamol, 19 → 22; 3. Ambroxol, 19 → 25; 4. Loratadina, 18 → 31 **finalizada el 20**;
  5. Ibuprofeno, solo el 21; 6. Salbutamol, 22 → 25.

## Escenarios

1. **Teléfono, 390 px, semana del 19**: el 18 (semana anterior) lleva «Inicio» (Loratadina); el 19 «Inicio» en tres tiras (1·2·3); el 20 «Fin» (Loratadina); el 21 «Un día»;
   el 22 «Inicio» (6) y «Fin» (2) apiladas; el 25 «Fin» en tres tiras (1·3·6). Todas las píldoras de la semana miden 91 px.
2. **Elegir el 19**: la etiqueta gana el aro claro; la tarjeta del día dice «Lunes 19 oct» (o «Hoy · lunes 19 oct») y la fila
   «Inicio — 1 Amoxicilina, 2 Paracetamol y 3 Ambroxol»; debajo siguen las tarjetas de los medicamentos.
3. **Elegir un día sin inicio ni fin** (el 23): la tarjeta solo lleva su título.
4. **Leyenda del teléfono**: dos columnas; bajo Loratadina, «finalizado el 20 oct».
5. **«Ver mes»**: cada fila del mes tiene su propio alto (56 donde no hay etiquetas).
6. **Web, 1280 px**: «Inicio 1·2·3» el 19, «Inicio 4» el 18, «Fin 4» el 20, «Un día 5» el 21, «Inicio 6» y «Fin 2» el 22; flechas juntas a la
   izquierda del título «Octubre 2026» (22/900); «Cómo leer el calendario» con las tres filas nuevas y el texto de ayuda.
7. **Lector de pantalla**: el 20 se anuncia «20 de octubre, fin de Loratadina (finalizado) · 4 Loratadina (…)».
8. **360 px**: ninguna etiqueta se corta ni salta de línea; sin desplazamiento horizontal.
9. **Finalizar** un medicamento desde su tarjeta: su «Fin» pasa al día de hoy sin recargar; «Terminado el …» coincide.
10. **Comparación con el mock**: abrir `referencia/referencia-telefono.html` y `referencia-web.html` y la app al mismo
    ancho, lado a lado, sección por sección; anotar cada diferencia que quede.

## Comandos

```bash
(cd frontend && npx vitest run src/features/consultations --coverage)
scripts/e2e-local.sh e2e/calendario-tratamiento.spec.ts e2e/detalle-consulta-web.spec.ts e2e/detalle-consulta-movil.spec.ts
```
