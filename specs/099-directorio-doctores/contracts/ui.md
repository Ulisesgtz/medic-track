# Contrato de UI: Directorio de doctores

El mock manda (`referencia/Directorio de doctores PediTrack.dc.html`); este archivo fija rutas, textos y comportamiento. Todos los
textos viven en `features/doctors/doctorsText.ts` con su prueba de redacción (sin «mejor», «recomendado», «favorito», estrellas,
calificaciones ni juicios).

## Rutas

| Ruta | Estado del mock | Quién |
|---|---|---|
| `/doctores` | A, A2, A3, A4, A5 | dueña, Tutor, Cuidador |
| `/doctores/nuevo` | C, C2 | quien puede agregar; con `state.fromNames` (F) trae nombre y la casilla |
| `/doctores/desde-consultas` | F | quien puede agregar |
| `/doctores/:doctorId` | B, B2 | dueña, Tutor, Cuidador (sin acciones) |
| `/doctores/:doctorId/editar` | C3 | quien puede agregar |

Dentro de `RequireSession`, `PausedAccountGate` y `AppShell`. Nunca en el teléfono del hijo. Lo que se pasa de una pantalla a otra
(nombre de F, ids a ligar) va en el **estado del router**, nunca en la dirección.

## Textos fijos

- Encabezado de la lista: «Doctores» · «Los doctores de tu familia, guardados una vez» · «← Inicio».
- Vacío: «Aún no hay doctores. Guarda a los de tu familia una vez y elígelos al anotar consultas y citas.»
- Cuidador: «Puedes ver y llamar a los doctores. Agregar y editar es de la dueña y los Tutores.»
- Conteo: «1 doctor» / «N doctores». Enlace a F: «Agregar desde tus consultas · N nombres».
- Buscador (> 8): «Buscar por nombre o especialidad»; sin resultados: «No hay doctores con «x»» y «Busca por nombre o por
  especialidad, por ejemplo «Pediatra».».
- Detalle: «Teléfono · Consultorio», «Llamar», «Consultorio u hospital», «Dirección», «Abrir en Maps», «Nota», «Próximas citas»,
  «Consultas con este doctor», «Tuya» (consulta propia), «Editar», «Quitar del directorio»; sección vacía: una línea punteada
  neutral («Sin citas por venir con este doctor.» / «Aún no hay consultas ligadas a este doctor.»).
- Quitar: «¿Quitar a {nombre} del directorio?» y «Las {n} consultas y las {m} citas que ya tienen su nombre lo conservan tal como
  están. Solo que en ellas el nombre quedará como texto: ya no abrirá este detalle ni tendrá «Llamar». No se puede deshacer, pero
  puedes volver a agregarlo.» (con 0 consultas y 0 citas: «No se puede deshacer, pero puedes volver a agregarlo.»).
- Formulario: «Nombre del doctor · Obligatorio», «Especialidad (opcional)», «Teléfono», «Etiqueta (opcional)», «+ Agregar otro
  teléfono», «Son 2 teléfonos, el máximo.», «Consultorio u hospital (opcional)», «Dirección (opcional)», «Buscar «…» en Google
  Maps», «Liga de Maps (opcional)», «Nota (opcional)», «Cancelar», «Guardar»; errores «Escribe el nombre del doctor.»,
  «Revisa el teléfono.», «Revisa la liga de Maps.», «Es demasiado largo.». Casilla de F: «Ligar las {n} consultas con este nombre».
- Campo «Doctor» (consulta y cita): sin coincidencias «“{texto}” no está en tu directorio. Se guardará escrito así en esta
  consulta.» (en la cita: «… en esta cita.») y «Guardar en el directorio»; hoja/diálogo: «Guardar en el directorio», «Lo verá
  toda la familia. Lo demás lo puedes completar después en Doctores.», «Ahora no», «Guardar»; pastilla con «Cambiar».
- Inicio: fila «Doctores» con «N doctores guardados» (o «Guarda a los doctores de tu familia» sin ninguno).
- Sin conexión: «Agregar necesita conexión.» / «Guardar necesita conexión.»

## Comportamiento

- Orden y búsqueda: R7 de `research.md`, en el teléfono.
- «Llamar» de la fila marca el primer teléfono (`tel:` con solo dígitos y `+`); la fila y «Llamar» son dos destinos separados.
- Combobox: ARIA 1.2, flechas arriba/abajo, Enter elige la resaltada, Escape cierra; texto libre siempre aceptado; elegir llena
  `doctorName` con el nombre del doctor y `doctorId`; «Cambiar» vuelve al texto (borra `doctorId`, conserva el texto).
- «Guardar en el directorio» del formulario (D1b) no navega ni pierde lo capturado; del detalle de una consulta o cita (E1) manda
  `linkConsultationIds`/`linkAppointmentIds` con ese id.
- Ambos diseños con `useIsDesktop` (≥ 900 px web), nunca mezclados; E2E a 390 y 1280 px.
