# Quickstart: validar los esqueletos (spec 110)

## Requisitos

`frontend/.env.local` y `backend/.env.local` como en las demás specs; puertos 8080 y 5173 libres.

## Pruebas automáticas

```powershell
cd frontend; npx vitest run src/shared/ui/skeleton src/features/consultations/ChildDetailPage.test.tsx; cd ..
```

```powershell
bash scripts/e2e-local.sh e2e/cargas.spec.ts --workers=1
```

Resultado esperado, a 390 y 1280 px, con el niño lleno y vacío: nada de lo ya mostrado se mueve, hay un solo aviso de carga y el
desplazamiento acumulado es de 0.1 o menos.

## Recorrido a mano

En DevTools → Red, elegir «3G lento».

1. Abrir la ficha de un hijo: se ve la forma completa, luego «Hoy», luego lo demás hacia abajo. Ningún «Cargando…».
2. Marcar una toma en cuanto aparece «Hoy»: el botón no se mueve.
3. Tocar «Documentos» en el índice mientras carga: al terminar, la pantalla está en Documentos.
4. Abrir la ficha de un hijo sin datos: no quedan huecos.
5. Bloquear la petición de documentos: lo demás aparece completo y Documentos dice que no se pudo cargar.
6. Repetir en web, en oscuro y con letra al 200 %.
7. Sin conexión, con la ficha abierta antes: se ven los datos sin esqueleto.
8. Con VoiceOver o TalkBack: se oye «Cargando la ficha» una vez.
