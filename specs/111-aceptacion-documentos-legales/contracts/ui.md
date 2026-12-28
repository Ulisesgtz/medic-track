# Contrato de pantallas

No hay mock. Todo sigue el sistema visual (spec 005): un solo botón sólido por pantalla, colores por token, claro y oscuro,
teléfono y web (≥ 900 px) por separado. **Los textos de las casillas son propuesta; los aprueba el dueño y los revisa el
abogado.** Se cambian con una versión nueva, sin publicar la app.

## 1. Las casillas (`AcceptanceFields`)

La misma pieza en los cuatro lugares: registro con correo, «Ya casi terminas», invitación y solicitud.

```text
Antes de crear tu cuenta

[ ] Leí y acepto los Términos y condiciones y el Aviso de privacidad.
[ ] Doy mi consentimiento expreso para que PediTrack guarde y use los datos de salud
    que yo registre, míos y de los menores a mi cargo, como explica el Aviso de privacidad.
[ ] Declaro que soy mayor de edad y que, si registro a un menor, tengo la facultad
    para hacerlo como su madre, padre o tutor.
```

- Van justo arriba del botón que crea la cuenta. Sin marcar siempre; sin «Marcar todo».
- Toda la fila marca la casilla (44 px de alto o más), menos los enlaces, que abren el documento.
- **Falta una**: al enviar, el foco va a la primera sin marcar y cada una dice «Marca esta casilla para continuar.», ligado a
  la casilla para lectores de pantalla. El botón no se deshabilita: explica qué falta.
- **Cargando**: el esqueleto de tres filas reserva el espacio, sin mover el botón (spec 110).
- **No cargó**: «No pudimos cargar los documentos.» y «Reintentar». No se puede crear la cuenta mientras tanto.
- **Cambió la versión al enviar**: aviso «Los documentos cambiaron mientras llenabas el formulario. Revísalos y acéptalos de
  nuevo.», casillas sin marcar, lo demás intacto. Si estaba en el código del correo, regresa al formulario.

## 2. Registro, «Ya casi terminas» e invitación

- **Registro web**: desaparece «Al crear la cuenta aceptas que los datos se guardan para tu uso personal. No se comparten con
  terceros.»
- **Junto al botón de Google**, en el registro y en «Iniciar sesión»: «Antes de crear tu cuenta con Google te pediremos
  aceptar los Términos y el Aviso de privacidad.», con los dos enlaces.
- **Invitación** («¿Cómo te llamas?»): las casillas van entre el apellido y «Continuar».

## 3. Los documentos

- **Ventana** (`LegalDocumentDialog`), desde las casillas y la solicitud: teléfono a pantalla completa; web, 760 px de ancho.
  Título, «Versión del 1 de febrero de 2027», texto con desplazamiento y «Cerrar». Escape cierra y el foco regresa al enlace.
- **Página** (`/terminos`, `/aviso-de-privacidad`), desde «Mi cuenta», «Iniciar sesión» o la dirección: el encabezado común
  con «← Mi cuenta» si hay sesión o «← Iniciar sesión» si no. Funciona sin cuenta.
- **Borrador**: arriba del texto, «Borrador para revisión legal: un abogado debe revisarlo antes de publicarse.»
- **Sin conexión y sin copia**: «Esta pantalla necesita conexión.», como las demás.

## 4. La solicitud (`AcceptanceRequest`)

Cubre toda la app con **fondo opaco**: no se ve nada de lo registrado. Sin tacha; Escape no la cierra. El foco empieza en el título y no sale de ahí.

```text
Actualizamos nuestros documentos          (cuenta que nunca aceptó: «Antes de seguir usando PediTrack»)
Para seguir usando PediTrack, revísalos y acéptalos.

Qué cambió                                (solo si ya había aceptado)
· Aviso de privacidad: <resumen>

[las tres casillas]

[ Aceptar y continuar ]                   ← único botón sólido

Tus recordatorios y el acceso de tu familia siguen funcionando.

¿No quieres aceptar?
Descargar mis datos · Eliminar mi cuenta · Cerrar sesión

Tu suscripción                            (solo con una suscripción que se renueva)
Vigente hasta 15 oct 2027. Se renovará el 15 oct 2027.
Cancelar renovación
Eliminar tu cuenta también la cancela.
```

- Web: tarjeta de 600 px centrada. Teléfono: pantalla completa, con el botón fijo abajo.
- **Error al guardar**: «No pudimos guardar tu aceptación. Revisa tu conexión e inténtalo de nuevo.»; las casillas siguen
  marcadas.
- **«Tu suscripción»** usa lo que ya existe en «Planes» (spec 045), con los mismos textos, ventana y errores:
  - **Quién la ve**: la cuenta con plan propio pagado cuya suscripción está activa o en días de gracia, la misma regla de
    «Planes». Con plan gratis, plan de la familia o plan dado a mano no aparece nada, ni se consulta si el plan no es propio.
  - **Botón**: «Cancelar renovación», como enlace subrayado, igual que en «Planes»; el único sólido sigue siendo «Aceptar y
    continuar».
  - **Confirmación**: la misma ventana, «¿Cancelar la renovación?», con «Cancelar renovación» y «Volver». Escape cierra esa
    ventana, no la solicitud, y el foco regresa al botón.
  - **Cancelando**: los botones se deshabilitan y dice «Cancelando…».
  - **Error**: «No se pudo cancelar la renovación. No se cambió nada. Inténtalo de nuevo.», dentro de la ventana.
  - **Cancelada**: el botón se cambia por «No se renovará; tu plan sigue hasta 15 oct 2027», que recibe el foco y se anuncia.
    La solicitud y las casillas siguen como estaban.
  - **Mientras se consulta**: un esqueleto al final de la solicitud, para no mover lo demás. **Si no se pudo consultar**: «No
    pudimos revisar tu suscripción.», «Reintentar» y «También puedes cancelarla en Mercado Pago.»
- «Eliminar mi cuenta» lleva a `/cuenta/eliminar`, donde la solicitud no aparece; al salir de ahí, vuelve.
- **Orden**: cuenta en pausa → solicitud → «Antes de empezar» → guía de primer uso. Nunca dos a la vez.
- Sin conexión no aparece; llega sola al volver la señal.

## 5. Aviso de un cambio menor (`UpdatedNotice`)

En el inicio, arriba de «Tu día»: «Actualizamos el Aviso de privacidad: <resumen>», «Leer» y «Cerrar». No tapa nada y no
vuelve después de cerrarlo.

## 6. «Mi cuenta» (`LegalCard`)

Entre la descarga y «Eliminar mi cuenta»:

```text
Términos y privacidad
Los aceptaste el 3 de febrero de 2027.
Términos y condiciones ›
Aviso de privacidad ›
Para retirar tu consentimiento, elimina tu cuenta o escríbenos a privacidad@pedi-track.com.
```
