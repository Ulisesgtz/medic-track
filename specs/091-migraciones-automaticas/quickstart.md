# Quickstart: comprobar las migraciones automáticas (spec 091)

Requisitos: Postgres local con `DATABASE_URL` en `backend/.env.local` y Go 1.27. Todos los comandos se corren desde `backend/`, salvo los que indican otra carpeta.

## 1. Pruebas del aplicador

```bash
go test ./internal/migrate/... -cover
```

Las pruebas crean y borran sus propias bases. Cubren:
- base vacía: se aplican las 43;
- DEV simulado: se reconocen sin ejecutarse;
- línea base incompleta;
- una migración que falla: la base queda igual y no se anota;
- 20 arranques simultáneos: cada migración se aplica una sola vez;
- huella cambiada;
- migración manual;
- la `0032`, que da el mismo esquema que con `psql -f`.

La cobertura debe ser mayor a 90 %.

## 2. Base nueva con el comando

```bash
createdb migrate_demo
DATABASE_URL=postgres://…/migrate_demo go run ./cmd/migrate apply    # aplicada 0001 … al día (43)
DATABASE_URL=postgres://…/migrate_demo go run ./cmd/migrate status   # 0 de 43 pendientes
DATABASE_URL=postgres://…/migrate_demo go run ./cmd/migrate apply    # al día (43), sin aplicar nada
```

## 3. El API se pone al día solo

1. Agrega en local una `0044_demo.sql` que haga `ALTER TABLE accounts ADD COLUMN demo int;` (no se sube).
2. Arranca el API contra `migrate_demo`. La consola dice `aplicada 0044_demo` y `al día (44)`, y `/healthz` responde 200.
3. Cambia la `0044_demo` para que falle (`ALTER TABLE no_existe …`), bórrala del registro (`DELETE FROM schema_migrations WHERE version=44`) y quita la columna. Arranca el API: la consola dice `falló la 0044_demo: 42P01 …`, el proceso sale con 1 y `error_logs` tiene `job:startup` / `no se aplicó la migración 0044_demo`.
4. Borra `0044_demo.sql`.

## 4. Antes del merge: ensayar DEV sin tocarlo

El dueño corre, con la URL **pública** de la base de DEV capturada sin que se vea (como en `RESPALDOS.md`):

```powershell
cd C:\Users\spink\wt084\backend
$s = Read-Host -AsSecureString 'DATABASE_URL'; $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
go run ./cmd/migrate status
```

- **Resultado esperado**: «Al arrancar, el API reconocerá la 0001–0043 sin ejecutarlas y aplicará 0». `status` no cambia nada.
- **Si dice «No se reconocería: falta …»**: no se hace el merge hasta revisar DEV.

## 5. Revisión del CI en local

```bash
cd .. && scripts/check-migrations.sh origin/develop    # sin cambios en migraciones: no imprime nada, código 0
```

Prueba de la revisión: en una rama de práctica, edita una línea de la `0031` y vuelve a correr el script. Debe dar código 1 con «ya está publicada».

## 6. E2E como en el CI

```bash
scripts/e2e-local.sh e2e/inicio.spec.ts    # la base peditrack_e2e la prepara cmd/migrate apply
```

## 7. Después del merge (DEV)

- En la consola del despliegue de Railway aparecen `migraciones: reconocidas 0001–0043 (ya estaban)` y `al día (43)`.
- `go run ./cmd/migrate status` contra DEV dice `0 de 43 pendientes`.
