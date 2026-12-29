# Investigación: Aceptar los Términos y el Aviso de privacidad

Verificado contra `develop` en `50c12b3` (2026-12-28).

## R1. Quién es dueño de las versiones y del texto

- **Decisión**: el API lleva dentro el texto de cada versión (`internal/legal/texts/`) y lo sirve a la app.
- **Justificación**: el API (Railway) y la app (Cloudflare Pages) se publican por separado, y una app instalada puede tener
  días abierta. Si el texto viajara dentro de la app, alguien podría leer una versión y aceptar otra. Además conserva el
  texto de todas las versiones aceptadas (FR-016) sin depender del historial del repositorio.
- **Alternativas**: incluir `legal/*.md` en la app al compilar (el riesgo anterior); guardar los textos en la base (obliga a
  una herramienta para publicarlos y a cargarla en cada ambiente); leer `legal/` directo desde Go (el API se compila desde
  `backend/` y no ve esa carpeta).

## R2. Que la app y el sitio digan lo mismo

- **Decisión**: el dueño sigue editando `legal/*.md`, que es lo que publica el sitio. Una prueba del backend los compara con
  la última versión de `internal/legal/texts/` y falla si difieren, diciendo qué hacer: agregar una versión y marcar si es
  importante. Mientras la última sea borrador, basta con actualizar la copia.
- **Justificación**: cumple FR-012 y convierte «¿este cambio es importante?» (FR-021) en un paso que no se puede olvidar. Las
  pruebas del backend corren en todo PR, también en los que solo tocan documentos.
- **Detalles**: se compara y se sirve sin el título, el bloque de borrador ni la línea «Última actualización», igual que hace
  el sitio; se ignoran los fines de línea de Windows. El sitio toma la fecha de los Términos y del Aviso de `versions.json`
  en lugar de la fecha única de `estado.json`, para que las dos coincidan aunque solo cambie un documento.
- **Alternativa**: un comando que publique versiones. Se descarta por ahora: son dos pasos y pocas veces al año.

## R3. Qué es una versión y cuándo hay que volver a aceptar

- **Decisión**: cada texto (Términos, Aviso, casillas) tiene su lista de versiones en orden. El identificador es la fecha de
  publicación, como en «Antes de empezar», con sufijo (`-2`) si hay dos el mismo día. Cada una dice si es importante.
- **Regla**: basta haber aceptado, en una misma aceptación, una versión igual o posterior al último cambio importante de cada
  texto. Siempre se acepta el juego vigente completo.
- **Justificación**: es una lista de identificadores que bastan, sin comparar fechas; cubre varias versiones seguidas y los
  dos documentos cambiando a la vez. Un identificador que ya no está en la lista (un borrador) no basta: al publicar los
  textos finales, las cuentas de prueba tendrán que aceptar de nuevo.

## R4. Dónde se exige la aceptación pendiente

- **Decisión**: una guarda en el servidor para todas las rutas con sesión, después de la de cuentas en pausa, que responde
  409 `legal_acceptance_pending` sin escribir en `error_logs`. Lista cerrada de rutas que sí funcionan:

| Ruta | Para qué |
|---|---|
| `GET /accounts/me` | Saber qué falta aceptar |
| `POST /accounts/{id}/legal-acceptance` | Aceptar |
| `POST /accounts/{id}/data-export` | Descargar sus datos |
| `GET` y `POST /accounts/{id}/deletion`, `POST …/deletion/cancel` | Eliminar la cuenta y arrepentirse |
| `GET /accounts/{id}/subscription` | Saber si hay una suscripción que cancelar (R13) |
| `POST /accounts/{id}/subscription/cancel` | Cancelar la renovación (R13) |
| `POST /accounts/{id}/reminder-devices/remove` | Cerrar sesión (R6) |

- **Justificación**: la opción A es «no se usa la app hasta aceptar»; si solo lo hiciera la pantalla, una app vieja o abierta
  seguiría leyendo datos de salud. Es el mismo patrón de `RequireNotPending` (spec 070).
- **Lo que sigue funcionando sale gratis**: el botón «Tomada», `/toma`, el teléfono del hijo y la vista del médico están
  fuera del grupo con sesión, y el envío de recordatorios no pasa por rutas. Las demás personas de la familia tienen su
  propia sesión. No hay que programar excepciones; sí probarlo.
- Una sesión **sin cuenta** pasa sin revisión: es quien está por crearla.
- `POST /family/children-export` (un Tutor descarga los hijos de una cuenta en eliminación) queda fuera de la lista: no son
  sus datos y aceptar toma segundos.

## R5. Cómo aparece la solicitud sin perder lo escrito

- **Decisión**: una ventana a pantalla completa **encima** de las rutas, que siguen montadas pero inertes. Aparece cuando
  `/accounts/me` dice que está pendiente o cuando cualquier petición recibe el 409. Al aceptar se vuelven a pedir los datos.
- **Justificación**: si la solicitud reemplazara las rutas, como la pantalla de cuenta en pausa, se borraría una consulta a
  medio escribir cuando se publica una versión.
- **No aparece en**: `/terminos`, `/aviso-de-privacidad`, `/cuenta/eliminar`, registro e inicio de sesión, `/toma`, `/hijo` y
  `/medico`; ni sin conexión, donde se ve lo guardado.
- **Cuidado**: como `PausedAccountGate`, solo lee la cuenta que ya está en memoria. Si la pidiera por su lado, durante el
  registro recibiría un 404 que pisaría la cuenta recién creada.

## R6. Cerrar sesión con la aceptación pendiente

- **Hallazgo**: `useLogout` da de baja los recordatorios de ese dispositivo antes de salir y, si falla, no insiste. Con la
  guarda puesta, esa baja recibiría 409 y el teléfono podría seguir mostrando avisos de quien ya salió. En una cuenta en pausa
  no importa, porque no manda avisos; aquí sí los manda.
- **Decisión**: la ruta de baja va en la lista (R4).

## R7. El registro cuando algo cambia o falla

- **Las casillas se validan en el formulario**, antes de llamar al proveedor de inicio de sesión: si falta una, no se crea
  ningún usuario (FR-008).
- **`POST /accounts`** revisa la aceptación después de comprobar si la sesión ya tiene cuenta (un reintento sigue siendo un
  éxito) y antes de consultar el correo. La guarda en la misma transacción que la cuenta y los hijos.
- **Cuenta anterior al inicio de sesión que se vincula por correo**: si la petición trae una aceptación válida, se guarda, y
  no se le vuelve a pedir.
- **Hallazgo**: en el registro con correo, la cuenta se crea después de confirmar el código. Si entonces el servidor dice que
  la versión cambió, la persona se queda en la pantalla del código, donde no hay casillas. **Decisión**: con ese error se
  regresa al formulario, con lo escrito, las casillas sin marcar y el aviso; el envío siguiente ya no repite el alta del
  usuario (`sessionReady`). Al implementar hay que comprobar también qué pasa con otros errores en ese paso; si están mal, se
  anota aparte.
- **App vieja**: muestra tal cual el mensaje que manda el servidor, así que ese mensaje va en español y pide actualizar.

## R8. Mostrar el texto

- **Decisión**: `marked`, la versión que ya usa el sitio, solo para analizar; la app pinta elementos de React. Se carga al
  abrir un documento.
- **Justificación**: no se inserta HTML recibido por la red y el código no pesa en el arranque. Las tablas del Aviso se pintan
  como lista, igual que en el sitio, porque no caben en un teléfono.
- **Rutas iguales a las del sitio** (`/terminos`, `/aviso-de-privacidad`): los enlaces dentro de los documentos sirven en los
  dos lados.
- **Sin conexión**: los textos son públicos y se agregan a lo que la app instalada conserva; se puede releer lo ya abierto.
- **Alternativa**: un analizador propio. Se descarta: los documentos usan listas, tablas, negritas y enlaces anidados.

## R9. La evidencia al borrar la cuenta (sin decidir)

Lo que tendría que cambiar según la respuesta del abogado, a partir de la conducta provisional (se borra):

| Respuesta | Cambio | ¿Rehacer algo? |
|---|---|---|
| A. Se borra | Ninguno; deja de ser provisional | No |
| B. Se conserva lo mínimo por un plazo | Tabla sin llave a la cuenta que se llena antes de borrar, limpieza al vencer el plazo, y textos en el Aviso §7 y en «Eliminar mi cuenta» | No: solo se agrega |
| C. Se conserva sin identificar | Como B, sin el dato que identifica | No |

`account_deletions` ya sobrevive al borrado con el identificador interno y las fechas, sin nombre ni correo; sería el modelo
a seguir. Qué dato identificaría a la persona en B lo define el abogado: el identificador interno solo no dice quién era.

## R10. Borradores y producción

- **Decisión**: `versions.json` marca cada versión como borrador o final. Si la vigente es borrador, el API solo arranca en
  una computadora de desarrollo (sin `FRONTEND_ORIGIN` o en `localhost`, la misma regla de Swagger) o con
  `LEGAL_ALLOW_DRAFTS=true`.
- **Justificación**: lo seguro es lo que pasa si alguien olvida configurar. Producción no arranca y sigue la versión anterior;
  las pruebas de CI y las locales no necesitan nada nuevo.
- **Una versión final** exige, con prueba: sin texto entre corchetes, su huella anotada y `reviewedByLawyer: true`.
- **Alternativa**: una variable que marque producción. Se descarta: olvidarla permitiría pedir la aceptación de un borrador.

## R11. El aviso de un cambio que no es importante

- **Decisión**: se muestra en el inicio, se cierra una vez y queda guardado en la cuenta, no en el dispositivo.
- **Justificación**: FR-025 pide mostrarlo una vez; guardado en el teléfono volvería a salir en la computadora. Es el mismo
  criterio de la guía de primer uso (spec 071).

## R12. Qué pasa con las pruebas actuales

- Las pruebas del backend que crean cuentas con `INSERT` no cambian: la guarda solo se registra si el router recibe el paquete
  `legal`, igual que la de cuentas en pausa. Las que llaman `POST /accounts` agregan la aceptación con un ayudante común.
- En las E2E basta con tocar `helpers.ts`: `fillSignup` marca las casillas y `seedAccount` manda la aceptación vigente.
  Para la Historia 3, un ayudante borra la aceptación en la base de pruebas, como ya se hace para cambiar el plan de una cuenta.

## R13. Cancelar la suscripción desde la solicitud

- **Decisión** (pedida por el dueño): botón en la solicitud, con el flujo que ya existe en «Planes». El botón y su ventana, que
  hoy están dentro de `PlanActions.tsx`, se sacan a `CancelRenewal.tsx` y los usan las dos pantallas; «Planes» no cambia.
- **Justificación**: los Términos §5 dicen «desde la app o desde Mercado Pago». Con la guarda puesta, quien no acepta no podría
  hacerlo desde la app y se le seguiría cobrando.
- **Quién la ve**: suscripción `active` o `grace`, los dos estados en que «Planes» ofrece cancelar. En los dos la cuenta es
  `paid`, así que con `free` ni se consulta: no hay una petición de más para la mayoría.
- **Solo se abren leer y cancelar**. Contratar sigue bloqueado: sería usar la app sin aceptar.
- **Hallazgo**: donde el cobro no está configurado, las rutas de suscripción no se registran y el 404 no trae JSON; hoy eso hace
  fallar `call` en `plans/api.ts` con un error sin clasificar. «Planes» lo tolera (muestra «Pronto»), pero la solicitud pediría
  reintentar sin sentido. Ahí un 404 debe contar como «no hay suscripción».
- **Dos ventanas a la vez**: mientras la confirmación está abierta, la solicitud suelta el teclado; si no, las dos se pelearían
  por el foco.
