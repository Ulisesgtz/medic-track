# Tareas: avisos e índices

- [ ] T001 Prueba de equivalencia en `internal/reminder`: dueña, tutor, cuidador, hijo de la familia (el suyo y otro), persona que
  salió, cuenta en borrado, hijo oculto, silenciado, sin aparato, consulta y cita propias con y sin permiso, suplemento personal.
  Compara los pares de la consulta anterior y la nueva.
- [ ] T002 Fragmento compartido de destinatarios y las tres consultas (`repository.go`, `supplement.go`, `appointment.go`).
- [ ] T003 Prueba de dos reclamos a la vez: ningún par repetido (si no existe ya).
- [ ] T004 Migración `0051` con los dos índices.
- [ ] T005 Prueba con `EXPLAIN`: las tres consultas no recorren `accounts` entera; la lista de rutinas por hijo y por cuenta usa los índices.
- [ ] T006 `backend/MAP.md` y `FEATURES.md`; `crapper` y `dryer`; `mutator` una vez al final.
- [ ] T007 Medición con 5 000 y 200 mil cuentas, antes y después, anotada en `spec.md` (sesión principal).
