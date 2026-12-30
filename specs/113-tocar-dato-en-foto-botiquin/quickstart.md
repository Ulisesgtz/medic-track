# Quickstart: validar la lectura por zonas (spec 113)

## Requisitos

- `frontend/` con sus dependencias y el backend local con su base (`backend/.env.local`).
- Internet la primera vez: el lector baja su motor y el idioma. La foto no se envía.
- Para el paso 1, de 5 a 10 fotos del dueño en `fotos-cajas/` (ignorada por git).

## 1. Compuerta: medir con cajas reales (antes de la pantalla)

```powershell
node scripts/medir-lectura-cajas.mjs
```

Resultado esperado: una tabla por caja con la forma actual y la nueva para nombre, concentración y caducidad, y los totales.
**Se sigue solo si** el nombre sale correcto en al menos 7 de cada 10 y en más cajas que hoy (SC-001). Si no, se detiene el
trabajo y decide el dueño.

## 2. Pruebas automáticas

```powershell
cd frontend; npx vitest run src/features/medicineCabinet src/features/consultations src/features/vaccinations; cd ..
```

Resultado esperado: pasan las del botiquín y, sin cambios en lo que comprueban, las de recetas y cartilla (FR-021).

```powershell
bash scripts/e2e-local.sh e2e/botiquin.spec.ts e2e/botiquin-foto.spec.ts
```

Resultado esperado: a 390 y 1280 px, con una imagen hecha para la prueba, se toca el nombre, se marca una zona, se salta la
caducidad y se guarda. axe no encuentra infracciones.

## 3. Recorrido a mano (iPhone y Android, en DEV)

1. Botiquín → Agregar → Tomar foto. Se abre la foto grande y **el formulario sigue vacío**.
2. Tocar el nombre, revisar y usarlo. Queda «Leído de tu foto» (SC-004: 3 toques o menos).
3. Marcar con el dedo un logotipo sin recuadro: se lee esa zona en menos de 3 s (SC-005).
4. Acercar con dos dedos, moverse, y tocar una palabra chica. Mover la foto no marca nada.
5. Marcar una parte sin texto: avisa y no propone nada.
6. Saltar la caducidad, volver al formulario y usar «Leer de la foto» en ese campo.
7. Escribir un nombre a mano y elegir otra foto: el nombre no cambia.
8. En web, registrar un medicamento completo solo con el teclado (SC-006).
9. Con la red abierta en las herramientas del navegador, comprobar que mientras se lee no sale ninguna petición con la foto ni con
   texto (SC-007).
10. Una receta en «Nueva consulta» se lee igual que antes.
