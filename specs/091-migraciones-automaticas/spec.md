# Especificación de Funcionalidad: Migraciones automáticas

**Rama de la Funcionalidad**: `feature/091-migraciones-automaticas`

**Creado**: 2026-12-02

**Estado**: Borrador

**Entrada**: Descripción del usuario: "Migraciones automáticas (BACKLOG «Lanzamiento a producción» › Código y «Despliegue» › «Proteger el orden migración → despliegue»). Hoy las migraciones de la base se aplican a mano en DEV antes de hacer merge, y el servicio se despliega solo al hacer merge; si se olvida, el servicio nuevo corre sin su migración (pasó con la 0029: un día entero de fallas, incluido el proceso de recordatorios, y solo se vio en el correo semanal). Para producción no puede depender de la memoria del dueño. Queremos: (1) que el servicio aplique las migraciones pendientes al arrancar, en orden, registrando cuáles ya se aplicaron (y reconociendo las que ya existen en DEV, aplicadas a mano sin registro), sin que dos copias que arrancan a la vez las apliquen dos veces; si una falla, el servicio no arranca y lo dice claro; (2) un aviso en el PR cuando agrega o cambia una migración (y una ya publicada no se edita: se agrega una nueva); (3) que las pruebas y las E2E usen el mismo mecanismo. Sin cambios visibles para los padres."

## Contexto

- Las migraciones son archivos numerados (`0001` … `0043` hoy) que cambian el esquema de la base. Cada una se escribió para correr **una sola vez**: casi todas crean tablas o insertan catálogos y fallan si se repiten.
- Hoy cada lugar las aplica por su cuenta: el dueño a mano en DEV (con un script o con `psql`), el CI con un ciclo propio y `scripts/e2e-local.sh` con otro. Nadie lleva la cuenta de cuáles ya se aplicaron en DEV: lo sabe el dueño.
- El servicio se despliega solo al hacer merge a `develop` (DEV) y a `master` (producción). Si la migración no se aplicó antes, el servicio nuevo arranca contra un esquema viejo y falla en cada petición que toca lo nuevo (caso de la `0029`, 23–24 oct 2026).
- Una migración (la `0032`) trae su propia transacción dentro del archivo.
- Producción todavía no existe: su base empezará vacía.

## Escenarios de Usuario y Pruebas *(obligatorio)*

Los «usuarios» de esta funcionalidad son el dueño (quien despliega y opera) y quien escribe una migración. Los padres no ven nada.

### Historia de Usuario 1 - El servicio se pone al día solo al desplegarse (Prioridad: P1)

El dueño hace merge de un PR que agrega la migración `0044`. El servicio nuevo, al arrancar, ve que a la base le falta la `0044`, la aplica, la anota como aplicada y empieza a atender. El dueño no tuvo que hacer nada antes del merge.

**Por qué esta prioridad**: es el problema que motiva todo: que el orden «migración → despliegue» no dependa de la memoria del dueño. Sin esto, producción repetiría el caso de la `0029`.

**Prueba Independiente**: con una base que tiene aplicadas `0001`…`0043`, arrancar el servicio con una `0044` nueva; la base queda con la `0044`, el registro la lista y el servicio responde. Arrancarlo otra vez no vuelve a aplicarla.

**Escenarios de Aceptación**:

1. **Dado** una base con todas las migraciones menos la última, **Cuando** arranca el servicio, **Entonces** aplica la última, la anota con su fecha y empieza a atender.
2. **Dado** una base al día, **Cuando** arranca el servicio, **Entonces** no aplica nada y arranca igual de rápido que hoy (no más de un segundo extra).
3. **Dado** una base vacía (producción el primer día, o una base de pruebas nueva), **Cuando** arranca el servicio, **Entonces** aplica todas las migraciones en orden y arranca.
4. **Dado** dos copias del servicio que arrancan al mismo tiempo contra la misma base con una migración pendiente, **Cuando** las dos intentan ponerse al día, **Entonces** la migración se aplica exactamente una vez y las dos arrancan.
5. **Dado** una migración que trae su propia transacción dentro del archivo (como la `0032`), **Cuando** se aplica, **Entonces** se aplica completa o no se aplica, y queda anotada solo si se aplicó.

---

### Historia de Usuario 2 - Si una migración falla, el servicio no arranca y lo dice (Prioridad: P1)

El dueño despliega una migración con un error. El servicio nuevo intenta aplicarla, falla, deja la base como estaba, escribe en la consola qué migración falló y por qué (el mensaje de la base, sin datos de nadie) y no arranca. La plataforma sigue sirviendo la versión anterior, que funciona con el esquema de antes.

**Por qué esta prioridad**: arrancar «a medias» es peor que no arrancar: es lo que pasó con la `0029`. Que no arranque hace que el problema se vea en minutos y no en el correo semanal.

**Prueba Independiente**: arrancar el servicio con una migración que falla a propósito; el proceso termina con error, la consola nombra la migración, la base no tiene ningún cambio de esa migración y el registro no la lista.

**Escenarios de Aceptación**:

1. **Dado** una migración pendiente que falla, **Cuando** arranca el servicio, **Entonces** la base queda exactamente como antes de esa migración, la migración no queda anotada y el servicio termina con error sin atender peticiones.
2. **Dado** ese fallo, **Cuando** el dueño revisa la consola del despliegue, **Entonces** ve el número y nombre de la migración y el error de la base, sin contraseñas, direcciones de la base ni datos de las familias.
3. **Dado** ese fallo, **Cuando** el registro de errores del servicio existe en la base, **Entonces** queda **una** fila con origen `job:startup` y un mensaje fijo que nombra la migración (sin el texto del error de la base, que puede traer valores).
4. **Dado** una migración que falló, **Cuando** el dueño corrige el archivo en un PR nuevo (aún no aplicada en ningún lado) y lo despliega, **Entonces** el servicio la aplica y arranca.

---

### Historia de Usuario 3 - DEV se adopta sin volver a correr lo que ya tiene (Prioridad: P1)

La base de DEV ya tiene `0001`…`0043`, aplicadas a mano, sin ningún registro. El primer despliegue con esta funcionalidad reconoce que esas migraciones ya están, las anota como aplicadas **sin correrlas** y desde ahí sigue normal.

**Por qué esta prioridad**: sin esto el primer despliegue intentaría crear tablas que ya existen y el servicio no arrancaría en DEV.

**Prueba Independiente**: con una copia de una base que tiene `0001`…`0043` y ningún registro, arrancar el servicio: el registro queda con las 43 marcadas como «ya estaban», ninguna se ejecutó y el servicio arranca.

**Escenarios de Aceptación**:

1. **Dado** una base con las tablas de la aplicación y sin registro de migraciones, **Cuando** arranca el servicio por primera vez con esta funcionalidad, **Entonces** anota como aplicadas las migraciones hasta la última que existía al adoptar esta funcionalidad (la «línea base», `0043`), marcadas como reconocidas y no ejecutadas, y aplica normalmente las posteriores.
2. **Dado** una base **sin** las tablas de la aplicación y sin registro, **Cuando** arranca el servicio, **Entonces** no reconoce nada y aplica todas desde la `0001` (producción, pruebas).
3. **Dado** una base que parece de la aplicación pero a la que le falta algo de la línea base (por ejemplo, la `0043` nunca se aplicó a mano), **Cuando** arranca el servicio, **Entonces** no la marca como aplicada a ciegas: no arranca y dice cuál falta y cómo aplicarla, para que el dueño decida.

---

### Historia de Usuario 4 - El PR avisa cuando trae una migración (Prioridad: P2)

Quien abre un PR que agrega un archivo de migración ve en las revisiones del PR un aviso de que el PR trae la `0044` y que se aplicará sola al desplegarse. Si el PR **cambia o borra** una migración que ya está en `develop`, la revisión falla: una migración publicada no se edita, se agrega una nueva.

**Por qué esta prioridad**: protege el registro (una migración editada después de aplicada dejaría DEV y producción distintos sin que nadie lo note) y hace visible en la revisión que el PR toca la base.

**Prueba Independiente**: abrir un PR que agrega una migración (aviso, revisión verde) y otro que edita una existente (revisión en rojo con el nombre del archivo).

**Escenarios de Aceptación**:

1. **Dado** un PR que agrega `backend/migrations/0044_x.sql`, **Cuando** corre el CI, **Entonces** una revisión lo señala con el nombre del archivo y pasa.
2. **Dado** un PR que modifica, renombra o borra una migración que ya existe en la rama base, **Cuando** corre el CI, **Entonces** esa revisión falla y dice qué archivo y que se debe agregar una migración nueva.
3. **Dado** un PR que agrega una migración con un número repetido o que no sigue al último (por ejemplo dos `0044`, o una `0046` sin `0045`), **Cuando** corre el CI, **Entonces** la revisión falla y lo dice.
4. **Dado** un PR que no toca migraciones, **Cuando** corre el CI, **Entonces** esa revisión pasa sin aviso.

---

### Historia de Usuario 5 - Pruebas, E2E y CI usan el mismo mecanismo (Prioridad: P2)

Las pruebas del servicio, las E2E del CI y `scripts/e2e-local.sh` dejan de tener cada uno su ciclo propio y preparan su base con el mismo mecanismo que usa el servicio al arrancar.

**Por qué esta prioridad**: si las pruebas aplican las migraciones de otra forma, un error del mecanismo de arranque (orden, transacción, registro) no se vería hasta DEV.

**Prueba Independiente**: borrar los ciclos propios; el CI y `scripts/e2e-local.sh` siguen pasando con una base nueva preparada por el mismo mecanismo.

**Escenarios de Aceptación**:

1. **Dado** una base nueva de E2E, **Cuando** se prepara para las pruebas, **Entonces** se usa el mismo mecanismo que en el arranque y el registro queda igual que en producción.
2. **Dado** el CI, **Cuando** corre, **Entonces** no hay ningún otro lugar del repositorio que aplique migraciones por su cuenta.

---

### Historia de Usuario 6 - El dueño puede ver y aplicar a mano (Prioridad: P3)

El dueño, desde su computadora y con la dirección de una base, puede ver qué migraciones están aplicadas, cuáles faltan y cuáles se reconocieron sin ejecutarse, y aplicar las pendientes sin desplegar (por ejemplo, antes del primer arranque en producción o para una migración marcada como manual).

**Por qué esta prioridad**: es la salida de emergencia y la forma de revisar el estado; el camino normal es el arranque.

**Prueba Independiente**: con una base con una migración pendiente, el comando de estado la lista como pendiente; el de aplicar la aplica; el de estado ya no la lista.

**Escenarios de Aceptación**:

1. **Dado** una base, **Cuando** el dueño pide el estado, **Entonces** ve cada migración con «aplicada el …», «reconocida (ya estaba)» o «pendiente», sin mostrar la dirección ni la contraseña de la base.
2. **Dado** migraciones pendientes, **Cuando** el dueño pide aplicarlas, **Entonces** se aplican igual que en el arranque (orden, transacción, registro, candado).

---

### Casos Límite

- **Dos copias arrancan a la vez** (la plataforma lanza la nueva antes de apagar la vieja, o hay más de una réplica): solo una aplica; la otra espera a que termine y luego ve la base al día. Si la espera pasa de un tope razonable (por ejemplo 2 minutos), no arranca y lo dice.
- **La versión anterior sigue corriendo mientras la nueva migra**: las migraciones deben poder convivir con el código anterior durante unos minutos (agregar antes que quitar). Es una regla para quien escribe migraciones; esta funcionalidad la documenta, no la impone.
- **Una migración larga o destructiva** (borrar una columna con datos, mudar millones de filas): se marca en el propio archivo como **manual**; el servicio no la aplica al arrancar: no arranca y dice que esa migración debe aplicarla el dueño con el comando, para que la haga en un momento elegido.
- **El registro dice que una migración está aplicada pero el archivo ya no existe o cambió** (alguien la editó): el servicio no arranca y lo dice; no intenta «arreglarlo».
- **La base tiene una migración más nueva que el código** (se volvió a desplegar una versión anterior): el servicio arranca (las migraciones agregan y no quitan) y lo anota una vez en la consola.
- **La base no responde al arrancar**: igual que hoy, el servicio no arranca; no se confunde con una migración fallida.
- **El registro de errores no existe todavía** (base vacía cuya primera migración falla): el error solo va a la consola.
- **Otros programas que abren la base** (el servicio de respaldos, los comandos de mantenimiento como el de fotos o el de cuentas): no aplican migraciones. Los que escriben en la base se niegan a correr si a la base le falta alguna migración que su código espera, y lo dicen; el de respaldos no depende del esquema y sigue igual.

## Requisitos *(obligatorio)*

### Requisitos Funcionales

- **FR-001**: Al arrancar, antes de atender cualquier petición o de iniciar sus procesos de fondo (recordatorios, cobros, depuración, correo semanal), el servicio DEBE aplicar en orden numérico todas las migraciones pendientes.
- **FR-002**: El sistema DEBE llevar en la propia base un registro de las migraciones aplicadas: número, nombre, una huella del contenido del archivo, fecha y si se ejecutó o solo se reconoció.
- **FR-003**: Cada migración DEBE aplicarse completa o no aplicarse; el registro de esa migración DEBE escribirse en el mismo paso, de modo que nunca quede anotada una migración que no se aplicó ni aplicada una que no quedó anotada. Esto incluye las migraciones que traen su propia transacción en el archivo.
- **FR-004**: Si dos o más copias del servicio arrancan a la vez, una migración DEBE aplicarse exactamente una vez; las demás copias esperan y continúan cuando la base queda al día, con un tope de espera tras el cual no arrancan y lo dicen.
- **FR-005**: Si una migración falla, el servicio NO DEBE arrancar: la base queda como antes de esa migración, el proceso termina con error, la consola nombra la migración y el error de la base, y —si el registro de errores existe— queda una sola fila `job:startup` con un mensaje fijo que nombra la migración. Ningún mensaje lleva la dirección, el usuario o la contraseña de la base ni datos de las familias.
- **FR-006**: En una base que tiene las tablas de la aplicación y no tiene registro, el sistema DEBE reconocer como aplicadas, sin ejecutarlas, las migraciones hasta la línea base (`0043`), **solo después de comprobar** que el esquema tiene lo que crean esas migraciones (al menos las tablas y columnas que agrega cada una); si falta algo, NO DEBE reconocerlas ni arrancar, y debe decir qué falta.
- **FR-007**: En una base sin las tablas de la aplicación, el sistema DEBE aplicar todas las migraciones desde la primera.
- **FR-008**: Una migración PUEDE marcarse en su propio archivo como manual; el servicio NO DEBE aplicarla al arrancar: si está pendiente, no arranca y dice que la aplique el dueño con el comando.
- **FR-009**: Si el registro tiene una migración cuya huella ya no coincide con el archivo, o que ya no existe entre los archivos, el servicio NO DEBE arrancar y debe decir cuál.
- **FR-010**: Si la base tiene migraciones más nuevas que las que conoce el código, el servicio DEBE arrancar y dejar una línea en la consola.
- **FR-011**: El dueño DEBE tener un comando para ver el estado de las migraciones de una base y otro para aplicar las pendientes (incluidas las manuales), con las mismas garantías que el arranque (FR-002 a FR-005) y sin mostrar la dirección ni la contraseña de la base.
- **FR-012**: Las pruebas del servicio, las E2E del CI y `scripts/e2e-local.sh` DEBEN preparar sus bases con el mismo mecanismo; no DEBE quedar en el repositorio otro lugar que aplique migraciones.
- **FR-013**: El CI DEBE tener una revisión que: señale (y pase) cuando un PR agrega migraciones; falle si un PR modifica, renombra o borra una migración que ya existe en la rama base; y falle si los números de las migraciones nuevas se repiten o dejan huecos.
- **FR-014**: Los comandos de mantenimiento que escriben en la base DEBEN negarse a correr si a la base le falta alguna migración que su código conoce, y decirlo; NO DEBEN aplicar migraciones. El servicio de respaldos no cambia.
- **FR-015**: La documentación (`DEPLOY.md`, `RESPALDOS.md` donde corresponda, `backend/CLAUDE.md`, `CLAUDE.md`) DEBE dejar de pedir «aplicar la migración en DEV antes del merge», explicar el nuevo flujo, la regla «agregar antes que quitar», cómo marcar una migración como manual y el comando del dueño; el `BACKLOG.md` DEBE marcar como hecha la entrada «Proteger el orden migración → despliegue».

### Entidades Clave

- **Migración**: un archivo numerado del repositorio con cambios de esquema; tiene número, nombre, contenido (y su huella) y si es manual.
- **Registro de migraciones**: lo que la base sabe de sí misma: qué migraciones tiene, cuándo y cómo llegaron (ejecutada o reconocida en la adopción).
- **Línea base**: la última migración que existía al adoptar esta funcionalidad (`0043`); solo sirve para reconocer bases ya existentes.

## Criterios de Éxito *(obligatorio)*

### Resultados Medibles

- **SC-001**: Hacer merge de un PR con una migración nueva deja DEV con esa migración aplicada y el servicio atendiendo, sin ningún paso manual del dueño, en el 100 % de los casos de prueba.
- **SC-002**: Un despliegue con una migración rota nunca deja al servicio nuevo atendiendo con el esquema viejo: el despliegue falla, la versión anterior sigue atendiendo y la causa se ve en la consola del despliegue en menos de 5 minutos.
- **SC-003**: El primer despliegue a DEV con esta funcionalidad no ejecuta ninguna de las 43 migraciones existentes y el servicio arranca.
- **SC-004**: Dos copias que arrancan a la vez nunca aplican una migración dos veces (prueba con arranques simultáneos repetida al menos 20 veces).
- **SC-005**: Arrancar el servicio con la base al día tarda como máximo un segundo más que hoy.
- **SC-006**: Un PR que edita una migración publicada no puede pasar el CI.
- **SC-007**: El documento de despliegue ya no contiene ningún paso «aplicar la migración en DEV antes del merge».

## Supuestos

- La herramienta concreta (una biblioteca conocida o un aplicador propio mínimo) se decide en el plan; la spec solo fija el comportamiento.
- Las migraciones siguen siendo archivos SQL numerados de cuatro dígitos en `backend/migrations/`, solo «hacia adelante» (sin migraciones de reversa): deshacer algo es una migración nueva.
- La plataforma de despliegue no da tráfico a un servicio que terminó con error al arrancar y conserva la versión anterior (Railway con su healthcheck en `/healthz`, spec 072). Si un despliegue falla, el dueño lo ve en la consola de la plataforma.
- La línea base es la `0043`. Cualquier migración que se agregue antes de desplegar esta funcionalidad se tendría que sumar a la línea base o aplicarse a mano en DEV como hasta hoy; se espera que esta funcionalidad se despliegue antes que la `0044`.
- Producción empieza con una base vacía, así que no necesita reconocimiento.
- Los datos de prueba de las E2E (`setAccountPlan`, semillas) siguen igual; solo cambia cómo se crea el esquema.
- No hay cambios para los padres ni en la API pública.
