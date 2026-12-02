# Contrato: `cmd/migrate`

Se corre desde `backend/`: `go run ./cmd/migrate <subcomando> [opciones]`. Lee `DATABASE_URL` y nada más. **Nunca imprime la cadena de conexión.**

## `status`

Solo lee. No crea `schema_migrations` ni cambia nada.

```text
$ go run ./cmd/migrate status
0001_initial                 reconocida (ya estaba)   2026-12-03 10:15
…
0043_photo_objects           reconocida (ya estaba)   2026-12-03 10:15
0044_algo                    aplicada                 2026-12-03 10:15
0045_otra                    pendiente
0046_borrar_columna          pendiente · MANUAL
3 de 46 pendientes
```

**Casos especiales**:
- **Base sin registro, con las tablas de la aplicación y la línea base completa**: después de la lista dice «Al arrancar, el API reconocerá la 0001–0043 sin ejecutarlas y aplicará N».
- **Base sin registro y con la línea base incompleta**: dice «No se reconocería: falta lo de la 0029 (tabla child_device_links)» y termina con código 1.
- **Huella distinta**: marca la migración «CAMBIÓ (huella distinta)» y termina con código 1.
- **Versión en el registro que no está en los archivos**: la marca «más nueva que este código».

**Códigos de salida**: 0 si todo está en orden (haya pendientes o no); 1 si se reconoce un problema (línea base incompleta o huella distinta); 2 si hay un error de uso o de conexión.

## `apply [--include-manual]`

Mismas garantías que el arranque del API (`startup.md`): candado, una transacción por migración, registro y reconocimiento de la línea base.

- Sin `--include-manual`, se detiene **antes** de la primera manual pendiente. Dice cuál es y termina con código 1. Lo anterior a ella ya quedó aplicado.
- Con `--include-manual`, aplica también las manuales, en orden.
- Imprime una línea por migración aplicada (`aplicada 0044_algo (120 ms)`) y al final `al día (46)`.
- **Códigos de salida**: 0 si queda al día, 1 si una migración falla o queda una manual pendiente, 2 si hay un error de uso o de conexión.

Lo usan el CI (los dos pasos «Apply migrations»), `scripts/e2e-local.sh` y el dueño.
