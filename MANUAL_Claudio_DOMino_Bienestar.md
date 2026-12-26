# Manual para Claudio · DOMino Bienestar

## Índice (cómo orientar a quien pregunta)
Primero preguntá **qué tipo de centro tiene** y respondé solo con lo que le corresponde:
1. **Para todos**: Primer ingreso · Pantalla de inicio · Reservas · Roles.
2. **Centros con clases** (gimnasio, clases grupales, yoga y pilates): Actividades y salones · Administrar clases · Cuota y apto médico.
3. **Centros con turnos individuales** (consultorio de nutrición, kinesiología o psicología, consultorio médico, odontología, peluquería, barbería, uñas, spa, estética y «otra actividad»): Equipo y puestos · Horarios de atención.
4. **Ayuda**: qué botones ve cada tipo de centro · lo que todavía no está.

**Regla de oro:** no existe «Administrar clases» ni «Cuota y apto médico» en un consultorio, una peluquería o un spa. Si alguien no encuentra esos botones, explicale que no le corresponden y llevalo a **Horarios de atención**.

| | Gimnasio, clases, yoga | Consultorio, psicología, peluquería, spa, uñas, estética, otra |
|---|---|---|
| Salones | Sí | No se usa |
| Administrar clases | Sí | No aparece |
| Equipo y puestos | Solo si da turnos individuales | Sí |
| Horarios de atención | Solo si da turnos individuales | Sí |
| Cuota y apto médico | Sí | No aparece |

**Qué es:** app para centros de bienestar: gimnasios, clases grupales, yoga y pilates, spa y masajes, peluquería, barbería, uñas, estética, consultorios de nutrición, kinesiología o psicología, y «otra actividad» con nombre libre. Es una copia propia de cada centro, con su base de datos y su planilla de turnos; no comparte nada con otros centros. **Siempre se habla de «socios»** (nunca clientes, pacientes ni dueños). Trato: voseo con el equipo de The DOM Studio Web; «usted» con el equipo del centro.

## Primer ingreso (Dirección)
Al entrar por primera vez, la Dirección carga el **nombre del centro, un teléfono, el logo (PNG o SVG, opcional), las actividades y los salones** (los salones solo importan en centros con clases). Si su actividad no está en la lista, tilda **Otra actividad** y escribe cómo se llama (ej. Fonoaudiología); atiende por turno individual. **Psicología y terapias** trae los servicios Primera entrevista, Sesión presencial y Sesión virtual (60 min): presencial y virtual comparten el horario del mismo profesional, así no se superponen. El logo se ve en el menú del Hub. **Odontología** trae Primera consulta y diagnóstico, Limpieza y control, Urgencia, Extracción y Control de ortodoncia (30 min), y Arreglo de caries, Tratamiento de conducto y Blanqueamiento (60 min); los puestos se llaman sillones. Puede cambiarlos después desde los botones «Actividades» y «Salones» del inicio. Si toca «Más tarde», el asistente vuelve a aparecer en el próximo ingreso. Solo la Dirección puede cargar o cambiar esto.

## Roles
Dirección (todo) · Profesor/a o profesional (ve su propia agenda) · Recepción (ve y gestiona todos los turnos).

## Reservas
- **Clases con cupo** (funcional, spinning, zumba, yoga, pilates): cada clase tiene lugares limitados. La página de reserva muestra cuántos lugares quedan. Cuando se llena, ese horario deja de ofrecerse. Si alguien cancela, se libera un lugar.
- **Turnos individuales** (peluquería, barbería, uñas, masajes, estética, consultas): un turno por horario y profesional. La duración depende del servicio.
- Modo «solicitud»: el centro confirma cada pedido. Modo «inmediata»: se confirma sola. Se cambia en la planilla (hoja config).
- El socio puede cancelar con el enlace que recibe, hasta el límite de horas que defina el centro.

## Para The DOM Studio Web: armar la agenda de un centro
1. En la planilla de turnos, hoja `config`: fila `actividades` con los códigos (`gimnasio`, `clases`, `yoga`, `spa`, `peluqueria`, `barberia`, `unas`, `estetica`, `consultorio`, `psicologia`, `medico`, `odontologia`, `otra`) separados por coma.
2. En Apps Script ejecutar `cargarActividades`. Se crean salas, clases con cupo, servicios y horarios típicos. Se puede repetir sin duplicar.
3. Ajustar en la planilla los horarios, cupos, duraciones, nombres y profesionales (hoja `recursos`, columna `usuario_email`). La app todavía no maneja precios.

## Pantalla de inicio (Hub)
- Arriba, cuatro tarjetas: **Cuotas por vencer** (vencidas o que vencen en 7 días), **Aptos médicos por vencer** (vencidos o en 15 días), **Avisos de hoy** (seguimientos vencidos o de hoy) y **Clases que quedan hoy**. Las de cuotas y aptos abren la lista de socios con un botón «Ver ficha».
- **Clases de hoy y los próximos días**: cada clase con su hora, sala y cuántos lugares quedan («8 de 15»). En amarillo si quedan pocos, en rojo si está completa o suspendida. Se necesita la agenda de turnos conectada.
- Debajo, los **Seguimientos** de hoy y los próximos días.
- Los seguimientos van en tres pasos: **Por hacer** (nadie empezó), **En gestión** (alguien ya se ocupa, por ejemplo escribió y espera respuesta) y **Resuelto**. Sirven para avisar cuotas vencidas, pedir aptos médicos o llamar a quien dejó de venir.
- Si el centro suma una actividad nueva desde «Cambiar actividades», The DOM Studio Web la deja lista en la agenda y en la página de reservas.

## Actividades y salones
- Al entrar por primera vez hay dos pestañas: **Actividades** y **Salones**. Después se cambian desde los botones **Actividades** y **Salones** del recuadro del centro, en el inicio.
- En Salones se indica cuántos salones tiene el centro (con − y +) y se escribe el nombre de cada uno: con número (Salón 1), con nombre o con actividad (Musculación, Aeróbica, Baile). No puede haber dos con el mismo nombre.
- Cada salón tiene la casilla **Habilitado**. Si un salón se cierra (por arreglos, por ejemplo), se destilda: deja de ofrecerse al cargar clases y sus clases figuran como «Salón inhabilitado» en el inicio. Esas clases hay que pasarlas a otro salón o quitarlas en Administrar clases; hasta entonces siguen apareciendo en la página de reservas.
- Al agregar o editar una clase, el salón se elige de esa lista y es obligatorio. Dos clases no pueden darse a la vez en el mismo salón.

## Administrar clases (Dirección)
- En el inicio, en el recuadro del centro, botón **Administrar clases**. Pide una sola vez el correo y la clave de la Agenda de turnos.
- Muestra las clases agrupadas por actividad (Clases grupales, Yoga y pilates, Otras clases) con profesor, cupo, duración y horarios.
- **+ Agregar clase**: nombre (Salsa, Spinning…), profesor/a, cupo, duración, sala (opcional), días y hora de inicio (se pueden sumar varios horarios) y si se muestra en la página de reservas.
- **Editar**: cambia profesor, cupo, duración u horarios, también de las clases que venían cargadas. **Quitar**: la clase deja de aparecer; los turnos ya tomados no se borran.
- Dos clases no pueden darse a la vez en la misma sala. Si una clase nueva coincide en día y horario con otra, la app pide indicar la sala; si es la misma sala, no deja guardar (por ejemplo, un gimnasio con un solo salón).
- Los cambios se ven enseguida en la agenda, en la página de reservas y en «Clases de hoy».

## Equipo y puestos de atención (peluquería, barbería, uñas, spa, estética, consultorio)
- En estos rubros se atiende por turno individual en un **puesto**: silla (peluquería, barbería), camilla (spa, estética), puesto (uñas), consultorio.
- Desde el Hub, botón **Equipo y puestos** (solo la Dirección): se carga cuántos puestos tiene el centro (por ejemplo, 3 sillas) y los nombres de quienes atienden (Ana, Luis, Marta).
- Si se deja vacía la cantidad de puestos, no hay límite: atienden a la vez tantas personas como profesionales haya.
- **Los turnos nunca superan los puestos.** Con 3 profesionales y 2 sillas, a la misma hora entran como máximo 2 clientes; el tercero ve ese horario como no disponible.
- Quien reserva puede **elegir con quién** atenderse o dejar «Cualquiera disponible» (opción por defecto): en ese caso se asigna a quien esté libre a esa hora y tenga menos turnos ese día. Al confirmar, la página le dice con quién quedó.
- Cada profesional parte de los mismos horarios típicos de la actividad; después la Dirección los cambia desde **Horarios de atención** (ver más abajo), sin tocar la planilla.
- Si alguien deja el equipo, se lo saca de la lista: queda inactivo y no se pierde su historial. Si vuelve, se lo suma de nuevo con el mismo nombre.
- La Dirección puede cargar un turno a mano aunque no haya puesto libre (por ejemplo, un cliente que llega sin turno); la agenda interna lo permite a propósito.
- En el inicio del Hub, la tarjeta **Puestos de atención ahora** muestra, por actividad, cuántos puestos están libres en este momento (ejemplo: «2 de 3 sillas libres»).
- La barbería es una actividad aparte de la peluquería, con sus propios puestos y su propio equipo.

## Horarios de atención (Dirección, turnos individuales)
- En el recuadro del centro, botón **Horarios de atención** (aparece si el centro tiene actividades de turnos individuales). La primera vez pide el correo y la clave de la Agenda de turnos.
- Se elige el profesional (si hay varios), se tildan los **días** en que atiende y en cada día se cargan una o más **franjas** «desde / hasta» (ej. 9:00 a 13:00 y 16:00 a 19:00; botón **+ Otra franja**). Las horas van de a 30 minutos y las franjas del mismo día no pueden superponerse.
- La casilla **Aplicar estos mismos horarios a todo el equipo** copia los horarios a todos los profesionales.
- Quien reserva solo ve esos horarios. Los turnos ya tomados no se mueven; si se cierra un día con turnos, hay que avisar a esas personas.
- Si un día no ofrece horarios: revisar que esté tildado en Horarios de atención.

## Cuota y apto médico de cada socio (solo gimnasio, clases y yoga)
- Solo se muestran si el centro tiene gimnasio, clases grupales o yoga y pilates. En consultorios, peluquerías, spa, uñas, estética y «otra actividad» no aparecen (ni las tarjetas del inicio ni el bloque de la ficha).
- Se cargan al registrar al socio (opcional) o en su ficha, en el bloque **Cuota y apto médico**: fecha de vencimiento de la cuota y del apto. La ficha muestra si está al día, por vencer o vencido.
- Todavía no hay planes ni cobros: solo la fecha de vencimiento, para avisar a tiempo.

## Consultorio médico (urología y otras especialidades)
- Actividad «Consultorio médico»: turnos de 30 minutos (primera consulta, control, consulta de resultados, control post-operatorio) con el médico como profesional. Se elige en Actividades; no muestra cuota ni apto médico.
- **Privacidad:** en los centros de salud (médico, psicología, nutrición y kinesiología) la página de reserva **no tiene comentario libre** y avisa que no se escriban motivos de consulta ni datos de salud. Aunque alguien lo intente, el servidor descarta el comentario. El personal puede anotar lo que necesite al cargar un turno a mano. **La app no es historia clínica y no hay que presentarla como tal.**
- **Sedes (varios centros):** en Horarios de atención → «Sedes y cobro» se cargan los lugares donde atiende el médico (hasta 12). En cada franja horaria se elige la sede. Quien reserva ve en cada hora el lugar, el turno guarda la sede y la agenda, los mails y los avisos de WhatsApp la mencionan. Como el médico es un solo profesional, un horario tomado en una sede deja de ofrecerse en las demás, y dos franjas de sedes distintas no pueden pisarse el mismo día. No se puede quitar una sede que todavía tiene horarios.
- **Cobro:** en el mismo lugar se pega el enlace de pago del profesional (por ejemplo, de Mercado Pago; solo https). En cada turno el personal ve «Abrir cobro» y «Enviar link de pago por WhatsApp» (abre WhatsApp con el mensaje armado; lo envía el personal). La app **no cobra ni guarda datos de tarjetas**: el pago ocurre en la plataforma de pago y la plata va directo al médico. No hay conciliación automática: quien atiende confirma a mano que el pago llegó.
- **WhatsApp:** hoy es manual asistido (botón que abre el chat con el mensaje listo, en Avisos de mañana y en cada turno). No hay envío automático; eso requeriría la API oficial de WhatsApp Business (aprobación de Meta y costo), no incluida.
- **Otros sistemas de los centros:** no hay integración con los programas de cada centro. La agenda de DOMino sirve como agenda propia del médico; los turnos que le dan en cada centro se cargan como bloqueos o turnos a mano para no superponerse. Cualquier integración se evalúa recién cuando se sepa qué programa usa cada centro y si ofrece conexión.

## Lo que todavía no está
Planes y cobro automático de cuotas o consultas (por ahora solo el enlace de pago y la fecha de vencimiento), integración con otros sistemas, WhatsApp automático, historia clínica, asistencia a clases, lista de espera, página pública del centro y gestión de documentos (figura como «Próximamente»). No prometer nada de eso como disponible.

## Preguntas frecuentes
- *¿Cuántas personas entran a una clase?* Lo define el cupo de cada clase en la planilla (columna `cupo`).
- *¿Puedo tener más de un peluquero?* Sí: se agregan como profesionales en la hoja `recursos` y se les asigna el servicio.
- *¿Mis datos son privados?* Cada centro tiene su propia base; nadie de otro centro ve nada.

## Varios centros en una sola app (multi-centro)

Una sola copia de DOMino Bienestar (domino-bienestar.web.app) atiende a muchos gimnasios, estudios y spas. Cada centro tiene sus datos separados y solo su personal los ve.

**Cómo se organiza**
- Cada centro es un documento `negocios/{id}` (nombre, estado `prueba` | `activo` | `suspendido`, `vence`, `dias_prueba`). Todo lo suyo (socios, tareas, documentos, mensajes, configuración) vive debajo: `negocios/{id}/…`.
- Cada persona del personal tiene `users/{correo}` con `negocio_id` y `rol_jerarquia` (`senior`, `midsenior`, `asistente`). Las reglas de Firestore solo dejan ver el centro propio.
- Cada centro tiene su propia planilla de turnos (Google Sheets) creada por el script; el directorio vive en la hoja `negocios` de la planilla del script.
- `superadmins/{correo}`: cuentas de The DOM que pueden dar de alta centros (se cargan a mano en la consola de Firestore).

**Alta de un centro nuevo (Daniel)**
1. Entrar a `domino-bienestar.web.app/centros/` con la cuenta superadmin.
2. Completar nombre del centro, nombre, apellido y correo del propietario, clave temporal y días de prueba. «Crear centro y usuario» arma la planilla de turnos, el centro, la cuenta y el permiso de Dirección (se puede repetir sin duplicar).
3. Pasarle al propietario la dirección, el correo y la clave temporal.

**Prueba de una semana**: el vencimiento se fija solo en el primer ingreso de la Dirección (hasta 7 días). Vencida la prueba, nadie del centro entra hasta que se lo pase a «activo» desde la misma pantalla (o «Dar 7 días más»). Un aviso en el Hub muestra cuánto falta.

**Enlaces por centro**: la reserva pública y el portal del socio llevan `?n=id-del-centro` (el Hub los copia ya armados).

**Turnos**: el personal entra a la agenda con la misma cuenta del Hub (sesión de 12 h que se renueva sola). Al guardar las actividades del centro, la planilla recibe los servicios y horarios típicos. Los recordatorios por correo recorren todos los centros.

**Si algo no entra**: «sin centro» = a `users/{correo}` le falta `negocio_id`; «prueba terminada» = estado o `vence` del centro.

## Nuevo Inicio: tarjeta del día, semana y barra inferior (09/11/2026)
Cambio de diseño, no de datos. Referencia: videos "Glassy Dashboard V24" y "Glassy Navigation Tabs" guardados por Daniel.
- **Tarjeta del día** (pegada al saludo, en tonos terracota): muestra el dato principal del centro con un **anillo de porcentaje**.
  - Gimnasio, clases y yoga: **socios con la cuota al día** (por ejemplo "5 de 6", 83 %). Alrededor del anillo giran despacio las iniciales de los socios con cuota o apto por vencer; tocar el anillo abre la lista de cuotas.
  - Consultorios y centros con agenda conectada (por ejemplo urología): **turnos de hoy confirmados** sobre el total del día, con las iniciales de los pacientes de hoy.
  - Centros con clases, sin cuotas: **lugares ocupados en las clases de hoy**.
  - Si todavía no hay datos para el anillo, la tarjeta muestra cuántos avisos hay para hoy (o "Todo en orden").
  - Debajo hay botones rápidos: cuotas por vencer, aptos por vencer y turnos por confirmar.
- **Semana:** los 7 días desde hoy. Puntos de color: rojo = vence una cuota, ámbar = vence un apto, dorado = hay un seguimiento. Si la agenda está conectada, dice cuántos turnos hay cada día. Tocar un día abre el Calendario.
- **Indicadores:** los números cuentan hasta su valor al entrar. Cuotas y aptos tienen un mini gráfico de barras de los próximos 7 días (la primera barra es hoy, incluidos los ya vencidos).
- **Barra inferior (solo en el teléfono):** Inicio, Socios, Seguimientos, Calendario y Chat, con un haz de luz dorado sobre la sección activa. Respeta los roles (Recepción ve "Mis seguimientos"). El menú ☰ sigue estando para cerrar sesión y lo demás.
- Si el teléfono tiene "reducir movimiento", todo aparece sin animaciones.

**Para responder por voz:** "¿Qué es el porcentaje del Inicio?" → En gimnasios, cuántos socios tienen la cuota al día; en consultorios, cuántos turnos de hoy ya están confirmados. "¿Qué son los puntitos de la semana?" → Rojo cuotas, ámbar aptos médicos, dorado seguimientos de ese día.


## Ingreso "líquido" (09/11/2026)
La pantalla de ingreso muestra un solo botón dorado **Ingresar**. Al tocarlo, el botón se estira, se afina en el medio como un líquido y se divide en dos: se convierten en los campos **Correo** y **Contraseña**.
- Se escribe el correo, se toca Enter (o se pasa al otro campo) y se escribe la contraseña. Para entrar: Enter o la **flecha** dorada dentro del campo. "Ver" muestra la contraseña.
- Al enviar, los campos se vuelven a unir en el botón con "Ingresando…". Si los datos son correctos aparece **✓ Bienvenido** con un brillo verde y se abre la app.
- Si la contraseña es incorrecta, el botón se sacude en rojo, muestra el motivo y se vuelve a abrir **sin borrar** lo escrito.
- "¿Olvidaste tu contraseña?" usa el correo escrito; si el botón está cerrado, lo abre para escribirlo.
- La agenda de turnos ingresa igual (Correo y Clave).
- Funciona con el autocompletado de contraseñas del teléfono. Componente: `dom-login.js` (The DOM Studio Web).

**Para responder por voz:** "¿Cómo entro?" → Tocá Ingresar, escribí tu correo y tu contraseña, y tocá la flecha.

## Módulo exclusivo Odontología (etapa 1: historia clínica)
**Qué es:** historia clínica odontológica dentro de la ficha del paciente. Solo aparece en los centros donde The DOM lo activó (pantalla Centros → «Activar módulo Odontología») y solo para profesionales: Dirección y Mid Senior. Recepción (Asistente) no ve nada clínico.
**Dónde está:** Socios → elegir el paciente → botón **🦷 Historia clínica**. Tiene tres pestañas:
- **Odontograma:** dentición permanente, temporal o mixta (numeración internacional, 11 a 48 y 51 a 85). Se elige qué marcar (caries, restauración, sellante, corona, endodoncia, extracción, implante, ausente o borrar) y el color: **rojo = a realizar**, **azul = existente**; la caries y la extracción van siempre en rojo y la pieza ausente en gris. Las caras: vestibular, lingual o palatina, mesial, distal y oclusal o incisal. Los cambios quedan «sin guardar» hasta tocar **Guardar odontograma**.
- **Evoluciones:** registro de cada consulta, con piezas opcionales. **No se pueden editar ni borrar**: para corregir se toca «Corregir», la original queda marcada como corregida y la corrección queda aparte. Cada cambio del odontograma o de la ficha también se anota solo como evolución, con quién lo hizo y cuándo.
- **Ficha:** obra social, plan y número de afiliado, fecha de nacimiento, condiciones (diabetes, hipertensión, cardiopatía, anticoagulantes, embarazo, fuma, bruxismo), alergias, medicación, otras enfermedades, motivo de consulta y observaciones. Las alergias y condiciones de riesgo se muestran arriba en rojo, en todas las pestañas.
**Exportar historia en PDF:** arma la copia para el paciente (datos, antecedentes, odontograma dibujado, hallazgos y todas las evoluciones). En el celular se comparte; en la PC se descarga.
**Por qué no se borra nada:** la historia clínica tiene que ser íntegra e inalterable. Las reglas de Firestore impiden borrar o editar evoluciones, incluso a la Dirección.
**Datos:** `negocios/{id}/clinica/{paciente}` (ficha y odontograma actual) y `…/evoluciones` (solo se agregan). Gratis, sin Blaze.
**Próximas etapas:** presupuestos y cobros con Mercado Pago; radiografías en el Drive del consultorio con visor y marcado manual; consentimientos firmados; inventario y laboratorio.

## Módulo Odontología · Presupuestos y pagos (etapa 2a)
**Dónde:** Socios → paciente → botón **💲 Presupuestos y pagos**. Lo ve todo el personal del centro con el módulo activo, también Recepción (no muestra nada clínico).
- **Resumen arriba:** total de presupuestos aceptados, lo cobrado y el saldo a pagar (o a favor).
- **Presupuestos:** prácticas con pieza, cantidad y precio (el precio sale de la lista de precios y se puede cambiar), casilla ✓ para marcar las prácticas hechas, nota para el paciente y **Enviar por WhatsApp** (abre WhatsApp con el detalle y el total). Estados: Borrador → **Aceptado por el paciente** (recién ahí cuenta en el saldo) → **Tratamiento terminado**. También Rechazado o Anulado. Nunca se borran.
- **Cobros:** monto, medio (efectivo, transferencia, débito, crédito, Mercado Pago, obra social u otro), concepto (seña, consulta, pago a cuenta…), presupuesto y profesional. **No se borran:** el botón ↺ lo anula con un motivo y queda un registro en negativo.
- **Solo Dirección:** **Lista de precios** (viene con prácticas típicas para completar) y **Resumen de cobros** del mes, por profesional y por medio de pago.
**Datos:** `presupuestos`, `cobros` y `config/odonto_aranceles` dentro del centro. Gratis, sin Blaze.
**Obras sociales (26/11/2026):**
- **Lista (solo Dirección):** Presupuestos y pagos → **Obras sociales** → «+ Agregar obra social». Por cada una: nombre, si pide autorización previa y, por práctica, **cuánto paga la obra social** y **el coseguro** del paciente (0 = cubre todo). Las prácticas que no estén cargadas se presupuestan a precio particular.
- **En el presupuesto:** campo **Cobertura** (Particular o una obra social; viene elegida la de la ficha del paciente). Con obra social, cada práctica muestra «Paciente c/u» (coseguro) y «O. social c/u»; abajo, «Paga el paciente» y «Cubre la obra social». Campo para el **Nº de autorización**. El saldo del paciente cuenta solo lo que paga él.
- **Ficha clínica:** el campo de obra social sugiere las cargadas, para que el nombre coincida.
- **Resumen de cobros (Dirección):** sección **A facturar a obras sociales**: prácticas marcadas como hechas en el mes, por obra social, con paciente, práctica y Nº de autorización.
- Los valores reales los pasa el consultorio: con qué obras sociales trabaja, qué cubre cada una y el coseguro.

**Pendiente (etapa 2b):** cobro automático con el Mercado Pago del consultorio y seña al reservar online (el turno se libera a los 30 minutos si no se paga). Se hace cuando el consultorio tenga su cuenta.

## Módulo Odontología · Radiografías y estudios (etapa 3a)
**Dónde:** Historia clínica del paciente → pestaña **Imágenes** (solo profesionales).
- **Subir:** «+ Subir radiografía o estudio», eligiendo el tipo (radiografía, foto, estudio u otro). Acepta imágenes y PDF de hasta 25 MB; se pueden subir varias juntas. Los archivos se guardan en el **Google Drive del consultorio**, no en The DOM. Cada carga queda anotada en Evoluciones.
- **Visor:** zoom (botones, rueda del mouse o pellizcando), mover, **Ajustar**, **brillo**, **contraste** y **negativo** (útil en radiografías).
- **Marcado a mano:** lápiz, flecha, círculo y texto, en cuatro colores; **Deshacer** quita la última marca sin guardar. **Guardar marcas** las deja en la imagen y anota en Evoluciones cuántas marcas y sus textos.
- **Comparar:** tildar dos imágenes en la grilla → **Comparar 2 seleccionadas** → se ven lado a lado (una arriba de la otra en el celular), cada una con su zoom y su brillo.
- **Esquema de la boca:** «Marcar en esquema de la boca» abre un dibujo de las 32 piezas para marcar sin subir nada; al guardar queda como una imagen más del paciente.
- **Ocultar archivo:** no se borra nunca; se oculta con un motivo, que queda en Evoluciones, y sigue en el Drive.
- **Conexión:** la primera vez, la Dirección pega en la pestaña Imágenes la dirección del script del consultorio (guía: `odontologia/LEEME-Drive-del-consultorio.md`).

## Módulo Odontología · Consentimientos firmados (etapa 3b)
**Dónde:** Historia clínica → pestaña **Consentimientos** (solo profesionales).
- **Firmar:** se elige el modelo → **Firmar consentimiento** → se completa el tratamiento o las piezas (y el DNI si falta) → el texto se arma solo con los datos del paciente, la profesional y el consultorio → firma el paciente en la pantalla con el dedo → firma la profesional → **Guardar consentimiento firmado**.
- **Menores o representantes:** casilla «Firma otra persona» con nombre, DNI y vínculo; queda escrito en el texto y debajo de la firma.
- **No se modifica nunca:** si hay un error, se firma uno nuevo. Queda anotado en Evoluciones.
- **Ver PDF:** arma el documento con el texto y las dos firmas para compartir o imprimir. Funciona aunque el Drive no esté conectado.
- **Modelos (Dirección):** vienen 4 modelos generales —tratamiento odontológico general, extracción, tratamiento de conducto y blanqueamiento— **para revisar con su asesor**. Se editan, se agregan o se vuelven a los de fábrica. Datos que se completan solos: {paciente}, {dni}, {profesional}, {practica}, {consultorio}, {fecha}.

## Módulo Odontología · Laboratorio (etapa 4a, 26/11/2026)
**Dónde:** Socios → paciente → botón **🧪 Laboratorio**. Lo usa todo el personal (también Recepción); agregar radiografías del paciente solo los profesionales.
- **Nueva orden:** laboratorio, profesional, trabajo (corona, puente, prótesis, placa…), pieza/s, color (A1, A2…), material, fecha de entrega pedida, costo del laboratorio e indicaciones. **Guardar** la deja en preparación; **Enviar al laboratorio** la manda.
- **Archivos:** «+ Archivo del dispositivo» (fotos, PDF o escaneos STL, PLY, OBJ, ZIP, hasta 25 MB) y «+ De las imágenes del paciente» (copia radiografías o fotos ya cargadas). Al enviar, el script del consultorio crea una carpeta en **su** Drive (DOMino Odontología → centro → Laboratorio) y la comparte **solo con el mail del laboratorio** de esa orden. El laboratorio no necesita la app. Los escaneos muy pesados se mandan desde el programa del escáner.
- **Avisar:** botones **Avisar por WhatsApp** y **Avisar por mail**: el mensaje lleva paciente, trabajo, piezas, color, material, entrega, indicaciones y el enlace a la carpeta.
- **Seguimiento:** En el laboratorio → **Volvió para prueba** (con nota) → **Volvió al laboratorio** (lo que se pidió corregir) → **Llegó terminado** → **Entregado al paciente**. Queda el historial con fecha y quién. **Anular orden** pide motivo y le quita al laboratorio el acceso a la carpeta. No se borran.
- **Todas las órdenes abiertas:** lista de todo el consultorio, ordenada por fecha de entrega; marca en rojo las **atrasadas**.
- **Solo Dirección:** **Laboratorios** (nombre, mail de Google, WhatsApp, nota) y **Cuenta con laboratorios** (trabajos con costo pendiente de pago, por laboratorio, con botón **Pagado**).
- **Si el mail del laboratorio no es de Google:** la carpeta se crea igual pero no se puede compartir; la app lo avisa y los archivos se mandan por WhatsApp.
**Datos:** colección `laboratorio` y `config/odonto_labs` dentro del centro. Gratis, sin Blaze. **Hay que actualizar el script del consultorio** (versión nueva del `Consultorio.gs`).
**Pendiente a futuro (opción B):** portal propio para el laboratorio, solo si algún laboratorio lo pide.

## Horarios de atención: quién los carga
- Hoy los horarios de cada profesional los carga **la Dirección**: Inicio → recuadro del centro → **Horarios de atención** (pide el correo y la clave de la Agenda de turnos la primera vez). Se elige el profesional, los días y las franjas; hay opción de aplicar lo mismo a todo el equipo.
- Al elegir la actividad se carga un horario típico (Odontología: lunes a viernes de 9 a 13 y de 16 a 20) y cada profesional nuevo lo copia hasta que se cambie.
- Vacaciones, feriados y licencias: Agenda de turnos → **Bloquear horarios**.
- **Opción a pedido (no está hecha):** que cada profesional pueda editar solo su propio horario. Daniel decidió agregarla únicamente si la Dirección de algún centro la pide.

## Seguridad: correo confirmado (14/12/2026)
- **Qué cambió:** para entrar, cada persona tiene que haber confirmado que el correo es suyo. Así nadie puede crearse una cuenta con el correo de otro (por ejemplo, un cliente al que todavía no se le mandó el acceso) y entrar en su lugar.
- **Cómo se confirma:** la primera vez que alguien ingresa sin haber confirmado, la app le manda un mail y le muestra: «Falta confirmar que tu correo es tuyo…». Abre el mail, toca el enlace y vuelve a ingresar con la misma clave. Es una sola vez.
- **Quién ya está confirmado:** quien creó su clave con el mail de «Enviar acceso» u «Olvidé mi contraseña». Los que entraban con una clave temporal que les pasó Daniel tienen que confirmar una vez.
- **Preguntas frecuentes:**
  - *«No me llegó el mail»*: que revise spam o promociones y que vuelva a ingresar (se manda otro). Si sigue sin llegar, que use «¿Olvidaste tu contraseña?»: ese mail también confirma el correo.
  - *«Me dice que falta confirmar pero ya toqué el enlace»*: que cierre la app y vuelva a ingresar con su clave.
  - *«Dice que el correo ya tenía cuenta»* (al dar de alta a alguien): la persona conserva su clave. Si no la recuerda, o no fue ella quien creó esa cuenta, que use «Olvidé mi contraseña»: al cambiar la clave se cierra cualquier otra sesión.

## Pantalla de ingreso con foto (26/12/2026)
- La pantalla de ingreso (la del equipo y el portal de socios) muestra una foto del rubro: una persona entrenando en la colchoneta, con sol por la ventana. En la computadora ocupa la parte izquierda; en el celular va arriba. El corte en diagonal es el mismo en toda la familia DOMino.
- Se entra igual que antes: no cambió ningún paso ni ninguna clave.
- **Para cambiar la foto:** reemplazar `imagenes/ingreso.webp` por otra con el mismo nombre (unos 1660 × 1440 px).
- Foto: fotograma de un video de Roman Odintsov en Pexels (uso libre): https://www.pexels.com/video/woman-doing-exercise-6153969/

**Dirección de arte usada:** concepto «el oficio en primer plano»; estructura de dos planos (foto y acceso); gesto: corte en ángulo, compartido por la familia.
