# Contrato: el arranque del API

En `cmd/api/main.go`, justo después de abrir el pool y **antes** de crear repositorios, procesos de fondo o el servidor:

```go
if err := migrate.Up(ctx, pool, migrations.FS, migrate.Options{LockTimeout: lockTimeoutFromEnv(), Log: log.Printf}); err != nil {
    migrate.ReportStartupFailure(ctx, pool, err) // fila job:startup si error_logs existe (tope 3 s)
    log.Printf("migraciones: %v", migrate.SafeMessage(err))
    os.Exit(1)
}
```

## Comportamiento

| Situación | Consola | `error_logs` | Resultado |
|---|---|---|---|
| Al día | `migraciones: al día (43)` | — | Arranca |
| Pendientes no manuales | `migraciones: aplicada 0044_x (85 ms)` por cada una, luego `al día (44)` | — | Arranca |
| DEV sin registro y línea base completa | `migraciones: reconocidas 0001–0043 (ya estaban)` y luego las pendientes | — | Arranca |
| Línea base incompleta | `migraciones: la base no coincide con la línea base: falta lo de la 0029 (tabla child_device_links)` | `la base no coincide con la línea base (0029)` | Sale con 1 |
| Una migración falla | `migraciones: falló la 0044_x: 42703 column "foo" does not exist` (código y mensaje de Postgres, sin `Detail` ni `Where`) | `no se aplicó la migración 0044_x` | Sale con 1; la base queda sin la 0044 |
| Manual pendiente | `migraciones: la 0046_y es manual; aplícala con go run ./cmd/migrate apply --include-manual` | `migración 0046_y es manual y está pendiente` | Sale con 1 |
| Huella distinta | `migraciones: la 0012_z cambió después de aplicarse (huella distinta); agrega una migración nueva en vez de editarla` | `la huella de la 0012 cambió` | Sale con 1 |
| La base es más nueva que el código | `migraciones: la base tiene la 0045, que este código no conoce (¿se desplegó una versión anterior?)` | — | Arranca |
| Otra copia migrando más de `MIGRATE_LOCK_TIMEOUT` (por omisión `2m`) | `migraciones: otra copia está migrando desde hace más de 2m0s` | `otra copia está migrando (tiempo agotado)` | Sale con 1 |

- Los mensajes **nunca** incluyen `DATABASE_URL`, el usuario, la contraseña, el servidor de la base ni valores de filas.
- Con la base al día, el arranque gasta solo una conexión, el candado y una lectura del registro, menos de 1 s (SC-005).
- Variable nueva opcional: `MIGRATE_LOCK_TIMEOUT` (duración de Go; un valor inválido es error de arranque).
