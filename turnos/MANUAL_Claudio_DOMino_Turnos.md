# DOMino Turnos (Bienestar) — manual interno para Claudio

Usalo para explicar la agenda de turnos y clases de un centro de bienestar. **Siempre se habla de «socios»**. Hablá en voseo con el equipo de Daniel y de usted con el equipo del centro. Nunca des claves ni direcciones privadas.

## Qué es
Es la agenda de DOMino Bienestar (gimnasios, clases, spa, peluquería, uñas, estética, consultorios). Tiene tres partes:
1. **Página de reserva** (para los socios): reservan solos desde el celular una clase con cupo o un turno individual.
2. **Agenda del personal** (panel): ver, confirmar, mover y cancelar turnos; cargar uno nuevo.
3. **Avisos de mañana**: lista de turnos del día siguiente con el mensaje de WhatsApp ya escrito.

Los datos viven en una planilla de Google del propio centro. No tiene costo de servidor. Si el centro crece mucho se puede pasar a un servidor propio, que sí tiene costo permanente y se avisa antes.

## Cómo reserva el socio
1. Recibe el enlace (por WhatsApp, Instagram o QR).
2. Elige la clase o el servicio, el día y la hora. En las clases ve cuántos lugares quedan.
3. Carga nombre, teléfono, correo (opcional) y tilda la autorización para que lo contacten.
4. Recibe un enlace propio para ver o cancelar su reserva (hasta unas horas antes; el plazo lo define el centro).
- En **modo solicitud** la reserva queda «Por confirmar» hasta que recepción la confirma. En modo inmediato queda confirmada.
- Si dos socios piden el último lugar a la vez, entra uno solo; al otro se le pide elegir otro horario.
- No puede pedir más de 3 turnos por día con el mismo teléfono.

## Cómo trabaja el personal
Ingresa con correo y clave en la agenda (el ojito 👁 muestra la clave para ver si está bien escrita). Niveles:
- **Dirección (Senior y Mid Senior):** ve toda la agenda, carga y mueve turnos, crea bloqueos (feriados, vacaciones) y administra las clases.
- **Recepción:** ve toda la agenda, carga, confirma, mueve y cancela turnos; no crea bloqueos.
- **Profesor/a o profesional:** ve y maneja solo su propia agenda.

Pantallas (barra de abajo): **Agenda** (turnos del día; el número rojo indica solicitudes por confirmar), **Nuevo** (cargar un turno en pocos toques), **Avisos** (turnos de mañana), **Más** (enlace de reserva y bloqueos).

Estados del turno: Por confirmar → Confirmado → En sala («Llegó») → Atendido. También: Cancelado, No vino (solo después de la hora) y Reprogramado. Un turno nunca se borra: queda en el historial.

## Ficha del socio
- En el detalle de cada turno hay un botón **«Vincular con la ficha»**: busca en el Hub las fichas de socios con el mismo teléfono o un nombre parecido. Se elige «Es esta persona» o «Crear una ficha nueva con estos datos».
- Al vincular, los otros turnos del mismo teléfono que no tenían ficha quedan vinculados también.
- **«Historial del socio»** muestra todos sus turnos: cuántos fueron, cuántos atendidos y cuántas veces no vino.
- En la lista de socios del Hub, cada tarjeta tiene un botón **«Turnos»** que abre ese historial, y la ficha tiene **«Ver turnos de este socio»**.
- Para vincular hay que haber ingresado antes al Hub de DOMino Bienestar (la agenda tiene su propio ingreso, aparte).
- Si el turno está a nombre de **otra persona** (un familiar, por ejemplo), antes de vincular el panel pide aclarar la **relación** con el socio. La ficha muestra al **Socio** y, aparte, **Familiares y otros** con su relación.
- La ficha guarda nombre, teléfono, correo, familiares y los vencimientos de cuota y apto médico; no guarda datos clínicos.

## Avisos de mañana
- Cada fila abre WhatsApp con el mensaje armado; una persona lo envía. Es gratis.
- Si el socio dio su correo y aceptó, el sistema también le manda un recordatorio automático por correo a las 18:00 del día anterior (gratis, hasta unos 100 por día).
- Un WhatsApp automático (sin tocar nada) existe pero tiene costo mensual permanente.

## Lo que hay que decir con honestidad
- Cada acción tarda unos 3 segundos: es el límite del plan gratuito de Google.
- La planilla de Google no cifra los datos por sí sola: por eso se guarda lo mínimo y **nada clínico**.
- Los costos existen: instalación y mantenimiento los define Daniel por proyecto (no los cotices); todo puede personalizarse.

## Qué responder
- «No me llega el correo»: el socio puede no haber dado correo o no haber tildado la autorización; revisar spam.
- «No puedo cancelar»: pasó el plazo; que llame al centro.
- «No veo horarios»: la clase está completa, el profesor no da clase ese día, hay un bloqueo, o faltan menos horas que la anticipación mínima.
- «Se me cerró la sesión»: la sesión dura 30 días; volver a ingresar. Tras 5 claves incorrectas se bloquea 10 minutos.
- «Cambié algo en la planilla y no se ve»: tarda hasta 60 segundos.

## Datos técnicos mínimos
- Servicio: Google Apps Script (`turnos/apps-script/Code.gs`) sobre una planilla con las hojas config, recursos, servicios, horarios, bloqueos, turnos, slots y usuarios. La implementación tiene que quedar con **Ejecutar como: yo** y **Acceso: cualquier persona**; si no, la app no puede conectarse.
- Páginas: `turnos/reserva.html` (pública) y `turnos/panel.html` (personal). La dirección del servicio está en `turnos/config.js`.

## Widget de turnos del día
- Muestra en el teléfono: el próximo turno, cuántos turnos hay hoy, cuántas solicitudes están por confirmar, los turnos de hoy y las novedades de las últimas 48 horas.
- Se ve dentro del launcher (con la clave del widget) o abriendo `widget.html` y agregándola a la pantalla de inicio. Se actualiza sola cada minuto.
- La clave se genera ejecutando `prepararWidget` en Apps Script. El widget no muestra teléfonos ni correos.

## Nuevo diseño de la agenda y de la reserva (09/11/2026)
Mismo estilo que el Inicio de DOMino Bienestar. Cambio solo visual: no cambia ningún turno, estado ni permiso.

**Agenda del personal (`panel.html`):**
- **Tarjeta del día** (terracota): "4 de 5 turnos confirmados" y un **anillo** con el porcentaje. Alrededor giran las iniciales de las personas con turno activo ese día. Debajo, botones rápidos: "por confirmar" (lleva a la próxima solicitud), "en sala" y "atendidos".
- **Semana:** de lunes a domingo, con la cantidad de turnos activos de cada día. Tocar un día abre su agenda. Respeta el filtro de profesional.
- **Tarjetas de turno** redondeadas, con una franja de luz del color del profesional. Hoy, el siguiente turno confirmado que todavía no terminó se marca con un borde dorado y la etiqueta **PRÓXIMO**.
- **Barra inferior flotante** (Agenda, Nuevo, Avisos, Más) con un haz de luz dorado sobre la sección activa.

**Reserva de pacientes y clientes (`reserva.html`):**
- Servicios en tarjetas de vidrio, el día elegido en terracota y la hora elegida con brillo dorado.
- Al terminar, la confirmación aparece en una tarjeta terracota con un **anillo y una tilde que se dibujan**.

Si el teléfono tiene "reducir movimiento", todo aparece sin animaciones.

**Para responder por voz:** "¿Qué es el porcentaje de la agenda?" → Cuántos turnos del día ya están confirmados (incluye los que están en sala o ya fueron atendidos), sin contar los cancelados. "¿Qué significa PRÓXIMO?" → Es el siguiente turno confirmado de hoy.

## Ingreso con foto (26/12/2026)
- El ingreso de la agenda muestra la misma foto que el del Hub: arriba en el celular y a la izquierda en la computadora. Se entra igual que antes, y «‹ Inicio» sigue llevando al Hub.
- La foto es `imagenes/ingreso.webp`: si se cambia, cambia en los dos ingresos.
