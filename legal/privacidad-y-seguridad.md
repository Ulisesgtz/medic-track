# Privacidad y seguridad en PediTrack

> **BORRADOR — 2026-12-28.** Texto para la página pública «Privacidad y seguridad». Explica en lenguaje simple lo que el
> Aviso de privacidad dice en términos legales. Debe revisarlo un abogado antes de publicarse. Lo que va entre
> corchetes `[ ]` lo completa el dueño.

PediTrack guarda información de la salud de tu familia. Por eso la tratamos con el mismo cuidado con que tú la
guardarías: solo la usamos para que la app funcione, nunca la vendemos y siempre puedes llevártela o borrarla.

## Lo que sí hacemos

- **Usamos tus datos solo para que la app funcione**: mostrarte tus consultas, tus tomas, tus avisos y lo que compartes con
  tu familia.
- **La receta se lee en tu teléfono.** Cuando tomas la foto de una receta, de la cartilla o de una caja de medicina, el
  texto se lee en tu propio teléfono. La foto solo se guarda en tu cuenta para que la vuelvas a ver.
- **Tus documentos y estudios se guardan, no se leen.** Análisis, radiografías o pólizas quedan como los subiste: PediTrack no
  extrae nada de ellos ni abre por su cuenta las ligas que agregas.
- **Tú eliges qué dicen los avisos.** Mientras no elijas otra cosa, no nombran el medicamento ni a tu hijo. Si los pides con
  detalle, esos nombres (y en una cita, el doctor y tu nota) pueden verse en la pantalla de tu teléfono.
- **Tú decides quién ve qué.** Ven la información de tus hijos las personas que tú invitas a tu familia, con el permiso que
  les das (Tutor o Cuidador), y quien reciba una liga para el médico que tú crees, solo lo que elegiste y hasta que venza o la
  cortes. Tus propias consultas son privadas hasta que tú decidas compartirlas.
- **Puedes darle al médico una liga de solo lectura.** Eliges qué secciones ve y por cuánto tiempo (24 horas, 7 o 30 días), y la
  cortas cuando quieras. No incluye fotos ni documentos. La liga no se guarda en nuestros servidores, solo una huella de ella, y no se publica en buscadores.
- **Puedes llevarte lo que registraste.** En «Mi cuenta» lo descargas en un archivo, con sus fotos y documentos, cuando quieras y
  en cualquier plan. Los datos de tu perfil, tu suscripción y tu familia nos los puedes pedir por correo.
- **Puedes borrar tu cuenta.** Al pedirlo, tu cuenta queda en pausa 30 días (por si cambias de opinión) y después se
  borra por completo. Solo queda una constancia con un identificador interno y las fechas, sin tu nombre, tu correo ni datos de salud.

## Lo que nunca hacemos

- **No vendemos ni rentamos tus datos**, a nadie.
- **No mostramos anuncios** ni usamos tu información para publicidad.
- **No mandamos tus recetas a servicios de inteligencia artificial para leerlas.**
- **No interpretamos tu información**: PediTrack no diagnostica ni da consejos médicos. Registra y te recuerda; no
  sustituye a tu médico.
- **No guardamos tu contraseña.** El inicio de sesión lo maneja un proveedor especializado ([Clerk](https://clerk.com)).
- **No vemos tu tarjeta.** El pago del plan completo se hace en la página de Mercado Pago, que solo recibe de nosotros el correo de
  tu cuenta y un identificador interno.
- **No te seguimos en el sitio.** El sitio público (pedi-track.com) solo usa estadísticas de visitas agregadas que calcula
  Cloudflare en su servidor, sin cookies ni identificarte. La app vive en app.pedi-track.com.

## Cómo protegemos tu información

- **Conexión cifrada.** Entre tu teléfono y nuestros servidores (HTTPS).
- **Cada petición se revisa**: el servidor comprueba en cada momento quién eres y qué puedes ver; si alguien deja la
  familia, pierde el acceso al instante.
- **Los textos de salud no viajan en las direcciones de las páginas.** Tampoco quedan en nuestros registros técnicos de errores.
- **Fotos y archivos cifrados**: se cifran antes de guardarse. [Publicar cuando el almacenamiento cifrado esté activo en
  producción; ver `RESPALDOS.md`, «Las fotos».]
- **Respaldos cifrados**: las copias de seguridad de la base de datos se cifran antes de guardarse. [Activar cuando el
  servicio de respaldos esté en marcha; ver `RESPALDOS.md`.]
- **En tu teléfono**: si instalas la app, puede guardar una copia de lo último que viste para abrirla sin conexión. Esa
  copia no incluye fotos ni archivos, caduca a los 7 días y se borra al cerrar sesión.
- **Límites contra abusos**: el servicio limita las peticiones repetidas para evitar ataques.

## Quién nos ayuda a dar el servicio

Usamos proveedores que procesan la información solo para dar el servicio, bajo nuestras instrucciones:

| Proveedor | Para qué |
|---|---|
| Clerk | Inicio de sesión y cuentas |
| Railway | Servidores y base de datos |
| Cloudflare | Publicar la app, dominio, correo del dominio, protección contra robots al registrarte [, fotos y archivos cifrados] [y respaldos] |
| Mercado Pago | Cobro del plan completo |
| Resend | Correos de invitación a la familia y de eliminación de la cuenta |
| Servicios de notificaciones de Apple, Google y Mozilla | Entregar los recordatorios a tu teléfono o navegador |
| [Better Stack] | [Vigilar que el servicio esté disponible; no recibe datos de salud] |

La app también descarga desde Google Fonts su tipo de letra y desde jsDelivr el programa que lee las fotos. Esos servicios reciben tu
dirección IP, como en cualquier descarga, pero nunca la foto ni lo que registras. Si eliges entrar con Google, Google confirma tu
identidad.

Algunos de estos servidores están fuera de México. El detalle legal está en el [Aviso de privacidad](/aviso-de-privacidad).

## Tus derechos

Puedes **acceder, corregir, cancelar u oponerte** al uso de tus datos (derechos ARCO), y retirar tu consentimiento.
Gran parte lo haces tú mismo desde la app (editar, descargar, borrar). Para todo lo demás escríbenos a
**privacidad@pedi-track.com**.

¿Dudas? Escríbenos a **privacidad@pedi-track.com**.
