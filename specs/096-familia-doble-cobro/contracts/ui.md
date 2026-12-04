# Contrato de interfaz: spec 096

Pantalla: la invitación (`/familia/invitacion#<ficha>`, `InvitationPage`). El contenido es el mismo en los dos diseños dentro de la tarjeta existente (research R6). Textos en `features/family/acceptText.ts` (borradores; la prueba de redacción vigila las palabras prohibidas).

## A. Antes de aceptar — renovación activa (FR-001)

Aviso neutral (tono informativo, no de error), arriba de «Aceptar»:

> **Tu plan propio sigue activo.** Se renueva el 12 mar 2027 y se cobra como siempre. La familia de Ana ya incluye el plan completo para ti. Después de aceptar puedes cancelar tu renovación.

## A2. Antes de aceptar — plan dado a mano (FR-007)

> La familia de Ana incluye el plan completo para ti.

## B. Antes de aceptar — dueña con invitados (FR-009)

Sin botón «Aceptar». Aviso:

> **Antes de unirte a otra familia**, quita a las personas de tu familia y cancela tus invitaciones pendientes. Así nadie pierde el acceso sin saberlo.

Enlace: «Ir a Familia» (`/familia`). Si se recibe el 409 `owner_has_guests` al aceptar (otra pestaña), se muestra este mismo aviso.

## C. Después de aceptar — renovación activa (FR-003)

En la misma tarjeta, en lugar de navegar:

> **Ya eres parte de la familia de Ana.**
> Tu plan propio se renueva el 12 mar 2027. Si cancelas la renovación, lo conservas hasta esa fecha y no se vuelve a cobrar. No hay reembolso de lo ya pagado.

Botones: «Cancelar mi renovación» (sólido, abre el `ConfirmDialog` de Planes: «¿Cancelar la renovación?») y «Ahora no» (secundario, con el foco inicial). Tras cancelar: «Listo: tu renovación quedó cancelada. Conservas tu plan hasta el 12 mar 2027.» y «Continuar». Error al cancelar: el texto de Planes («No se pudo cancelar la renovación. No se cambió nada. Inténtalo de nuevo.») y la nota «También puedes hacerlo después en Planes.» «Continuar» / «Ahora no» navegan a donde se navega hoy.

## Palabras prohibidas (prueba de redacción)

«pagas de más», «doble cobro», «desperdici», «ahorra», «aprovecha», «no pierdas», signos «¡» y «!».
