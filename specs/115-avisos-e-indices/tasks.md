# Tareas: avisos e índices

- [x] T001 Prueba de equivalencia en `internal/reminder`: dueña, tutor, cuidador, hijo de la familia (el suyo y otro), persona que
  salió, cuenta en borrado, hijo oculto, silenciado, sin aparato, consulta y cita propias con y sin permiso, suplemento personal.
  Compara los pares de la consulta anterior y la nueva.
- [x] T002 Fragmento compartido de destinatarios y las tres consultas (`repository.go`, `supplement.go`, `appointment.go`).
- [x] T003 Prueba de dos reclamos a la vez: ningún par repetido (si no existe ya). Ya existían las tres: `people_test.go`, `supplement_test.go` y `appointment_test.go`.
- [x] T004 Migración `0051` con los dos índices.
- [x] T005 Prueba con `EXPLAIN`: las tres consultas no recorren `accounts` entera; la lista de rutinas por hijo y por cuenta usa los índices.
- [x] T006 `backend/MAP.md` y `FEATURES.md`; `crapper` y `dryer`; `mutator` una vez al final.
- [x] T007 Medición con 5 000 y 200 mil cuentas, antes y después, anotada en `spec.md` (sesión principal).
