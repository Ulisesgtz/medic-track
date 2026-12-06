# Quickstart: validar el directorio de doctores

## Requisitos

- `backend/.env.local` con `DATABASE_URL` y las llaves de Clerk de desarrollo (como siempre). **Go no lee ese archivo:** exporta las
  variables en el shell antes de migrar y de probar (`set -a; . backend/.env.local; set +a`); sin `DATABASE_URL` el comando de migración
  falla («falta DATABASE_URL») y las pruebas de base de datos se omiten.
- La migración `0045` se aplica sola al arrancar el API (spec 091); para las pruebas: `(cd backend && go run ./cmd/migrate apply)`.

## Pruebas automáticas

```bash
(cd backend && go test ./internal/doctors/... ./internal/access/... ./internal/consultation/... ./internal/appointment/... \
  ./internal/accountdeletion/... ./internal/childmerge/... ./internal/dataexport/... ./internal/server/... -cover)
(cd frontend && npx vitest run --coverage)
scripts/e2e-local.sh e2e/doctores.spec.ts            # Chromium; E2E_PROJECT=webkit para WebKit
```

Esperado: todo verde, > 90 % de cobertura por paquete y en el frontend; las pruebas de inventario (`TestPurge_KnowsEveryTable`,
`TestMerge_KnowsEveryChildTable`, …) pasan con la tabla nueva.

## Recorrido a mano (390 y 1280 px)

1. **Vacío (A2)**: una cuenta nueva abre «Doctores» desde «Lo demás» → frase y un solo «+ Agregar doctor».
2. **Agregar (C, C2)**: guardar sin nombre → «Escribe el nombre del doctor.»; con «Dra. Laura Méndez», «Pediatra», dos teléfonos
   («Consultorio», «Celular»), «Hospital Ángeles» y una dirección → aparece el enlace «Buscar … en Google Maps»; guardar.
3. **Lista (A)**: con «Dr. Andrés Paz», «Dr. Ricardo Salas», «Dra. Sofía Ruiz» → orden Andrés, Laura, Ricardo, Sofía; «Llamar» no
   sale en Andrés (sin teléfono); tocar «Llamar» abre el marcador; tocar la fila abre el detalle.
4. **Consulta (D, D1, D1b, D2)**: en «Nueva consulta» escribir «Dra» → sugerencias; elegir → pastilla; guardar. Escribir
   «Dr. Ernesto Vela» → bloque celeste; «Guardar en el directorio» → hoja/diálogo → «Guardar» → pastilla, sin perder síntomas ni foto.
5. **Detalle de la consulta (E, E1)**: el nombre abre el detalle del doctor y «Llamar» marca; una consulta vieja escrita a mano es
   texto con «Guardar en el directorio».
6. **Cita (D3, E2)**: igual en «Nueva cita»; elegir doctor no llena el lugar.
7. **Detalle del doctor (B)**: «Próximas citas» y «Consultas con este doctor» con «Mateo», «Sofía» y «Tuya».
8. **F**: con consultas escritas «Dr Pérez» (3) y «Dr. Perez» (1) → dos filas; «Agregar» en «Dr Pérez», marcar «Ligar las 3
   consultas…» y guardar → salen en su detalle; agregar otro sin marcar → sus consultas siguen como texto.
9. **Quitar (B2)**: confirmar → las consultas conservan el nombre como texto, sin enlace.
10. **Roles**: un Cuidador ve la nota A3, «Llamar» y nada más; un Tutor ve todo; el teléfono del hijo no tiene la entrada; un Tutor
    no ve en el detalle del doctor una consulta propia privada de la dueña.
11. **Sin conexión** (app instalada, modo avión): la lista y el detalle se ven y «Llamar» abre el marcador; «Agregar» dice que
    necesita conexión.
