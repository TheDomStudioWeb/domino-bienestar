/**
 * DOMino Turnos — Backend (Google Apps Script) · v0.2
 * ------------------------------------------------------------------
 * La planilla es la base de datos; este script es la ÚNICA puerta.
 * Una planilla + un script por negocio. Costo cero.
 *
 * Hojas: config · recursos · servicios · horarios · bloqueos · turnos · slots · usuarios
 *
 * Todo entra por POST (texto JSON): { accion, ...datos, token? }
 *   Públicas (sin sesión): config_publica, horarios_libres, reservar, ver_turno, cancelar_turno
 *   Del personal (con token): login, agenda, crear_turno, cambiar_estado, reprogramar,
 *                             guardar_bloqueo, recordatorios_manana, marcar_avisado
 * Doble reserva: LockService + hoja «slots» (una fila por tramo ocupado).
 * Despliegue: Implementar > Aplicación web > Ejecutar como: yo · Acceso: cualquier persona.
 */

const DIAS_TOKEN = 30;
const MAX_INTENTOS_LOGIN = 5;
const MIN_BLOQUEO_LOGIN = 10;
const HASH_VUELTAS = 1000;
const MAX_RESERVAS_TEL_DIA = 3;
const MAX_RESERVAS_HORA = 20;        // solicitudes web por centro y por hora
const MAX_RESERVAS_DIA = 80;         // solicitudes web por centro y por día
const MAX_CORREOS_DESTINO_DIA = 3;   // correos por destinatario y por día (entre todos los centros)
const MAX_CORREOS_CENTRO_DIA = 30;   // correos por reservas web, por centro y por día
const MAX_CORREOS_WEB_DIA = 60;      // correos por reservas web entre todos los centros: el resto del cupo queda para recordatorios
const ROLES = ['Senior', 'Mid Senior', 'Asistente', 'Profesional'];
const ROLES_GESTION = ['Senior', 'Mid Senior'];
const ROLES_AGENDA_TOTAL = ['Senior', 'Mid Senior', 'Asistente'];
const ESTADOS = ['Por confirmar', 'Confirmado', 'En sala', 'Atendido', 'Cancelado', 'No vino', 'Reprogramado'];
const ESTADOS_ACTIVOS = ['Por confirmar', 'Confirmado', 'En sala'];
const TRANSICIONES = {
  'Por confirmar': ['Confirmado', 'Cancelado'],
  'Confirmado': ['En sala', 'Cancelado', 'No vino'],
  'En sala': ['Atendido', 'Cancelado'],
  'Atendido': [], 'Cancelado': [], 'No vino': [], 'Reprogramado': []
};
const HOJAS = { config: 'config', recursos: 'recursos', servicios: 'servicios', horarios: 'horarios', bloqueos: 'bloqueos', turnos: 'turnos', slots: 'slots', usuarios: 'usuarios' };
const COL_TURNOS = ['id', 'codigo', 'estado', 'fecha', 'hora', 'duracion_min', 'recurso_id', 'servicio_id', 'cliente_id', 'cliente_nombre', 'contacto_nombre', 'contacto_tel', 'contacto_email', 'sujeto_nombre', 'sujeto_tipo', 'nota', 'motivo_cancelacion', 'reprogramado_de', 'origen', 'consentimiento', 'avisado', 'creado', 'actualizado', 'sede'];
const FIREBASE_PROYECTO = 'domino-bienestar'; // proyecto Firebase donde viven las cuentas (users, negocios, superadmins)
const DIAS_TOKEN_FB = 0.5; // la sesión con cuenta de Firebase dura 12 h; después se renueva sola desde el Hub
const ROL_FB = { senior: 'Senior', midsenior: 'Mid Senior', asistente: 'Asistente' };
const CAMPOS_TEXTO = ['fecha', 'hora', 'contacto_tel', 'codigo', 'desde', 'hasta'];

// ── Varios centros en un mismo script ──────────────────────────────
// Cada centro (negocio) tiene su propia planilla. La planilla donde está el script guarda solo el directorio
// (hoja «negocios»: nid · libro_id · nombre · creado). NEG_ es el centro del pedido en curso; vacío = planilla del script (modo anterior).
var NEG_ = '', LIBROS_ = {};
const COL_NEGOCIOS = ['nid', 'libro_id', 'nombre', 'creado'];
function dirHoja_() { const ss = SpreadsheetApp.getActiveSpreadsheet(); return ss.getSheetByName('negocios') || (function () { const h = ss.insertSheet('negocios'); h.getRange(1, 1, 1, COL_NEGOCIOS.length).setValues([COL_NEGOCIOS]); return h; })(); }
function directorio_() {
  const d = dirHoja_().getDataRange().getValues(); d.shift();
  return d.filter(r => r[0]).map(r => ({ nid: String(r[0]), libro_id: String(r[1]), nombre: String(r[2] || '') }));
}
function idNegocio_(v) { const n = String(v || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9-]{2,39}$/.test(n) ? n : ''; }
function libro_() {
  if (!NEG_) return SpreadsheetApp.getActiveSpreadsheet();
  if (LIBROS_[NEG_]) return LIBROS_[NEG_];
  const cache = CacheService.getScriptCache(), k = 'dir_' + NEG_;
  let id = cache.get(k);
  if (!id) { const f = directorio_().find(x => x.nid === NEG_); if (!f) throw falla_('negocio_inexistente'); id = f.libro_id; try { cache.put(k, id, 300); } catch (e) {} }
  return LIBROS_[NEG_] = SpreadsheetApp.openById(id);
}
function usarNegocio_(v) {
  const n = idNegocio_(v); if (!n) throw falla_('negocio_inexistente');
  NEG_ = n; libro_(); return n;
}

// ── Cuentas de Firebase ────────────────────────────────────────────
// El Hub manda el id_token de la persona que ingresó. Firestore mismo lo verifica (firma, vencimiento, proyecto) al leer su perfil con ese token;
// las reglas solo dejan leer el propio perfil. Así este script no guarda claves ni secretos de las cuentas.
function fsCampo_(v) { if (!v) return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('timestampValue' in v) return v.timestampValue; if ('integerValue' in v) return Number(v.integerValue); if ('nullValue' in v) return null; return null; }
function fsGet_(ruta, idToken) {
  const r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + FIREBASE_PROYECTO + '/databases/(default)/documents/' + ruta, { method: 'get', headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true });
  const c = r.getResponseCode(); if (c === 404) return null; if (c !== 200) throw falla_('sesion_invalida');
  const o = {}, campos = (JSON.parse(r.getContentText()).fields) || {}; Object.keys(campos).forEach(k => { o[k] = fsCampo_(campos[k]); });
  return o;
}
function emailDeIdToken_(idToken) {
  const x = String(idToken || '').split('.'); if (x.length !== 3) throw falla_('sesion_invalida');
  let pl; try { pl = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(x[1] + '='.repeat((4 - x[1].length % 4) % 4))).getDataAsString()); } catch (e) { throw falla_('sesion_invalida'); }
  const email = String(pl.email || '').toLowerCase();
  if (!email || pl.aud !== FIREBASE_PROYECTO || !(Number(pl.exp) * 1000 > Date.now())) throw falla_('sesion_invalida');
  if (pl.email_verified !== true) throw falla_('correo_sin_confirmar'); // nadie entra con el correo de otro: Firestore verifica la firma del token al leer el perfil
  return email;
}
function vigenteFb_(n) { if (!n) return false; if (n.estado === 'activo') return true; if (n.estado !== 'prueba') return false; return n.vence ? Date.parse(n.vence) > Date.now() : !!n.creado && Date.parse(n.creado) + 30 * 86400000 > Date.now(); } // sin fecha: hasta 30 días desde el alta (igual que las reglas)
function sesionFb_(p) {
  const email = emailDeIdToken_(p.id_token), perfil = fsGet_('users/' + encodeURIComponent(email), p.id_token);
  if (!perfil || perfil.activo !== true || !perfil.negocio_id || !ROL_FB[perfil.rol_jerarquia]) return { ok: false, error: 'usuario_invalido' };
  const neg = fsGet_('negocios/' + encodeURIComponent(perfil.negocio_id), p.id_token);
  if (!vigenteFb_(neg)) return { ok: false, error: 'negocio_vencido' };
  usarNegocio_(perfil.negocio_id);
  const nombre = limpiar_(perfil.nombre_display || email, 60).replace(/\|/g, ' '), rol = ROL_FB[perfil.rol_jerarquia];
  const pl = Utilities.base64EncodeWebSafe(Utilities.newBlob(['f', NEG_, rol, nombre, email, Date.now() + DIAS_TOKEN_FB * 86400000].join('|')).getBytes());
  return { ok: true, token: pl + '.' + firma_(pl), negocio: NEG_, usuario: { nombre: nombre, email: email, rol: rol, recurso_id: '' } };
}

// Alta de un centro (solo cuentas de la hoja de superadmins de Firestore): crea su planilla y lo anota en el directorio.
function crearNegocio_(p) {
  const email = emailDeIdToken_(p.id_token);
  if (!fsGet_('superadmins/' + encodeURIComponent(email), p.id_token)) throw falla_('sin_permiso');
  try { return crearNegocioOk_(p); }
  catch (e) { if (e && e.codigo) throw e; console.error(e && e.stack || e); throw falla_('alta_fallo: ' + String(e && e.message || e).slice(0, 160)); } // ya es superadmin: se le muestra el motivo
}
function crearNegocioOk_(p) {
  const nid = idNegocio_(p.nid); if (!nid) throw falla_('negocio_invalido');
  const nombre = limpiar_(p.nombre, 80) || nid;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) throw falla_('ocupado');
  try {
    const ya = directorio_().find(x => x.nid === nid); if (ya) return { ok: true, nid: nid, existente: true, libro_id: ya.libro_id };
    const ss = SpreadsheetApp.create('DOMino Turnos · ' + nombre);
    const cols = { config: ['clave', 'valor'], recursos: COL_RECURSOS, servicios: COL_SERVICIOS, horarios: COL_HORARIOS, bloqueos: ['id', 'recurso_id', 'desde', 'hasta', 'motivo'], turnos: COL_TURNOS, slots: ['clave', 'turno_id'], usuarios: ['nombre', 'email', 'rol', 'clave', 'estado'] };
    Object.keys(cols).forEach((n, i) => { const h = i === 0 && ss.getSheets && ss.getSheets()[0] ? ss.getSheets()[0].setName(n) : ss.insertSheet(n); h.getRange(1, 1, 1, cols[n].length).setValues([cols[n]]); });
    const cfg = ss.getSheetByName('config'); [['nombre', nombre], ['rubro', 'bienestar'], ['telefono', ''], ['paso_min', 30], ['modo_reserva', 'solicitud'], ['anticipacion_min_horas', 2], ['cancelacion_limite_horas', 4], ['ventana_dias', 30]].forEach(r => cfg.appendRow(r));
    dirHoja_().appendRow([nid, ss.getId(), nombre, new Date().toISOString()]);
    try { CacheService.getScriptCache().remove('dir_' + nid); } catch (e) {}
    return { ok: true, nid: nid, libro_id: ss.getId(), libro_url: ss.getUrl ? ss.getUrl() : '' };
  } finally { lock.releaseLock(); }
}

// El Hub manda las actividades del centro; se anotan en su planilla y se cargan recursos, servicios y horarios típicos (no pisa nada).
function sincronizarActividades_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const ids = (Array.isArray(p.actividades) ? p.actividades : []).map(x => String(x)).filter(x => (CATALOGO_.actividades || []).some(a => a.id === x));
  if (!ids.length) throw falla_('sin_actividades');
  const sh = obtenerHoja_(HOJAS.config);
  const poner = (clave, valor) => { const d = sh.getDataRange().getValues(); let fila = -1; for (let i = 1; i < d.length; i++) if (String(d[i][0]).trim() === clave) fila = i + 1; if (fila > 0) sh.getRange(fila, 2).setValue(valor); else sh.appendRow([clave, valor]); };
  poner('actividades', ids.join(','));
  // El nombre y el teléfono que carga el centro en el Hub son los que ve quien reserva.
  const nom = limpiar_(p.nombre, 80), tel = limpiar_(p.telefono, 40);
  if (nom.length >= 2) poner('nombre', valorCelda_('nombre', nom));
  if (tel) poner('telefono', valorCelda_('telefono', tel));
  const puestos = p.puestos && typeof p.puestos === 'object' ? p.puestos : {};
  ids.forEach(id => { const a = CATALOGO_.actividades.find(x => x.id === id); if (!a || !a.puesto) return; const n = Math.floor(Number(puestos[id])); poner('puestos_' + id, n > 0 ? Math.min(n, 100) : ''); });
  invalidarHoja_(HOJAS.config);
  const nuevos = cargarActividades();
  const equipo = p.equipo && typeof p.equipo === 'object' ? p.equipo : {};
  ids.forEach(id => { const a = CATALOGO_.actividades.find(x => x.id === id); if (a && a.recurso && a.puesto && Array.isArray(equipo[id])) aplicarEquipo_(id, a, equipo[id]); });
  return { ok: true, nuevos: nuevos };
}

// Equipo de una actividad con turnos individuales: cada profesional es un «recurso» con los mismos servicios y horarios de la actividad.
// El primero usa el recurso de siempre (R_<actividad>); los demás R_<actividad>_p2, _p3… Quien se saca queda inactivo (no se borra su historial).
function aplicarEquipo_(id, a, nombres) {
  const lista = []; nombres.forEach(n => { const t = limpiar_(n, 40); if (t.length >= 2 && !lista.some(x => x.toLowerCase() === t.toLowerCase())) lista.push(t); });
  if (!lista.length) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) throw falla_('sistema_ocupado');
  try {
    const base = 'R_' + id, generico = String((a.recurso && a.recurso.nombre) || '').toLowerCase();
    const shR = obtenerHoja_(HOJAS.recursos), hR = asegurarColumnas_(shR, COL_RECURSOS);
    const todos = leerHojaDirecto_(HOJAS.recursos), propios = todos.filter(r => String(r.id) === base || String(r.id).indexOf(base + '_p') === 0);
    const horarios = leerHojaDirecto_(HOJAS.horarios), horBase = horarios.filter(h => String(h.recurso_id) === base), conHorario = new Set(horarios.map(h => String(h.recurso_id)));
    const usados = new Set(), asignado = [];
    lista.slice(0, 12).forEach(n => { const r = propios.find(x => !usados.has(String(x.id)) && String(x.nombre).toLowerCase() === n.toLowerCase()); if (r) { usados.add(String(r.id)); asignado.push({ nombre: n, rid: String(r.id) }); } else asignado.push({ nombre: n, rid: '' }); });
    let mayor = 1; propios.forEach(r => { const m = /_p(\d+)$/.exec(String(r.id)); if (m) mayor = Math.max(mayor, Number(m[1])); });
    asignado.filter(x => !x.rid).forEach(x => {
      const libreBase = propios.find(r => String(r.id) === base && !usados.has(base) && String(r.nombre).toLowerCase() === generico);
      x.rid = libreBase ? base : base + '_p' + (++mayor); usados.add(x.rid);
    });
    let color = todos.length;
    asignado.forEach(x => {
      const fila = buscarFila_(shR, x.rid);
      if (fila > 0) { shR.getRange(fila, hR.indexOf('nombre') + 1).setValue(valorCelda_('nombre', x.nombre)); shR.getRange(fila, hR.indexOf('activo') + 1).setValue('si'); }
      else agregarFila_(HOJAS.recursos, COL_RECURSOS, { id: x.rid, nombre: x.nombre, tipo: 'profesional', color: COLORES_[color++ % COLORES_.length], usuario_email: '', activo: 'si' });
      if (!conHorario.has(x.rid)) horBase.forEach(h => agregarFila_(HOJAS.horarios, COL_HORARIOS, { recurso_id: x.rid, dia_semana: h.dia_semana, desde: h.desde, hasta: h.hasta }));
    });
    propios.forEach(r => { if (!usados.has(String(r.id))) { const fila = buscarFila_(shR, r.id); if (fila > 0) shR.getRange(fila, hR.indexOf('activo') + 1).setValue('no'); } });
    const shS = obtenerHoja_(HOJAS.servicios), hS = asegurarColumnas_(shS, COL_SERVICIOS), rids = asignado.map(x => x.rid).join(',');
    leerHojaDirecto_(HOJAS.servicios).filter(sv => String(sv.actividad) === id && !(Number(sv.cupo) > 1)).forEach(sv => { const fila = buscarFila_(shS, sv.id); if (fila > 0) shS.getRange(fila, hS.indexOf('recursos') + 1).setValue(rids); });
  } finally { lock.releaseLock(); HOJAS_CACHE.forEach(invalidarHoja_); }
}

// ── Entrada ───────────────────────────────────────────────────────
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'widget') {
    if (p.negocio) { try { usarNegocio_(p.negocio); } catch (x) { return json_({ ok: false, error: 'sin_autorizacion' }); } }
    // Solo lectura para el widget del teléfono. Cada centro tiene su propia clave en Propiedades del script; se crean con prepararWidget().
    const clave = PropertiesService.getScriptProperties().getProperty(propWidget_(NEG_));
    if (!clave || !iguales_(clave, String(p.key || ''))) return json_({ ok: false, error: 'sin_autorizacion' });
    try { return json_(resumenWidget_()); } catch (err) { return json_({ ok: false, error: 'error' }); }
  }
  return json_({ ok: true, servicio: 'DOMino Turnos' });
}

// Nombre de la propiedad con la clave del widget: una por centro (WIDGET_<centro>); LAUNCHER_KEY vale solo para la planilla del script.
function propWidget_(nid) { return nid ? 'WIDGET_' + nid : 'LAUNCHER_KEY'; }
/** Ejecutar desde el editor: crea la clave del widget de cada centro (si falta) y las muestra en el registro. A cada centro se le pasa SOLO la suya. */
function prepararWidget() {
  const props = PropertiesService.getScriptProperties(), nueva = () => Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  [''].concat(directorio_().map(x => x.nid)).forEach(nid => {
    const k = propWidget_(nid); if (!props.getProperty(k)) props.setProperty(k, nueva());
    console.log((nid || 'Planilla del script') + ' · clave del widget (' + k + '): ' + props.getProperty(k));
  });
  console.log('Dirección: <URL de la aplicación web>?action=widget&negocio=<centro>&key=<la clave de ese centro>');
}

// Resumen para el widget: turnos de hoy, solicitudes por confirmar y novedades de las últimas 48 h.
function resumenWidget_() {
  const tz = Session.getScriptTimeZone(), ahora = new Date(), hoy = Utilities.formatDate(ahora, tz, 'yyyy-MM-dd'), horaAhora = Utilities.formatDate(ahora, tz, 'HH:mm');
  const recs = {}; leerHoja_(HOJAS.recursos).forEach(r => { recs[String(r.id)] = r.nombre; });
  const svs = {}; leerHoja_(HOJAS.servicios).forEach(s => { svs[String(s.id)] = s.nombre; });
  const todos = leerHoja_(HOJAS.turnos);
  const fila = t => ({ id: String(t.id), hora: t.hora, fecha: t.fecha, nombre: t.contacto_nombre, mascota: t.sujeto_nombre || '', servicio: svs[String(t.servicio_id)] || '', profesional: recs[String(t.recurso_id)] || '', estado: t.estado, origen: t.origen });
  const deHoy = todos.filter(t => t.fecha === hoy && ESTADOS_ACTIVOS.indexOf(t.estado) > -1).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
  const porConfirmar = todos.filter(t => t.estado === 'Por confirmar' && t.fecha >= hoy).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  const proximo = deHoy.find(t => t.estado !== 'En sala' && String(t.hora) >= horaAhora);
  const desde = new Date(ahora.getTime() - 48 * 3600000).toISOString();
  const novedades = todos.filter(t => t.creado && String(t.creado) >= desde && (t.estado === 'Por confirmar' || t.estado === 'Confirmado')).sort((a, b) => String(b.creado).localeCompare(String(a.creado))).slice(0, 10);
  return {
    ok: true, generado: ahora.toISOString(), negocio: config_().nombre,
    resumen: { hoy: deHoy.length, por_confirmar: porConfirmar.length, atendidos_hoy: todos.filter(t => t.fecha === hoy && t.estado === 'Atendido').length },
    proximo_turno: proximo ? fila(proximo) : null,
    turnos_hoy: deHoy.map(fila),
    por_confirmar: porConfirmar.slice(0, 10).map(fila),
    novedades: novedades.map(t => Object.assign(fila(t), { creado: t.creado }))
  };
}

function doPost(e) {
  let p;
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return json_({ ok: false, error: 'pedido_invalido' }); }
  try { return json_(despachar_(p)); }
  catch (err) { if (!(err && err.codigo)) console.error(err && err.stack || err); return json_({ ok: false, error: err && err.codigo ? err.codigo : 'error_interno' }); }
}

function falla_(codigo) { const e = new Error(codigo); e.codigo = codigo; return e; }

function despachar_(p) {
  const a = String(p.accion || '');
  NEG_ = ''; LIBROS_ = {}; MEMO_ = {};
  if (a === 'crear_negocio') return crearNegocio_(p);
  if (a === 'sesion_fb') return sesionFb_(p);
  if (p.negocio && !p.token) usarNegocio_(p.negocio); // reserva pública, portal: el centro viene en el pedido
  const PUB = { inicio: inicio_, clases_dias: clasesDias_, config_publica: configPublica_, horarios_libres: horariosLibres_, reservar: reservar_, ver_turno: verTurno_, cancelar_turno: cancelarTurno_ };
  if (PUB[a]) { // el panel del personal también usa horarios_libres, pero con su sesión: el centro sale de la sesión (si no, se leía la planilla general y el servicio «no estaba disponible»)
    if (p.token && !validarToken_(p.token) && p.negocio) usarNegocio_(p.negocio);
    return PUB[a](p);
  }
  if (a === 'login') { if (p.negocio) usarNegocio_(p.negocio); return login_(p.email, p.clave); }
  const u = validarToken_(p.token);
  if (!u) return { ok: false, error: 'sesion_invalida' };
  const PRIV = { sincronizar_actividades: sincronizarActividades_, agenda: agenda_, historial: historial_, vincular_cliente: vincularCliente_, crear_turno: crearTurno_, cambiar_estado: cambiarEstado_, reprogramar: reprogramar_, guardar_bloqueo: guardarBloqueo_, clases_config: clasesConfig_, guardar_clase: guardarClase_, quitar_clase: quitarClase_, horarios_config: horariosConfig_, guardar_sedes: guardarSedes_, guardar_cobro: guardarCobro_, guardar_horarios: guardarHorarios_, recordatorios_manana: recordatoriosManana_, marcar_avisado: marcarAvisado_ };
  if (!PRIV[a]) return { ok: false, error: 'accion_desconocida' };
  return PRIV[a](p, u);
}

// ── Configuración y datos base ───────────────────────────────────
function config_() {
  const c = { nombre: 'Negocio', paso_min: 30, modo_reserva: 'solicitud', anticipacion_min_horas: 2, cancelacion_limite_horas: 4, ventana_dias: 30, rubro: 'bienestar', telefono: '' };
  leerHoja_(HOJAS.config).forEach(r => { if (r.clave) c[String(r.clave)] = r.valor; });
  ['paso_min', 'anticipacion_min_horas', 'cancelacion_limite_horas', 'ventana_dias'].forEach(k => c[k] = Number(c[k]));
  return c;
}
function activos_(nombre) { return leerHoja_(nombre).filter(r => String(r.activo).toLowerCase() !== 'no' && String(r.activo).toLowerCase() !== 'false'); }
function lista_(v) { return String(v || '').split(',').map(s => s.trim()).filter(Boolean); }

function configPublica_() {
  const c = config_();
  const servicios = activos_(HOJAS.servicios).filter(s => String(s.publico).toLowerCase() !== 'no');
  const recursos = activos_(HOJAS.recursos).filter(r => String(r.tipo) !== 'sala' || true);
  return { ok: true, negocio: { nombre: c.nombre, rubro: c.rubro, telefono: c.telefono, sedes: lista_(c.sedes), salud: esSalud_(c), cobro_url: urlSegura_(c.cobro_url), modo_reserva: c.modo_reserva, ventana_dias: c.ventana_dias, cancelacion_limite_horas: c.cancelacion_limite_horas },
    servicios: servicios.map(s => ({ id: String(s.id), nombre: s.nombre, duracion_min: Number(s.duracion_min), recursos: lista_(s.recursos), cupo: cupoDe_(s), actividad: s.actividad || '', profesor: s.profesor || '' })),
    recursos: recursos.map(r => ({ id: String(r.id), nombre: r.nombre, tipo: r.tipo, color: r.color })) };
}

// Una sola llamada para abrir la página: configuración + horarios libres de cada servicio público (evita una espera de red).
function inicio_() {
  const cfg = configPublica_(), c = config_(), dias = Math.min(c.ventana_dias, 14), desde = deMin_(ahoraMin_()).fecha, h = {};
  cfg.servicios.forEach(sv => { h[sv.id] = horariosLibres_({ servicio_id: sv.id, desde: desde, dias: dias }).dias; });
  cfg.horarios = h; cfg.generado = Date.now();
  return cfg;
}


// Clases con cupo de hoy y los próximos días, con lugares libres (para el Hub de Bienestar). Solo cuenta lugares: no devuelve datos de personas.
// Puestos de atención en uso ahora (sillas, camillas, cabinas) por actividad. Solo cuentas, sin datos de personas.
function puestosAhora_(c, ocupados) {
  const ahora = ahoraMin_(), tramo = ahora - (ahora % c.paso_min), out = [];
  lista_(c.actividades).forEach(id => {
    const a = (CATALOGO_.actividades || []).find(x => x.id === id), n = Math.floor(Number(c['puestos_' + id]));
    if (!a || !a.puesto || !(n > 0)) return;
    const usados = Math.min(ocupados[claveSlot_('P_' + id, tramo)] || 0, n);
    const prof = activos_(HOJAS.recursos).filter(r => String(r.id) === 'R_' + id || String(r.id).indexOf('R_' + id + '_p') === 0).length;
    out.push({ actividad: id, nombre: a.nombre, uno: a.puesto.uno, varios: a.puesto.varios, total: n, ocupados: usados, libres: n - usados, profesionales: prof });
  });
  return out;
}
function clasesDias_(p) {
  const c = config_(), dias = Math.min(Math.max(Number(p.dias) || 4, 1), 14), hoy = deMin_(ahoraMin_()).fecha, ahora = ahoraMin_();
  const ocupados = mapaOcupados_(), horarios = leerHoja_(HOJAS.horarios), bloqueos = leerHoja_(HOJAS.bloqueos);
  const recs = {}; activos_(HOJAS.recursos).forEach(r => { recs[String(r.id)] = r.nombre; });
  const out = [];
  activos_(HOJAS.servicios).filter(s => cupoDe_(s) > 1).forEach(serv => {
    const cupo = cupoDe_(serv), dur = Number(serv.duracion_min);
    lista_(serv.recursos).forEach(rid => {
      for (let i = 0; i < dias; i++) {
        const f = deMin_(aMin_(hoy, '00:00') + i * 1440).fecha, dow = diaSemana_(f);
        horarios.filter(h => String(h.recurso_id) === rid && Number(h.dia_semana) === dow).forEach(h => {
          const ini = aMin_(f, h.desde); if (ini + dur > aMin_(f, h.hasta)) return;
          let usados = 0; for (let t = ini; t < ini + dur; t += c.paso_min) usados = Math.max(usados, ocupados[claveSlot_(rid, t)] || 0);
          out.push({ fecha: f, hora: deMin_(ini).hora, servicio_id: String(serv.id), clase: serv.nombre, profesor: serv.profesor || '', sala: recs[rid] || '', cupo: cupo, libres: Math.max(cupo - usados, 0), suspendida: enBloqueo_(bloqueos, rid, ini, ini + dur), pasada: ini + dur <= ahora });
        });
      }
    });
  });
  out.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  return { ok: true, clases: out, puestos: puestosAhora_(c, ocupados) };
}

// ── Tiempo (todo en minutos "de pared", sin depender de la zona del servidor) ──
function aMin_(fecha, hora) { const f = String(fecha).split('-').map(Number), h = String(hora).split(':').map(Number); return Date.UTC(f[0], f[1] - 1, f[2], h[0], h[1] || 0) / 60000; }
function deMin_(m) { const d = new Date(m * 60000); const z = n => ('0' + n).slice(-2); return { fecha: d.getUTCFullYear() + '-' + z(d.getUTCMonth() + 1) + '-' + z(d.getUTCDate()), hora: z(d.getUTCHours()) + ':' + z(d.getUTCMinutes()) }; }
function ahoraMin_() { const t = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm').split(' '); return aMin_(t[0], t[1]); }
function diaSemana_(fecha) { const f = String(fecha).split('-').map(Number); return new Date(Date.UTC(f[0], f[1] - 1, f[2])).getUTCDay(); } // 0 = domingo
function validaFecha_(f) { return /^\d{4}-\d{2}-\d{2}$/.test(String(f)); }
function validaHora_(h) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(h)); }
function claveSlot_(recurso, min) { const t = deMin_(min); return recurso + '|' + t.fecha + '|' + t.hora; }

// ── Disponibilidad ───────────────────────────────────────────────
// Devuelve los inicios libres de un recurso/servicio para una fecha.
// Cupo: personas por horario. Servicio individual = 1 (un turno por tramo). Clase = cupo > 1: cada fila de «horarios» es UNA clase que empieza en «desde».
function cupoDe_(serv) { const n = Math.floor(Number(serv && serv.cupo)); return n > 1 ? Math.min(n, 500) : 1; }
// Puestos de atención (sillas, camillas, cabinas): tope de turnos a la vez en toda una actividad, sin importar el profesional.
function puestosDe_(c, serv) { const a = String((serv && serv.actividad) || ''); const n = Math.floor(Number(c['puestos_' + a])); return a && n > 0 ? { act: a, n: Math.min(n, 100) } : null; }
function inicioLibres_(c, serv, recursoId, fecha, ocupados, horarios, bloqueos, conLugares) {
  const out = [], dur = Number(serv.duracion_min), paso = c.paso_min, cupo = cupoDe_(serv);
  const dow = diaSemana_(fecha), ahora = ahoraMin_(), lim = cupo > 1 ? null : puestosDe_(c, serv);
  const minInicio = ahora + c.anticipacion_min_horas * 60, maxInicio = ahora + c.ventana_dias * 1440;
  horarios.filter(h => String(h.recurso_id) === String(recursoId) && Number(h.dia_semana) === dow).forEach(h => {
    const d = aMin_(fecha, h.desde), ha = aMin_(fecha, h.hasta);
    for (let ini = d; ini + dur <= ha; ini += (cupo > 1 ? 1e9 : paso)) { // clase: un solo inicio por fila
      if (ini < minInicio || ini > maxInicio) continue;
      let libre = true;
      let usados = 0;
      for (let t = ini; t < ini + dur; t += paso) { const u = ocupados[claveSlot_(recursoId, t)] || 0; if (u > usados) usados = u; if (u >= cupo) { libre = false; break; } if (lim && (ocupados[claveSlot_('P_' + lim.act, t)] || 0) >= lim.n) { libre = false; break; } }
      if (libre && enBloqueo_(bloqueos, recursoId, ini, ini + dur)) libre = false;
      if (libre) { const hh = deMin_(ini).hora; out.push(hh); if (conLugares) conLugares[hh] = cupo - usados; }
    }
  });
  return out;
}
function enBloqueo_(bloqueos, recursoId, ini, fin) {
  return bloqueos.some(b => (String(b.recurso_id) === String(recursoId) || String(b.recurso_id) === '*' || String(b.recurso_id) === '') && ini < bloqueoMin_(b.hasta, true) && fin > bloqueoMin_(b.desde, false));
}
function bloqueoMin_(v, fin) { const s = String(v); const p = s.split(' '); return aMin_(p[0], p[1] || (fin ? '23:59' : '00:00')); }

function mapaOcupados_() {
  const m = {};
  leerHoja_(HOJAS.slots).forEach(s => { const k = String(s.clave); m[k] = (m[k] || 0) + 1; }); // cuenta cuántos turnos ocupan cada tramo (clases con cupo)
  return m;
}

// Sede donde atiende el profesional a esa fecha y hora (según la franja de «Horarios de atención»); '' si no hay sedes.
function sedeDe_(horarios, recursoId, fecha, hora) {
  const dow = diaSemana_(fecha), t = aMin_(fecha, hora);
  const h = horarios.find(x => String(x.recurso_id) === String(recursoId) && Number(x.dia_semana) === dow && aMin_(fecha, x.desde) <= t && t < aMin_(fecha, x.hasta));
  return h ? String(h.sede || '') : '';
}
// Solo enlaces https (el enlace de cobro lo carga la Dirección; nunca se acepta otro tipo).
// Actividades de salud (consultorio médico, psicología, nutrición/kinesiología): sin comentario libre en la reserva pública (datos sensibles).
function esSalud_(c) { return lista_(c.actividades).some(a => ['medico', 'psicologia', 'consultorio', 'odontologia'].indexOf(a) > -1); }
function urlSegura_(v) { v = String(v || '').trim(); return /^https:\/\/[^\s<>"']{4,300}$/.test(v) ? v : ''; }
function horariosLibres_(p) {
  const c = config_();
  const serv = activos_(HOJAS.servicios).find(s => String(s.id) === String(p.servicio_id));
  if (!serv) throw falla_('servicio_invalido');
  if (!validaFecha_(p.desde)) throw falla_('fecha_invalida');
  const dias = Math.min(Math.max(Number(p.dias) || 7, 1), 31);
  const recs = (p.recurso_id ? [String(p.recurso_id)] : lista_(serv.recursos)).filter(r => lista_(serv.recursos).indexOf(r) > -1);
  const ocupados = mapaOcupados_(), horarios = leerHoja_(HOJAS.horarios), bloqueos = leerHoja_(HOJAS.bloqueos);
  const res = [];
  for (let i = 0; i < dias; i++) {
    const f = deMin_(aMin_(p.desde, '00:00') + i * 1440).fecha;
    const porRec = {}, lug = {};
    recs.forEach(r => { const l = {}; const h = inicioLibres_(c, serv, r, f, ocupados, horarios, bloqueos, l); if (h.length) { porRec[r] = h; lug[r] = l; } });
    if (Object.keys(porRec).length) {
      const dia = cupoDe_(serv) > 1 ? { fecha: f, recursos: porRec, lugares: lug } : { fecha: f, recursos: porRec };
      if (lista_(c.sedes).length) { dia.sedes = {}; Object.keys(porRec).forEach(r => { dia.sedes[r] = {}; porRec[r].forEach(hh => { const sd = sedeDe_(horarios, r, f, hh); if (sd) dia.sedes[r][hh] = sd; }); }); }
      res.push(dia);
    }
  }
  return { ok: true, dias: res };
}

// ── Núcleo: ocupar horario (con cerrojo) ─────────────────────────
function ocuparYGuardar_(datos, opciones) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try {
    const c = config_();
    const serv = activos_(HOJAS.servicios).find(s => String(s.id) === String(datos.servicio_id));
    if (!serv) throw falla_('servicio_invalido');
    if (!validaFecha_(datos.fecha) || !validaHora_(datos.hora)) throw falla_('fecha_invalida');
    const dur = Number(serv.duracion_min), ini = aMin_(datos.fecha, datos.hora);
    if (ini % c.paso_min !== 0) throw falla_('horario_invalido');
    const ocup = mapaOcupados_();
    if (!datos.recurso_id || datos.recurso_id === 'auto') datos.recurso_id = elegirProfesional_(c, serv, datos, ocup); // «cualquiera»: el que esté libre y tenga menos turnos ese día
    if (lista_(serv.recursos).indexOf(String(datos.recurso_id)) < 0) throw falla_('recurso_invalido');
    if (!activos_(HOJAS.recursos).some(r => String(r.id) === String(datos.recurso_id))) throw falla_('recurso_invalido');
    const horariosHoja = leerHoja_(HOJAS.horarios);
    datos.sede = lista_(c.sedes).length ? sedeDe_(horariosHoja, datos.recurso_id, datos.fecha, datos.hora) : '';
    const libres = inicioLibres_(c, serv, datos.recurso_id, datos.fecha, ocup, horariosHoja, leerHoja_(HOJAS.bloqueos));
    const fuerza = opciones && opciones.forzar;
    if (!fuerza) { if (libres.indexOf(datos.hora) < 0) throw falla_(horaOcupada_(datos, dur, c, ocup, cupoDe_(serv), cupoDe_(serv) > 1 ? null : puestosDe_(c, serv)) ? 'horario_ocupado' : 'fuera_de_horario'); }
    else if (horaOcupada_(datos, dur, c, ocup, cupoDe_(serv))) throw falla_('horario_ocupado');
    const id = 'T' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    const codigo = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    const filaSlots = [];
    const lim = cupoDe_(serv) > 1 ? null : puestosDe_(c, serv);
    for (let t = ini; t < ini + dur; t += c.paso_min) { filaSlots.push([claveSlot_(datos.recurso_id, t), id]); if (lim) filaSlots.push([claveSlot_('P_' + lim.act, t), id]); }
    const ahora = new Date().toISOString();
    const t = Object.assign({ id: id, codigo: codigo, duracion_min: dur, creado: ahora, actualizado: ahora, avisado: '' }, datos);
    agregarFila_(HOJAS.turnos, COL_TURNOS, t);
    const hs = obtenerHoja_(HOJAS.slots);
    asegurarColumnas_(hs, ['clave', 'turno_id']);
    filaSlots.forEach(f => hs.appendRow(f));
    return t;
  } finally { lock.releaseLock(); }
}
// Elige, entre los profesionales del servicio, uno libre en ese horario (respeta los puestos). Reparte: prefiere al que tiene menos turnos ese día.
function elegirProfesional_(c, serv, datos, ocup) {
  const horarios = leerHoja_(HOJAS.horarios), bloqueos = leerHoja_(HOJAS.bloqueos), activos = activos_(HOJAS.recursos).map(r => String(r.id));
  const cand = lista_(serv.recursos).filter(r => activos.indexOf(r) > -1).filter(r => inicioLibres_(c, serv, r, datos.fecha, ocup, horarios, bloqueos).indexOf(datos.hora) > -1);
  if (!cand.length) throw falla_('horario_ocupado');
  const carga = r => { let n = 0; Object.keys(ocup).forEach(k => { if (k.indexOf(r + '|' + datos.fecha + '|') === 0) n += ocup[k]; }); return n; };
  cand.sort((a, b) => carga(a) - carga(b));
  return cand[0];
}
function horaOcupada_(d, dur, c, ocup, cupo, lim) {
  const ini = aMin_(d.fecha, d.hora), tope = cupo || 1;
  for (let t = ini; t < ini + dur; t += c.paso_min) { if ((ocup[claveSlot_(d.recurso_id, t)] || 0) >= tope) return true; if (lim && (ocup[claveSlot_('P_' + lim.act, t)] || 0) >= lim.n) return true; }
  return false;
}
function liberarSlots_(turnoId) { // se llama dentro del cerrojo
  const sh = obtenerHoja_(HOJAS.slots), datos = sh.getDataRange().getValues();
  for (let i = datos.length - 1; i >= 1; i--) if (String(datos[i][1]) === String(turnoId)) sh.deleteRow(i + 1);
}

// ── Reserva pública ──────────────────────────────────────────────
function reservar_(p) {
  if (p.web) return { ok: true, codigo: 'x' }; // campo trampa: un robot lo completa
  const c = config_();
  const nombre = limpiar_(p.nombre, 80), tel = String(p.tel || '').replace(/[^\d+]/g, '').slice(0, 20), email = limpiar_(p.email, 80);
  if (nombre.length < 2) throw falla_('falta_nombre');
  if (conEnlace_(nombre) || conEnlace_(p.sujeto_nombre)) throw falla_('nombre_invalido');
  if (tel.length < 6) throw falla_('falta_telefono');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw falla_('email_invalido');
  if (!p.consentimiento) throw falla_('falta_consentimiento');
  const cache = CacheService.getScriptCache(), kT = 'res_' + NEG_ + '_' + tel;
  const n = Number(cache.get(kT) || 0);
  if (n >= MAX_RESERVAS_TEL_DIA) throw falla_('demasiadas_reservas');
  const sv = activos_(HOJAS.servicios).find(x => String(x.id) === String(p.servicio_id));
  if (!sv || String(sv.publico).toLowerCase() === 'no') throw falla_('servicio_invalido');
  if (!contarHora_('rh_' + NEG_, MAX_RESERVAS_HORA, true) || !contarDia_([['r_' + NEG_, MAX_RESERVAS_DIA]], true)) throw falla_('sistema_ocupado');
  const estado = c.modo_reserva === 'inmediata' ? 'Confirmado' : 'Por confirmar';
  const t = ocuparYGuardar_({ estado: estado, fecha: p.fecha, hora: p.hora, recurso_id: p.recurso_id, servicio_id: p.servicio_id, contacto_nombre: nombre, contacto_tel: tel, contacto_email: email, sujeto_nombre: limpiar_(p.sujeto_nombre, 60), sujeto_tipo: limpiar_(p.sujeto_tipo, 30), nota: esSalud_(c) ? '' : limpiar_(p.nota, 300), origen: 'web', consentimiento: 'si' });
  cache.put(kT, String(n + 1), 21600); contarHora_('rh_' + NEG_, MAX_RESERVAS_HORA); contarDia_([['r_' + NEG_, MAX_RESERVAS_DIA]]); // solo cuentan las reservas que se concretaron
  if (email && puedeAvisar_(email)) avisoCorreo_(t, estado === 'Confirmado' ? 'confirmado' : 'recibido', c);
  const rr = activos_(HOJAS.recursos).find(x => String(x.id) === String(t.recurso_id));
  return { ok: true, codigo: t.codigo, estado: estado, fecha: t.fecha, hora: t.hora, profesional: rr ? rr.nombre : '', sede: t.sede || '' };
}
// Un nombre no lleva direcciones web: viaja en los correos que salen a nombre del centro.
function conEnlace_(v) { return /:\/\/|www\.|[^\s@]+\.(com|net|org|info|ar|io|app|xyz|link|site|online|top|ly|me|co|gl|shop|club)(\b|\/)/i.test(String(v || '')); }
// Contadores con tope. Con «solo mirar» no suman: dicen si queda lugar. Con cerrojo, para que dos pedidos juntos no cuenten como uno.
// Los topes por día van en Propiedades (la caché dura 6 horas como máximo); una sola propiedad, que se reinicia cada día.
function contarHora_(clave, tope, soloMirar) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return false;
  try {
    const cache = CacheService.getScriptCache(), k = clave + '_' + Math.floor(Date.now() / 3600000), n = Number(cache.get(k) || 0);
    if (n >= tope) return false;
    if (soloMirar) return true;
    cache.put(k, String(n + 1), 3700); return true;
  } finally { lock.releaseLock(); }
}
function contarDia_(topes, soloMirar) { // topes: [[clave, máximo], …]; suma en todos o en ninguno
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return false;
  try {
    const props = PropertiesService.getScriptProperties(), d = deMin_(ahoraMin_()).fecha;
    let x = {}; try { x = JSON.parse(props.getProperty('TOPES_DIA') || '{}'); } catch (e) {}
    if (x.d !== d) x = { d: d, n: {} };
    if (topes.some(t => (x.n[t[0]] || 0) >= t[1])) return false;
    if (soloMirar) return true;
    topes.forEach(t => { x.n[t[0]] = (x.n[t[0]] || 0) + 1; });
    props.setProperty('TOPES_DIA', JSON.stringify(x)); return true;
  } catch (e) { console.warn('topes: ' + e); return false; } finally { lock.releaseLock(); }
}
function puedeAvisar_(email) {
  const h = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(email.toLowerCase(), 'destino')).slice(0, 12);
  return contarDia_([['c_' + h, MAX_CORREOS_DESTINO_DIA], ['m_' + NEG_, MAX_CORREOS_CENTRO_DIA], ['m*', MAX_CORREOS_WEB_DIA]]);
}
function limpiar_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); }

function turnoPorCodigo_(codigo) {
  if (!codigo || String(codigo).length < 12) return null;
  return leerHoja_(HOJAS.turnos).find(t => String(t.codigo) === String(codigo)) || null;
}
function verTurno_(p) {
  const t = turnoPorCodigo_(p.codigo); if (!t) throw falla_('turno_no_encontrado');
  const serv = leerHoja_(HOJAS.servicios).find(s => String(s.id) === String(t.servicio_id)) || {};
  const rec = leerHoja_(HOJAS.recursos).find(r => String(r.id) === String(t.recurso_id)) || {};
  const c = config_();
  return { ok: true, turno: { estado: t.estado, fecha: t.fecha, hora: t.hora, servicio: serv.nombre, profesional: rec.nombre, sede: t.sede || '', sujeto: t.sujeto_nombre, puede_cancelar: puedeCancelar_(t, c) }, negocio: { nombre: c.nombre, telefono: c.telefono } };
}
function puedeCancelar_(t, c) { return ESTADOS_ACTIVOS.indexOf(t.estado) > -1 && aMin_(t.fecha, t.hora) - ahoraMin_() >= c.cancelacion_limite_horas * 60; }
function cancelarTurno_(p) {
  const t = turnoPorCodigo_(p.codigo); if (!t) throw falla_('turno_no_encontrado');
  if (!puedeCancelar_(t, config_())) throw falla_(ESTADOS_ACTIVOS.indexOf(t.estado) > -1 ? 'fuera_de_plazo' : 'estado_invalido');
  cambiarEstadoInterno_(t.id, 'Cancelado', 'Cancelado por el socio');
  return { ok: true };
}

// ── Cambios de estado (cerrojo) ──────────────────────────────────
function cambiarEstadoInterno_(id, nuevo, motivo) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try {
    const sh = obtenerHoja_(HOJAS.turnos), fila = buscarFila_(sh, id);
    if (fila < 0) throw falla_('turno_no_encontrado');
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
    const val = k => sh.getRange(fila, headers.indexOf(k) + 1);
    const actual = String(val('estado').getValue());
    if (TRANSICIONES[actual].indexOf(nuevo) < 0) throw falla_('estado_invalido');
    if (nuevo === 'No vino' && aMin_(String(val('fecha').getValue()), String(val('hora').getValue())) > ahoraMin_()) throw falla_('aun_no_es_la_hora');
    val('estado').setValue(nuevo);
    if (motivo) val('motivo_cancelacion').setValue(valorCelda_('motivo_cancelacion', motivo));
    val('actualizado').setValue(new Date().toISOString());
    if (nuevo === 'Cancelado' || nuevo === 'No vino' || nuevo === 'Reprogramado') liberarSlots_(id);
    return true;
  } finally { lock.releaseLock(); }
}

// ── Personal ─────────────────────────────────────────────────────
function recursoDe_(u) { const r = leerHoja_(HOJAS.recursos).find(x => String(x.usuario_email).toLowerCase() === String(u.email).toLowerCase()); return r ? String(r.id) : null; }
function puedeVer_(u, t) { return ROLES_AGENDA_TOTAL.indexOf(u.rol) > -1 || (u.rol === 'Profesional' && recursoDe_(u) === String(t.recurso_id)); }

function agenda_(p, u) {
  if (!validaFecha_(p.desde) || !validaFecha_(p.hasta)) throw falla_('fecha_invalida');
  const servs = leerHoja_(HOJAS.servicios);
  const turnos = leerHoja_(HOJAS.turnos).filter(t => t.fecha >= p.desde && t.fecha <= p.hasta && puedeVer_(u, t)).map(t => {
    const s = servs.find(x => String(x.id) === String(t.servicio_id)) || {};
    return Object.assign({}, t, { servicio: s.nombre });
  });
  return { ok: true, turnos: turnos, recursos: leerHoja_(HOJAS.recursos), servicios: servs, bloqueos: leerHoja_(HOJAS.bloqueos), config: config_() };
}
function crearTurno_(p, u) {
  if (u.rol === 'Profesional' && recursoDe_(u) !== String(p.recurso_id)) throw falla_('sin_permiso');
  const t = ocuparYGuardar_({ estado: 'Confirmado', fecha: p.fecha, hora: p.hora, recurso_id: p.recurso_id, servicio_id: p.servicio_id, cliente_id: limpiar_(p.cliente_id, 40), cliente_nombre: limpiar_(p.cliente_nombre, 80), contacto_nombre: limpiar_(p.nombre, 80), contacto_tel: String(p.tel || '').replace(/[^\d+]/g, '').slice(0, 20), contacto_email: limpiar_(p.email, 80), sujeto_nombre: limpiar_(p.sujeto_nombre, 60), sujeto_tipo: limpiar_(p.sujeto_tipo, 30), nota: limpiar_(p.nota, 300), origen: 'recepcion', consentimiento: p.consentimiento ? 'si' : '' }, { forzar: !!p.forzar && ROLES_AGENDA_TOTAL.indexOf(u.rol) > -1 });
  return { ok: true, id: t.id, codigo: t.codigo };
}
// Historial de un cliente (por ficha o, si no tiene, por teléfono). Solo lo que el usuario puede ver.
function historial_(p, u) {
  const cid = limpiar_(p.cliente_id, 40), tel = String(p.tel || '').replace(/[^\d]/g, '');
  if (!cid && tel.length < 6) throw falla_('falta_cliente');
  const servs = leerHoja_(HOJAS.servicios);
  const lista = leerHoja_(HOJAS.turnos).filter(t => puedeVer_(u, t) && ((cid && String(t.cliente_id) === cid) || (!cid && String(t.contacto_tel).replace(/[^\d]/g, '') === tel)))
    .sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora)).slice(0, 60)
    .map(t => ({ id: t.id, fecha: t.fecha, hora: t.hora, estado: t.estado, servicio: (servs.find(x => String(x.id) === String(t.servicio_id)) || {}).nombre, sujeto: t.sujeto_nombre, recurso_id: t.recurso_id }));
  return { ok: true, turnos: lista };
}
// Vincula el turno con una ficha de DOMino Profesional; los otros turnos del mismo teléfono sin ficha quedan vinculados también.
function vincularCliente_(p, u) {
  const t = turnoPorId_(p.id); if (!t) throw falla_('turno_no_encontrado');
  if (!puedeVer_(u, t)) throw falla_('sin_permiso');
  const cid = limpiar_(p.cliente_id, 40), nom = limpiar_(p.cliente_nombre, 80); if (!cid) throw falla_('falta_cliente');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try {
    const sh = obtenerHoja_(HOJAS.turnos), h = asegurarColumnas_(sh, COL_TURNOS), iId = h.indexOf('id'), iC = h.indexOf('cliente_id'), iN = h.indexOf('cliente_nombre'), iT = h.indexOf('contacto_tel');
    const d = sh.getDataRange().getValues(), tel = String(t.contacto_tel).replace(/[^\d]/g, ''); let n = 0;
    for (let i = 1; i < d.length; i++) {
      const propio = String(d[i][iId]) === String(t.id), mismoTel = tel.length >= 6 && String(d[i][iT]).replace(/[^\d]/g, '') === tel && !d[i][iC];
      if (propio || mismoTel) { sh.getRange(i + 1, iC + 1).setValue(valorCelda_('cliente_id', cid)); sh.getRange(i + 1, iN + 1).setValue(valorCelda_('cliente_nombre', nom)); n++; }
    }
    return { ok: true, vinculados: n };
  } finally { lock.releaseLock(); }
}
function turnoPorId_(id) { return leerHoja_(HOJAS.turnos).find(t => String(t.id) === String(id)); }
function cambiarEstado_(p, u) {
  const t = turnoPorId_(p.id); if (!t) throw falla_('turno_no_encontrado');
  if (!puedeVer_(u, t)) throw falla_('sin_permiso');
  if (ESTADOS.indexOf(p.estado) < 0 || p.estado === 'Reprogramado') throw falla_('estado_invalido');
  cambiarEstadoInterno_(t.id, p.estado, p.estado === 'Cancelado' ? limpiar_(p.motivo || 'Cancelado por el negocio', 200) : '');
  if (p.estado === 'Confirmado') avisoCorreo_(turnoPorId_(t.id), 'confirmado', config_());
  return { ok: true };
}
function reprogramar_(p, u) {
  const t = turnoPorId_(p.id); if (!t) throw falla_('turno_no_encontrado');
  if (!puedeVer_(u, t)) throw falla_('sin_permiso');
  if (ESTADOS_ACTIVOS.indexOf(t.estado) < 0) throw falla_('estado_invalido');
  // primero se reserva el nuevo horario; recién después se libera el viejo
  const nuevo = ocuparYGuardar_({ estado: 'Confirmado', fecha: p.fecha, hora: p.hora, recurso_id: p.recurso_id || t.recurso_id, servicio_id: t.servicio_id, cliente_id: t.cliente_id, contacto_nombre: t.contacto_nombre, contacto_tel: String(t.contacto_tel), contacto_email: t.contacto_email, sujeto_nombre: t.sujeto_nombre, sujeto_tipo: t.sujeto_tipo, nota: t.nota, reprogramado_de: t.id, origen: t.origen, consentimiento: t.consentimiento });
  cambiarEstadoInterno_(t.id, 'Cancelado', 'Reprogramado'); // TRANSICIONES no permite 'Reprogramado' directo desde activos
  marcarReprogramado_(t.id);
  return { ok: true, id: nuevo.id, codigo: nuevo.codigo };
}
function marcarReprogramado_(id) {
  const sh = obtenerHoja_(HOJAS.turnos), fila = buscarFila_(sh, id);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  sh.getRange(fila, headers.indexOf('estado') + 1).setValue('Reprogramado');
}
function guardarBloqueo_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try { agregarFila_(HOJAS.bloqueos, ['id', 'recurso_id', 'desde', 'hasta', 'motivo'], { id: 'B' + Utilities.getUuid().slice(0, 8), recurso_id: p.recurso_id || '*', desde: p.desde, hasta: p.hasta, motivo: limpiar_(p.motivo, 100) }); }
  finally { lock.releaseLock(); }
  return { ok: true };
}

// ── Recordatorios ────────────────────────────────────────────────
function mananaTxt_() { return deMin_(ahoraMin_() + 1440).fecha; }
function recordatoriosManana_(p, u) {
  const m = mananaTxt_(), servs = leerHoja_(HOJAS.servicios), c = config_();
  const lista = leerHoja_(HOJAS.turnos).filter(t => t.fecha === m && ESTADOS_ACTIVOS.indexOf(t.estado) > -1 && puedeVer_(u, t)).sort((a, b) => String(a.hora).localeCompare(String(b.hora))).map(t => {
    const s = servs.find(x => String(x.id) === String(t.servicio_id)) || {};
    return { id: t.id, hora: t.hora, nombre: t.contacto_nombre, tel: String(t.contacto_tel), sujeto: t.sujeto_nombre, servicio: s.nombre, avisado: t.avisado,
      mensaje: 'Hola ' + t.contacto_nombre + ', le recordamos su turno de mañana a las ' + t.hora + ' en ' + (t.sede ? c.nombre + ' (sede ' + t.sede + ')' : c.nombre) + (t.sujeto_nombre ? ' (' + t.sujeto_nombre + ')' : '') + '. Si no puede venir, avísenos. ¡Gracias!' };
  });
  return { ok: true, fecha: m, turnos: lista };
}
function marcarAvisado_(p, u) {
  const t = turnoPorId_(p.id); if (!t || !puedeVer_(u, t)) throw falla_('sin_permiso');
  const sh = obtenerHoja_(HOJAS.turnos), fila = buscarFila_(sh, t.id);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim().toLowerCase());
  sh.getRange(fila, headers.indexOf('avisado') + 1).setValue(p.via === 'correo' ? 'correo' : 'whatsapp');
  return { ok: true };
}
// Disparador diario (configurarDisparador): correo automático a quien dio su correo y consintió
function enviarRecordatorios() {
  const centros = directorio_();
  if (!centros.length) return recordatoriosCentro_();
  centros.forEach(c => { try { NEG_ = c.nid; LIBROS_ = {}; MEMO_ = {}; recordatoriosCentro_(); } catch (e) { console.error('recordatorios ' + c.nid + ': ' + (e && e.message)); } });
  NEG_ = '';
}
function recordatoriosCentro_() {
  limpiarSlotsViejos_();
  const c = config_(), m = mananaTxt_();
  leerHoja_(HOJAS.turnos).filter(t => t.fecha === m && ESTADOS_ACTIVOS.indexOf(t.estado) > -1 && t.contacto_email && t.consentimiento === 'si' && !t.avisado).forEach(t => {
    if (MailApp.getRemainingDailyQuota() < 5) return;
    if (avisoCorreo_(t, 'recordatorio', c)) { const sh = obtenerHoja_(HOJAS.turnos), fila = buscarFila_(sh, t.id), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x).trim().toLowerCase()); sh.getRange(fila, h.indexOf('avisado') + 1).setValue('correo'); }
  });
}
// Los tramos de días pasados ya no sirven para bloquear: se quitan para que la hoja «slots» no crezca.
function limpiarSlotsViejos_() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const sh = obtenerHoja_(HOJAS.slots), d = sh.getDataRange().getValues(), hoy = deMin_(ahoraMin_()).fecha;
    for (let i = d.length - 1; i >= 1; i--) { const f = String(d[i][0]).split('|')[1]; if (f && f < hoy) sh.deleteRow(i + 1); }
  } finally { lock.releaseLock(); }
}
function configurarDisparador() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'enviarRecordatorios').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarRecordatorios').timeBased().everyDays(1).atHour(18).create();
}
function avisoCorreo_(t, tipo, c) {
  if (!t || !t.contacto_email || t.consentimiento !== 'si') return false;
  const asunto = { recibido: 'Recibimos su solicitud de turno', confirmado: 'Turno confirmado', recordatorio: 'Recordatorio de turno de mañana' }[tipo];
  const cuerpo = 'Hola ' + t.contacto_nombre + ',\n\n' + ({ recibido: 'recibimos su solicitud para el ' + t.fecha + ' a las ' + t.hora + (t.sede ? ' (' + t.sede + ')' : '') + '. Le confirmaremos a la brevedad.', confirmado: 'su turno quedó confirmado para el ' + t.fecha + ' a las ' + t.hora + (t.sede ? ' en ' + t.sede : '') + '.', recordatorio: 'le recordamos su turno de mañana (' + t.fecha + ') a las ' + t.hora + (t.sede ? ' en ' + t.sede : '') + '.' }[tipo]) + '\n\n' + c.nombre + (c.telefono ? ' · ' + c.telefono : '');
  try { MailApp.sendEmail(t.contacto_email, asunto, cuerpo); return true; } catch (e) { console.warn('Correo no enviado: ' + e); return false; }
}

// ── Usuarios, claves y sesión (mismo esquema que el Hub de X5) ───
function iguales_(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function esHashClave_(v) { return /^h1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(String(v)); }
function huellaClave_(sal, clave) {
  let h = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(clave), sal)).replace(/=+$/, '');
  for (let i = 0; i < HASH_VUELTAS; i++) h = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(h + String(clave), sal)).replace(/=+$/, '');
  return h;
}
function hashClave_(clave) { const sal = Utilities.getUuid().replace(/-/g, ''); return 'h1$' + sal + '$' + huellaClave_(sal, clave); }
function claveCorrecta_(guardada, ingresada) {
  if (esHashClave_(guardada)) { const x = String(guardada).split('$'); return iguales_(x[2], huellaClave_(x[1], ingresada)); }
  return iguales_(guardada, ingresada);
}
function protegerClaves() { // ejecutar una vez, o se protegen solas en el primer ingreso
  const sh = obtenerHoja_(HOJAS.usuarios), d = sh.getDataRange().getValues(), h = d[0].map(x => String(x).trim().toLowerCase()), iC = h.indexOf('clave');
  for (let i = 1; i < d.length; i++) if (d[i][iC] !== '' && !esHashClave_(d[i][iC])) sh.getRange(i + 1, iC + 1).setValue(hashClave_(d[i][iC]));
}
function guardarClave_(email, valor) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = obtenerHoja_(HOJAS.usuarios), d = sh.getDataRange().getValues(), h = d[0].map(x => String(x).trim().toLowerCase()), iE = h.indexOf('email'), iC = h.indexOf('clave');
    for (let i = 1; i < d.length; i++) if (String(d[i][iE]).toLowerCase() === String(email).toLowerCase()) { sh.getRange(i + 1, iC + 1).setValue(valor); return; }
  } finally { lock.releaseLock(); }
}
function usuarioLimpio_(u) { return { nombre: u.nombre, email: u.email, rol: u.rol, recurso_id: recursoDe_(u) }; }
function login_(email, clave) {
  email = String(email || '').trim().toLowerCase();
  const cache = CacheService.getScriptCache(), k = 'intentos_' + NEG_ + '_' + Utilities.base64EncodeWebSafe(email).slice(0, 60);
  const n = Number(cache.get(k) || 0);
  if (n >= MAX_INTENTOS_LOGIN) return { ok: false, error: 'demasiados_intentos' };
  const u = leerHoja_(HOJAS.usuarios).find(x => String(x.email).toLowerCase() === email);
  if (!u || String(u.estado) !== 'Activo' || ROLES.indexOf(u.rol) < 0) { cache.put(k, String(n + 1), MIN_BLOQUEO_LOGIN * 60); return { ok: false, error: 'usuario_invalido' }; }
  if (!claveCorrecta_(u.clave, clave)) { cache.put(k, String(n + 1), MIN_BLOQUEO_LOGIN * 60); return { ok: false, error: 'clave_incorrecta' }; }
  cache.remove(k);
  if (!esHashClave_(u.clave)) { try { guardarClave_(u.email, hashClave_(clave)); } catch (e) {} }
  return { ok: true, token: firmarToken_(email, Date.now() + DIAS_TOKEN * 86400000), usuario: usuarioLimpio_(u) };
}
function firmarToken_(email, exp) { const pl = Utilities.base64EncodeWebSafe(Utilities.newBlob((NEG_ ? NEG_ + '|' : '') + email + '|' + exp).getBytes()); return pl + '.' + firma_(pl); }
function validarToken_(token) {
  const x = String(token || '').split('.');
  if (x.length !== 2 || !iguales_(firma_(x[0]), x[1])) return null;
  const t = Utilities.newBlob(Utilities.base64DecodeWebSafe(x[0])).getDataAsString().split('|');
  // formatos: [email, exp] (planilla del script) · [nid, email, exp] (centro, usuario de su planilla) · ['f', nid, rol, nombre, email, exp] (cuenta de Firebase)
  const exp = Number(t[t.length - 1]);
  if (!exp || Date.now() > exp) return null;
  if (t[0] === 'f' && t.length === 6) { usarNegocio_(t[1]); return { nombre: t[3], email: t[4], rol: t[2], estado: 'Activo' }; }
  let email;
  if (t.length === 3) { usarNegocio_(t[0]); email = t[1]; } else if (t.length === 2) email = t[0]; else return null;
  const u = leerHoja_(HOJAS.usuarios).find(y => String(y.email).toLowerCase() === email);
  return u && String(u.estado) === 'Activo' ? u : null; // baja = sesión cortada
}
function firma_(texto) {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('TOKEN_SECRET', s); }
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, s)).replace(/=+$/, '');
}

// ── Utilidades de hoja ───────────────────────────────────────────
function obtenerHoja_(n) { const s = libro_().getSheetByName(n); if (!s) throw new Error('No existe la hoja ' + n); return s; }
// Hojas que casi no cambian: caché de 60 s (y memo dentro del pedido). turnos y slots se leen siempre frescos.
const HOJAS_CACHE = ['config', 'recursos', 'servicios', 'horarios', 'bloqueos'];
var MEMO_ = {};
function leerHoja_(n) {
  if (HOJAS_CACHE.indexOf(n) < 0) return leerHojaDirecto_(n);
  if (MEMO_[n]) return MEMO_[n];
  const cache = CacheService.getScriptCache(), k = 'h_' + NEG_ + '_' + n, g = cache.get(k);
  if (g) { try { return MEMO_[n] = JSON.parse(g); } catch (e) {} }
  const datos = leerHojaDirecto_(n);
  try { const t = JSON.stringify(datos); if (t.length < 90000) cache.put(k, t, 60); } catch (e) {}
  return MEMO_[n] = datos;
}
function invalidarHoja_(n) { delete MEMO_[n]; try { CacheService.getScriptCache().remove('h_' + NEG_ + '_' + n); } catch (e) {} }
function limpiarCache() { HOJAS_CACHE.forEach(invalidarHoja_); } // ejecutar a mano si se editó la planilla y no se quiere esperar 60 s
function leerHojaDirecto_(n) {
  const sh = libro_().getSheetByName(n); if (!sh) return [];
  const d = sh.getDataRange().getValues(); if (d.length <= 1) return [];
  const tz = Session.getScriptTimeZone(), h = d.shift().map(x => String(x).trim().toLowerCase());
  return d.filter(r => r.some(c => c !== '' && c !== null)).map(r => { const o = {}; h.forEach((k, i) => { if (k) o[k] = normalizar_(r[i], tz, k); }); return o; });
}
function normalizar_(v, tz, campo) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (v.getFullYear() < 1901) return Utilities.formatDate(v, tz, 'HH:mm');
    return campo === 'creado' || campo === 'actualizado' ? v.toISOString() : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  }
  return v;
}
function asegurarColumnas_(sh, esperadas) {
  let h = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(x => String(x).trim().toLowerCase()) : [];
  const falta = esperadas.filter(c => h.indexOf(c) < 0);
  if (falta.length) { sh.getRange(1, h.length + 1, 1, falta.length).setValues([falta]); h = h.concat(falta); }
  return h;
}
function buscarFila_(sh, id) { const n = sh.getLastRow() - 1; if (n < 1) return -1; const v = sh.getRange(2, 1, n, 1).getValues(); for (let i = 0; i < v.length; i++) if (String(v[i][0]) === String(id)) return i + 2; return -1; }
function valorCelda_(campo, v) {
  if (v === undefined || v === null) return '';
  let s = String(v);
  if (/^[=+\-@]/.test(s) && campo !== 'desde' && campo !== 'hasta') s = "'" + s; // anti fórmulas
  if (CAMPOS_TEXTO.indexOf(campo) > -1 && s !== '' && s[0] !== "'") s = "'" + s;
  return s;
}
function agregarFila_(hoja, columnas, obj) {
  const sh = obtenerHoja_(hoja), h = asegurarColumnas_(sh, columnas);
  sh.appendRow(h.map(k => valorCelda_(k, obj[k])));
  invalidarHoja_(hoja);
}
// ── Actividades del negocio (Bienestar) ─────────────────────────
// El catálogo sale de turnos/catalogo-actividades.json (única fuente). NO editar a mano entre las marcas:
// correr «node alta/sincronizar-catalogo.js» en la copia del código.
// <CATALOGO>
const CATALOGO_ = {"version":1,"actividades":[{"id":"gimnasio","nombre":"Gimnasio y musculación","texto":"Sala de musculación, planes mensuales y evaluaciones.","persona":"socio","recurso":{"nombre":"Evaluación física","tipo":"profesional"},"servicios":[{"nombre":"Evaluación física inicial","duracion_min":60},{"nombre":"Plan de entrenamiento personalizado","duracion_min":60},{"nombre":"Entrenamiento personal","duracion_min":60}],"horarios":[{"dias":[1,2,3,4,5],"desde":"09:00","hasta":"13:00"},{"dias":[1,2,3,4,5],"desde":"16:00","hasta":"20:00"}]},{"id":"clases","nombre":"Clases grupales","texto":"Funcional, spinning, zumba y otras clases con cupos.","persona":"alumno","clases":[{"nombre":"Funcional","cupo":15,"duracion_min":60,"sala":"Sala funcional","horarios":[{"dias":[1,3,5],"desde":"08:00","hasta":"09:00"},{"dias":[1,3,5],"desde":"19:00","hasta":"20:00"}]},{"nombre":"Spinning","cupo":20,"duracion_min":60,"sala":"Sala de spinning","horarios":[{"dias":[2,4],"desde":"08:00","hasta":"09:00"},{"dias":[1,2,3,4,5],"desde":"20:00","hasta":"21:00"}]},{"nombre":"Zumba","cupo":25,"duracion_min":60,"sala":"Salón de baile","horarios":[{"dias":[2,4],"desde":"19:00","hasta":"20:00"}]}]},{"id":"yoga","nombre":"Yoga y pilates","texto":"Clases de yoga, pilates y estiramiento con cupos reducidos.","persona":"alumno","clases":[{"nombre":"Yoga","cupo":12,"duracion_min":60,"sala":"Sala de yoga","horarios":[{"dias":[1,3],"desde":"09:00","hasta":"10:00"},{"dias":[2,4],"desde":"19:00","hasta":"20:00"}]},{"nombre":"Pilates","cupo":8,"duracion_min":60,"sala":"Sala de pilates","horarios":[{"dias":[1,3,5],"desde":"10:00","hasta":"11:00"},{"dias":[2,4],"desde":"18:00","hasta":"19:00"}]}]},{"id":"spa","nombre":"Spa y masajes","texto":"Masajes, circuitos de spa y tratamientos corporales.","persona":"cliente","recurso":{"nombre":"Masajista","tipo":"profesional"},"servicios":[{"nombre":"Masaje descontracturante","duracion_min":60},{"nombre":"Masaje relajante","duracion_min":60},{"nombre":"Drenaje linfático","duracion_min":60},{"nombre":"Masaje con piedras calientes","duracion_min":90}],"horarios":[{"dias":[1,2,3,4,5],"desde":"10:00","hasta":"13:00"},{"dias":[1,2,3,4,5],"desde":"15:00","hasta":"20:00"}],"puesto":{"uno":"camilla","varios":"camillas"}},{"id":"peluqueria","nombre":"Peluquería","texto":"Cortes, color, brushing y peinados.","persona":"cliente","recurso":{"nombre":"Peluquero/a","tipo":"profesional"},"servicios":[{"nombre":"Corte","duracion_min":30},{"nombre":"Corte y brushing","duracion_min":60},{"nombre":"Color","duracion_min":120},{"nombre":"Mechas o balayage","duracion_min":180},{"nombre":"Peinado para evento","duracion_min":60}],"horarios":[{"dias":[2,3,4,5,6],"desde":"09:00","hasta":"13:00"},{"dias":[2,3,4,5,6],"desde":"15:00","hasta":"20:00"}],"puesto":{"uno":"silla","varios":"sillas"}},{"id":"barberia","nombre":"Barbería","texto":"Cortes y arreglo de barba.","persona":"cliente","recurso":{"nombre":"Barbero","tipo":"profesional"},"servicios":[{"nombre":"Corte de pelo","duracion_min":30},{"nombre":"Corte y barba","duracion_min":60},{"nombre":"Arreglo de barba","duracion_min":30}],"horarios":[{"dias":[2,3,4,5,6],"desde":"10:00","hasta":"13:00"},{"dias":[2,3,4,5,6],"desde":"15:00","hasta":"20:00"}],"puesto":{"uno":"silla","varios":"sillas"}},{"id":"unas","nombre":"Uñas","texto":"Manicuría, esmaltado semipermanente y esculpidas.","persona":"cliente","recurso":{"nombre":"Manicura","tipo":"profesional"},"servicios":[{"nombre":"Manicuría","duracion_min":60},{"nombre":"Esmaltado semipermanente","duracion_min":60},{"nombre":"Uñas esculpidas","duracion_min":120},{"nombre":"Pedicuría","duracion_min":60}],"horarios":[{"dias":[2,3,4,5,6],"desde":"09:00","hasta":"13:00"},{"dias":[2,3,4,5,6],"desde":"15:00","hasta":"19:00"}],"puesto":{"uno":"puesto","varios":"puestos"}},{"id":"estetica","nombre":"Estética y depilación","texto":"Limpiezas faciales, depilación, pestañas y cejas.","persona":"cliente","recurso":{"nombre":"Esteticista","tipo":"profesional"},"servicios":[{"nombre":"Limpieza facial","duracion_min":60},{"nombre":"Depilación definitiva","duracion_min":30},{"nombre":"Perfilado de cejas","duracion_min":30},{"nombre":"Lifting de pestañas","duracion_min":60}],"horarios":[{"dias":[1,2,3,4,5],"desde":"10:00","hasta":"13:00"},{"dias":[1,2,3,4,5],"desde":"15:00","hasta":"19:00"}],"puesto":{"uno":"camilla","varios":"camillas"}},{"id":"consultorio","nombre":"Nutrición y kinesiología","texto":"Consultas individuales de nutrición, kinesiología o entrenamiento terapéutico.","persona":"paciente","recurso":{"nombre":"Profesional de salud","tipo":"profesional"},"servicios":[{"nombre":"Consulta nutricional","duracion_min":60},{"nombre":"Sesión de kinesiología","duracion_min":60},{"nombre":"Control de seguimiento","duracion_min":30}],"horarios":[{"dias":[1,2,3,4,5],"desde":"09:00","hasta":"13:00"},{"dias":[1,3,5],"desde":"16:00","hasta":"19:00"}],"puesto":{"uno":"consultorio","varios":"consultorios"}},{"id":"psicologia","nombre":"Psicología y terapias","texto":"Consultorio de psicología, terapias y acompañamiento, con sesiones presenciales y virtuales.","persona":"paciente","recurso":{"nombre":"Profesional","tipo":"profesional"},"servicios":[{"nombre":"Primera entrevista","duracion_min":60},{"nombre":"Sesión presencial","duracion_min":60},{"nombre":"Sesión virtual","duracion_min":60}],"horarios":[{"dias":[1,2,3,4,5],"desde":"09:00","hasta":"13:00"},{"dias":[1,3,5],"desde":"16:00","hasta":"19:00"}],"puesto":{"uno":"consultorio","varios":"consultorios"}},{"id":"medico","nombre":"Consultorio médico (urología y otras especialidades)","texto":"Consultas médicas con turno: primera consulta, controles, resultados y post-operatorio, en uno o varios centros.","persona":"paciente","recurso":{"nombre":"Médico/a","tipo":"profesional"},"servicios":[{"nombre":"Primera consulta","duracion_min":30},{"nombre":"Control","duracion_min":30},{"nombre":"Consulta de resultados","duracion_min":30},{"nombre":"Control post-operatorio","duracion_min":30}],"horarios":[{"dias":[1,2,3,4,5],"desde":"09:00","hasta":"13:00"},{"dias":[1,3],"desde":"16:00","hasta":"19:00"}],"puesto":{"uno":"consultorio","varios":"consultorios"}},{"id":"odontologia","nombre":"Odontología","texto":"Consultorio odontológico: consultas, limpiezas, arreglos, tratamientos y controles, con uno o varios sillones.","persona":"paciente","recurso":{"nombre":"Odontólogo/a","tipo":"profesional"},"servicios":[{"nombre":"Primera consulta y diagnóstico","duracion_min":30},{"nombre":"Limpieza y control","duracion_min":30},{"nombre":"Arreglo de caries","duracion_min":60},{"nombre":"Tratamiento de conducto","duracion_min":60},{"nombre":"Extracción","duracion_min":30},{"nombre":"Blanqueamiento","duracion_min":60},{"nombre":"Control de ortodoncia","duracion_min":30},{"nombre":"Urgencia","duracion_min":30}],"horarios":[{"dias":[1,2,3,4,5],"desde":"09:00","hasta":"13:00"},{"dias":[1,2,3,4,5],"desde":"16:00","hasta":"20:00"}],"puesto":{"uno":"sillón","varios":"sillones"}},{"id":"otra","nombre":"Otra actividad","texto":"Si su actividad no figura en la lista, elíjala y escriba cómo se llama. Atiende por turno individual.","persona":"cliente","recurso":{"nombre":"Profesional","tipo":"profesional"},"servicios":[{"nombre":"Consulta o sesión","duracion_min":60}],"horarios":[{"dias":[1,2,3,4,5],"desde":"09:00","hasta":"13:00"},{"dias":[1,3,5],"desde":"16:00","hasta":"19:00"}],"puesto":{"uno":"puesto","varios":"puestos"}}]};
// </CATALOGO>
const COL_RECURSOS = ['id', 'nombre', 'tipo', 'color', 'usuario_email', 'activo'];
const COL_SERVICIOS = ['id', 'nombre', 'duracion_min', 'recursos', 'publico', 'activo', 'cupo', 'actividad', 'profesor'];
const COL_HORARIOS = ['recurso_id', 'dia_semana', 'desde', 'hasta', 'sede'];
const COLORES_ = ['#D4AF37', '#4CC38A', '#22D3EE', '#9E7535', '#E8C766', '#A9B98D'];
// Ejecutar a mano UNA vez (Ejecutar > cargarActividades) después de poner en la hoja «config» la fila  actividades = gimnasio,clases,spa
// (los códigos salen del catálogo). Agrega recursos, servicios y horarios típicos de cada actividad. No pisa nada: si ya existe, lo deja.
// Después se ajustan precios, horarios y profesionales directamente en la planilla.
function cargarActividades() {
  const pedidas = lista_(config_().actividades), faltan = pedidas.filter(a => !(CATALOGO_.actividades || []).some(x => x.id === a));
  if (!pedidas.length) throw new Error('Falta la fila «actividades» en la hoja config (ej. gimnasio,clases,spa).');
  if (faltan.length) throw new Error('Actividades que no están en el catálogo: ' + faltan.join(', '));
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) throw new Error('Intente de nuevo en un momento.');
  let nuevos = { recursos: 0, servicios: 0, horarios: 0 };
  try {
    const rec = new Set(leerHojaDirecto_(HOJAS.recursos).map(r => String(r.id))), srv = new Set(leerHojaDirecto_(HOJAS.servicios).map(r => String(r.id)));
    let color = rec.size;
    const nuevoRecurso = (id, nombre, tipo) => { if (rec.has(id)) return; agregarFila_(HOJAS.recursos, COL_RECURSOS, { id: id, nombre: nombre, tipo: tipo, color: COLORES_[color++ % COLORES_.length], usuario_email: '', activo: 'si' }); rec.add(id); nuevos.recursos++; };
    const nuevoServicio = (o) => { if (srv.has(o.id)) return; agregarFila_(HOJAS.servicios, COL_SERVICIOS, Object.assign({ publico: 'si', activo: 'si' }, o)); srv.add(o.id); nuevos.servicios++; };
    const horarios = (rid, hs) => hs.forEach(h => h.dias.forEach(d => { agregarFila_(HOJAS.horarios, COL_HORARIOS, { recurso_id: rid, dia_semana: d, desde: h.desde, hasta: h.hasta }); nuevos.horarios++; }));
    pedidas.forEach(id => {
      const a = CATALOGO_.actividades.find(x => x.id === id);
      (a.clases || []).forEach((cl, i) => {
        const rid = 'R_' + id + '_' + (i + 1), sid = 'S_' + id + '_' + (i + 1), nuevo = !rec.has(rid);
        nuevoRecurso(rid, cl.sala, 'sala');
        nuevoServicio({ id: sid, nombre: cl.nombre, duracion_min: cl.duracion_min, recursos: rid, cupo: cl.cupo, actividad: id });
        if (nuevo) horarios(rid, cl.horarios);
      });
      if (a.recurso) {
        const rid = 'R_' + id, nuevo = !rec.has(rid);
        nuevoRecurso(rid, a.recurso.nombre, a.recurso.tipo);
        a.servicios.forEach((s, i) => nuevoServicio({ id: 'S_' + id + '_' + (i + 1), nombre: s.nombre, duracion_min: s.duracion_min, recursos: rid, cupo: '', actividad: id }));
        if (nuevo) horarios(rid, a.horarios);
      }
    });
  } finally { lock.releaseLock(); HOJAS_CACHE.forEach(invalidarHoja_); }
  Logger.log('Listo. Nuevos: ' + JSON.stringify(nuevos));
  return nuevos;
}

// ── Clases del centro (Hub → Administrar clases) ─────────────────
// La Dirección suma, edita o quita clases con cupo: nombre, profesor, cupo, duración, días y hora de inicio.
// Cada clase tiene su propia sala (recurso) para que los cupos de dos clases no se mezclen.
function clasesConfig_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const recs = {}; leerHoja_(HOJAS.recursos).forEach(r => { recs[String(r.id)] = r; });
  const hs = leerHoja_(HOJAS.horarios);
  const clases = activos_(HOJAS.servicios).filter(sv => cupoDe_(sv) > 1).map(sv => {
    const rid = lista_(sv.recursos)[0] || '';
    return { servicio_id: String(sv.id), nombre: sv.nombre, actividad: sv.actividad || '', profesor: sv.profesor || '', cupo: cupoDe_(sv), duracion_min: Number(sv.duracion_min), publico: String(sv.publico).toLowerCase() !== 'no', recurso_id: rid, sala: (recs[rid] || {}).nombre || '',
      horarios: hs.filter(h => String(h.recurso_id) === rid).map(h => ({ dia: Number(h.dia_semana), desde: String(h.desde) })).sort((a, b) => a.dia - b.dia || a.desde.localeCompare(b.desde)) };
  });
  return { ok: true, clases: clases };
}
function datosClase_(p, c) {
  const nombre = limpiar_(p.nombre, 60); if (nombre.length < 2) throw falla_('falta_nombre_clase');
  const cupo = Math.floor(Number(p.cupo)); if (!(cupo >= 2 && cupo <= 500)) throw falla_('cupo_invalido');
  const dur = Math.floor(Number(p.duracion_min)); if (!(dur >= c.paso_min && dur <= 480 && dur % c.paso_min === 0)) throw falla_('duracion_invalida');
  const hs = []; (Array.isArray(p.horarios) ? p.horarios : []).slice(0, 40).forEach(h => {
    const dias = Array.isArray(h.dias) ? h.dias.map(Number) : [];
    if (!validaHora_(h.desde) || !dias.length || dias.some(d => !(d >= 0 && d <= 6) || d % 1)) throw falla_('horario_invalido');
    const fin = aMin_('2026-01-05', h.desde) + dur; if (fin > aMin_('2026-01-05', '23:59')) throw falla_('horario_invalido');
    dias.forEach(d => hs.push({ dia: d, desde: h.desde, hasta: deMin_(fin).hora }));
  });
  if (!hs.length) throw falla_('faltan_horarios');
  return { nombre: nombre, cupo: cupo, dur: dur, hs: hs, profesor: limpiar_(p.profesor, 60), sala: limpiar_(p.sala, 60), publico: p.publico === false ? 'no' : 'si', actividad: /^[a-z0-9_]{2,30}$/.test(String(p.actividad || '')) ? String(p.actividad) : 'propia' };
}
// Dos clases no pueden coincidir en día y horario en la misma sala. Si coincide con otra clase y no se indicó sala, se pide la sala.
function choqueSala_(d, propioSid) {
  const recs = {}; leerHojaDirecto_(HOJAS.recursos).forEach(r => { recs[String(r.id)] = r; });
  const hs = leerHojaDirecto_(HOJAS.horarios), norm = v => String(v || '').trim().toLowerCase();
  let propioRid = '';
  const otras = leerHojaDirecto_(HOJAS.servicios).filter(sv => String(sv.activo).toLowerCase() !== 'no' && cupoDe_(sv) > 1).filter(sv => { if (String(sv.id) === propioSid) { propioRid = lista_(sv.recursos)[0] || ''; return false; } return true; });
  const salaNueva = d.sala || (propioRid && recs[propioRid] ? recs[propioRid].nombre : '');
  for (const sv of otras) {
    const rid = lista_(sv.recursos)[0] || '', sala = (recs[rid] || {}).nombre || '';
    for (const h of hs.filter(x => String(x.recurso_id) === rid)) {
      const ini = aMin_('2026-01-05', h.desde), fin = ini + Number(sv.duracion_min);
      for (const n of d.hs) {
        if (Number(h.dia_semana) !== n.dia) continue;
        const a = aMin_('2026-01-05', n.desde), b = aMin_('2026-01-05', n.hasta);
        if (a < fin && b > ini) {
          const info = { clase: sv.nombre, sala: sala, dia: n.dia, hora: String(h.desde) };
          if (!salaNueva) return Object.assign({ error: 'falta_sala' }, info);
          if (norm(salaNueva) === norm(sala)) return Object.assign({ error: 'sala_ocupada' }, info);
        }
      }
    }
  }
  return null;
}
function guardarClase_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const c = config_(), d = datosClase_(p, c);
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try {
    const choque = choqueSala_(d, String(p.servicio_id || ''));
    if (choque) return Object.assign({ ok: false }, choque);
    const shS = obtenerHoja_(HOJAS.servicios), hS = asegurarColumnas_(shS, COL_SERVICIOS);
    const shR = obtenerHoja_(HOJAS.recursos), hR = asegurarColumnas_(shR, COL_RECURSOS);
    let sid = String(p.servicio_id || ''), rid;
    if (sid) { // editar
      const fila = buscarFila_(shS, sid); if (fila < 0) throw falla_('servicio_invalido');
      const actual = shS.getRange(fila, 1, 1, hS.length).getValues()[0];
      rid = lista_(actual[hS.indexOf('recursos')])[0]; if (!rid) throw falla_('servicio_invalido');
      const set = (k, v) => shS.getRange(fila, hS.indexOf(k) + 1).setValue(valorCelda_(k, v));
      set('nombre', d.nombre); set('profesor', d.profesor); set('cupo', d.cupo); set('duracion_min', d.dur); set('publico', d.publico); set('activo', 'si');
      if (d.sala) { const fr = buscarFila_(shR, rid); if (fr > 0) shR.getRange(fr, hR.indexOf('nombre') + 1).setValue(valorCelda_('nombre', d.sala)); }
      const shH = obtenerHoja_(HOJAS.horarios), dh = shH.getDataRange().getValues(), iR = dh[0].map(x => String(x).trim().toLowerCase()).indexOf('recurso_id');
      for (let i = dh.length - 1; i >= 1; i--) if (String(dh[i][iR]) === rid) shH.deleteRow(i + 1);
    } else { // nueva
      const rec = new Set(leerHojaDirecto_(HOJAS.recursos).map(r => String(r.id))), srv = new Set(leerHojaDirecto_(HOJAS.servicios).map(r => String(r.id)));
      const slug = d.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'clase';
      let n = 1, suf = 'P_' + slug; while (rec.has('R_' + suf) || srv.has('S_' + suf)) suf = 'P_' + slug + '_' + (++n);
      rid = 'R_' + suf; sid = 'S_' + suf;
      agregarFila_(HOJAS.recursos, COL_RECURSOS, { id: rid, nombre: d.sala || 'Sala de ' + d.nombre, tipo: 'sala', color: COLORES_[rec.size % COLORES_.length], usuario_email: '', activo: 'si' });
      agregarFila_(HOJAS.servicios, COL_SERVICIOS, { id: sid, nombre: d.nombre, duracion_min: d.dur, recursos: rid, publico: d.publico, activo: 'si', cupo: d.cupo, actividad: d.actividad, profesor: d.profesor });
    }
    d.hs.forEach(h => agregarFila_(HOJAS.horarios, COL_HORARIOS, { recurso_id: rid, dia_semana: h.dia, desde: h.desde, hasta: h.hasta }));
    return { ok: true, servicio_id: sid, recurso_id: rid };
  } finally { lock.releaseLock(); HOJAS_CACHE.forEach(invalidarHoja_); }
}
// ── Horarios de atención (Hub → Horarios de atención) ─────────────
// La Dirección define en qué días y horas atiende cada profesional (turnos individuales: consultorio, peluquería, spa…).
// Los turnos ya tomados no se tocan; solo cambian los horarios que se ofrecen de ahora en adelante.
function horariosConfig_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const hs = leerHoja_(HOJAS.horarios);
  const profs = activos_(HOJAS.recursos).filter(r => String(r.tipo) !== 'sala').map(r => ({
    id: String(r.id), nombre: r.nombre,
    horarios: hs.filter(h => String(h.recurso_id) === String(r.id)).map(h => ({ dia: Number(h.dia_semana), desde: String(h.desde), hasta: String(h.hasta), sede: String(h.sede || '') })).sort((a, b) => a.dia - b.dia || a.desde.localeCompare(b.desde))
  }));
  return { ok: true, profesionales: profs, paso_min: config_().paso_min, sedes: lista_(config_().sedes), cobro_url: urlSegura_(config_().cobro_url) };
}
function guardarHorarios_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const c = config_(), ids = (Array.isArray(p.recurso_ids) ? p.recurso_ids : [p.recurso_id]).map(String).filter(Boolean).slice(0, 30);
  if (!ids.length) throw falla_('recurso_invalido');
  const validos = activos_(HOJAS.recursos).filter(r => String(r.tipo) !== 'sala').map(r => String(r.id));
  if (ids.some(i => validos.indexOf(i) < 0)) throw falla_('recurso_invalido');
  const lista = Array.isArray(p.horarios) ? p.horarios.slice(0, 60) : [], out = [], sedesOk = lista_(c.sedes);
  lista.forEach(h => {
    const dia = Number(h.dia);
    if (!(dia >= 0 && dia <= 6) || dia % 1 || !validaHora_(h.desde) || !validaHora_(h.hasta)) throw falla_('horario_invalido');
    const d = aMin_('2026-01-05', h.desde), f = aMin_('2026-01-05', h.hasta);
    if (!(f > d) || d % c.paso_min !== 0 || f % c.paso_min !== 0) throw falla_('horario_invalido');
    const sede = limpiar_(h.sede, 40); if (sede && sedesOk.indexOf(sede) < 0) throw falla_('sede_invalida');
    out.push({ dia: dia, desde: h.desde, hasta: h.hasta, d: d, f: f, sede: sede });
  });
  out.forEach((x, i) => out.forEach((y, j) => { if (i < j && x.dia === y.dia && x.d < y.f && y.d < x.f) throw falla_('horarios_superpuestos'); }));
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try {
    const sh = obtenerHoja_(HOJAS.horarios), d = sh.getDataRange().getValues(), iR = d[0].map(x => String(x).trim().toLowerCase()).indexOf('recurso_id');
    for (let i = d.length - 1; i >= 1; i--) if (ids.indexOf(String(d[i][iR])) > -1) sh.deleteRow(i + 1);
    ids.forEach(rid => out.forEach(x => agregarFila_(HOJAS.horarios, COL_HORARIOS, { recurso_id: rid, dia_semana: x.dia, desde: x.desde, hasta: x.hasta, sede: x.sede })));
    return { ok: true };
  } finally { lock.releaseLock(); HOJAS_CACHE.forEach(invalidarHoja_); }
}
// ── Sedes y cobro (Hub → Horarios de atención) ───────────────────
// Sedes: los centros donde atiende el mismo profesional. Se anotan en config (clave «sedes», separadas por coma).
function ponerConfig_(clave, valor) {
  const sh = obtenerHoja_(HOJAS.config), d = sh.getDataRange().getValues(); let fila = -1;
  for (let i = 1; i < d.length; i++) if (String(d[i][0]).trim() === clave) fila = i + 1;
  valor = valorCelda_(clave, valor);
  if (fila > 0) sh.getRange(fila, 2).setValue(valor); else sh.appendRow([clave, valor]);
  invalidarHoja_(HOJAS.config);
}
function guardarSedes_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const nuevas = []; (Array.isArray(p.sedes) ? p.sedes : []).forEach(x => { const n = limpiar_(x, 40).replace(/[,|]/g, ' ').replace(/\s+/g, ' ').trim(); if (n.length >= 2 && nuevas.indexOf(n) < 0) nuevas.push(n); });
  if (nuevas.length > 12) throw falla_('demasiadas_sedes');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try {
    const enUso = leerHoja_(HOJAS.horarios).map(h => String(h.sede || '')).filter(Boolean);
    const quitadas = lista_(config_().sedes).filter(s => nuevas.indexOf(s) < 0 && enUso.indexOf(s) > -1);
    if (quitadas.length) throw falla_('sede_en_uso');
    ponerConfig_('sedes', nuevas.join(','));
    return { ok: true, sedes: nuevas };
  } finally { lock.releaseLock(); }
}
// Cobro: enlace de pago del profesional (por ejemplo, de Mercado Pago). La app solo lo muestra; nunca maneja datos de tarjetas.
function guardarCobro_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const url = String(p.cobro_url || '').trim();
  if (url && !urlSegura_(url)) throw falla_('enlace_invalido');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try { ponerConfig_('cobro_url', url); return { ok: true, cobro_url: url }; } finally { lock.releaseLock(); }
}
// Quitar una clase: queda inactiva (no borra turnos ni historial) y se puede volver a activar en la planilla.
function quitarClase_(p, u) {
  if (ROLES_GESTION.indexOf(u.rol) < 0) throw falla_('sin_permiso');
  const sid = String(p.servicio_id || ''); if (!/^S_[A-Za-z0-9_]+$/.test(sid)) throw falla_('servicio_invalido');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) throw falla_('sistema_ocupado');
  try {
    const sh = obtenerHoja_(HOJAS.servicios), h = asegurarColumnas_(sh, COL_SERVICIOS), fila = buscarFila_(sh, sid);
    if (fila < 0) throw falla_('servicio_invalido');
    if (!(Number(sh.getRange(fila, h.indexOf('cupo') + 1).getValues()[0][0]) > 1)) throw falla_('servicio_invalido');
    sh.getRange(fila, h.indexOf('activo') + 1).setValue('no');
    return { ok: true };
  } finally { lock.releaseLock(); invalidarHoja_(HOJAS.servicios); }
}
/** Ejecutar UNA vez a mano (Ejecutar > autorizar) después de actualizar el código: pide los permisos de hojas y de conexión externa. */
function autorizar() {
  SpreadsheetApp.getActiveSpreadsheet().getName();
  UrlFetchApp.fetch('https://firestore.googleapis.com/', { muteHttpExceptions: true });
  console.log('Permisos autorizados. Ahora: Implementar > Administrar implementaciones > Nueva versión.');
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
