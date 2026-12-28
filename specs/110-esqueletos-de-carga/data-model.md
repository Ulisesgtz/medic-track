# Modelo de datos: esqueletos de carga

No hay datos nuevos, ni en el servidor ni guardados en el dispositivo. Solo el estado en memoria de `RevealRegion`:

| Dato | Qué guarda | Cuándo cambia |
|---|---|---|
| `settled` | secciones que ya respondieron | cuando una avisa; nunca se quita |
| `released` | si venció el reloj de 3 s (también deja de retener lo que está bajo una sección con `holdsBelow`) | al vencer; no vuelve atrás |

Estados de una sección: `esperando` → `mostrada`. No hay regreso. La región se descarta al salir de la pantalla o cambiar de hijo.
La regla completa está en [contracts/revelado.md](contracts/revelado.md).
