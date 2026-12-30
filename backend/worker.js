// Cloudflare Worker - Inventario Fibex
// Sirve la app estatica (ASSETS) y gestiona los usuarios en KV.
// Solo acepta peticiones cuyo Origin sea este mismo dominio.

// Origen permitido se valida dinamicamente (mismo origen del worker + localhost).

const USUARIOS_INICIALES = [
    { email: 'lcsanchez@fibextelecom.net', pass: 'Chachi1511*-', nombre: 'Luis Sanchez', rol: 'ADMIN', estado: 'ACTIVO' },
    { email: 'acalderon@fibextelecom.net', pass: null, nombre: 'Andres Calderon', rol: 'USUARIO', estado: 'ACTIVO' },
    { email: 'fnavarro@fibextelecom.net', pass: null, nombre: 'Francisco Navarro', rol: 'USUARIO', estado: 'ACTIVO' },
    { email: 'paalvarado@fibextelecom.net', pass: null, nombre: 'Paola Alvarado', rol: 'ADMIN', estado: 'ACTIVO' },
    { email: 'aespinal@fibextelecom.net', pass: null, nombre: 'Andres Espinal', rol: 'USUARIO', estado: 'ACTIVO' },
    { email: 'jmoncada@fibextelecom.net', pass: null, nombre: 'Jhair Moncada', rol: 'USUARIO', estado: 'ACTIVO' },
    { email: 'eperez@fibextelecom.net', pass: null, nombre: 'Elena Perez', rol: 'USUARIO', estado: 'ACTIVO' },
    { email: 'carangel@fibextelecom.net', pass: null, nombre: 'Carlos Angel', rol: 'USUARIO', estado: 'ACTIVO' },
    { email: 'aldiaz@fibextelecom.net', pass: null, nombre: 'Andres Diaz', rol: 'USUARIO', estado: 'ACTIVO' }
];

async function hash(pw) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pw));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function leerUsuarios(env) {
    const raw = await env.USUARIOS.get('usuarios', 'json');
    const users = (raw && Array.isArray(raw)) ? raw : [];
    let changed = users.length === 0;
    for (const init of USUARIOS_INICIALES) {
        const existing = users.find(x => x.email === init.email);
        if (!existing) {
            users.push({ email: init.email, pass: init.pass ? await hash(init.pass) : null, nombre: init.nombre, rol: init.rol, estado: init.estado });
            changed = true;
        } else if (!existing.nombre || !existing.rol || !existing.estado) {
            if (!existing.nombre) existing.nombre = init.nombre;
            if (!existing.rol) existing.rol = init.rol;
            if (!existing.estado) existing.estado = init.estado;
            changed = true;
        }
    }
    if (changed) await env.USUARIOS.put('usuarios', JSON.stringify(users));
    return users;
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json',
            // El control real de acceso lo hace esOrigenPermitido() (devuelve 403).
            // '*' permite leer la respuesta desde produccion y desde localhost
            // sin enviar cookies (la API no usa credenciales).
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        }
    });
}

async function leerBody(req) {
    try { return await req.json(); } catch (e) { return {}; }
}

function esOrigenPermitido(req) {
    const origin = req.headers.get('Origin') || '';
    const selfOrigin = new URL(req.url).origin;
    // Permite el propio dominio del worker (cualquier subdominio donde se despliegue) y localhost.
    if (origin === selfOrigin) return true;
    if (origin && (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) return true;
    const referer = req.headers.get('Referer') || '';
    if (referer && referer.startsWith(selfOrigin)) return true;
    if (referer.startsWith('http://localhost:') || referer.startsWith('http://127.0.0.1:')) return true;
    return false;
}

async function verificar(users, env, body) {
    const email = (body.email || '').toString().trim().toLowerCase();
    const password = (body.password || '').toString();
    if (!email || !password) return { ok: false, error: 'Ingrese correo y contrasena' };
    const u = users.find(x => x.email === email);
    if (!u) return { ok: false, error: 'Usuario no encontrado' };
    if (u.estado === 'INACTIVO') return { ok: false, error: 'Su cuenta ha sido desactivada. Contacte al administrador.' };
    if (!u.pass) {
        u.pass = await hash(password);
        await env.USUARIOS.put('usuarios', JSON.stringify(users));
        return { ok: true, rol: u.rol || 'USUARIO' };
    }
    if (u.pass === await hash(password)) return { ok: true, rol: u.rol || 'USUARIO' };
    return { ok: false, error: 'Correo o contrasena incorrectos' };
}

async function cambiar(users, env, body) {
    const email = (body.email || '').toString().trim().toLowerCase();
    const actual = (body.actual || '').toString();
    const nueva = (body.nueva || '').toString();
    if (!email || !actual || !nueva) return { ok: false, error: 'Datos incompletos' };
    const u = users.find(x => x.email === email);
    if (!u) return { ok: false, error: 'Usuario no encontrado' };
    if (u.pass && u.pass !== await hash(actual)) return { ok: false, error: 'La contrasena actual es incorrecta' };
    if (nueva.length < 6) return { ok: false, error: 'La nueva contrasena debe tener al menos 6 caracteres' };
    u.pass = await hash(nueva);
    await env.USUARIOS.put('usuarios', JSON.stringify(users));
    return { ok: true };
}

function listar(users) {
    const safe = users.map(u => ({ email: u.email, nombre: u.nombre || '', rol: u.rol || 'USUARIO', estado: u.estado || 'ACTIVO' }));
    return { ok: true, usuarios: safe };
}

async function agregar(users, env, body) {
    const email = (body.email || '').toString().trim().toLowerCase();
    const nombre = (body.nombre || '').toString().trim();
    const pass = (body.password || '').toString();
    const rol = (body.rol || 'USUARIO').toString().toUpperCase();
    if (!email || !nombre) return { ok: false, error: 'Nombre y correo son obligatorios' };
    if (users.some(x => x.email === email)) return { ok: false, error: 'Ya existe un usuario con ese correo' };
    if (!pass) return { ok: false, error: 'La contraseña es obligatoria' };
    users.push({ email, pass: await hash(pass), nombre, rol, estado: 'ACTIVO' });
    await env.USUARIOS.put('usuarios', JSON.stringify(users));
    return { ok: true };
}

async function toggleEstado(users, env, body) {
    const email = (body.email || '').toString().trim().toLowerCase();
    if (!email) return { ok: false, error: 'Correo requerido' };
    const u = users.find(x => x.email === email);
    if (!u) return { ok: false, error: 'Usuario no encontrado' };
    u.estado = (u.estado === 'ACTIVO') ? 'INACTIVO' : 'ACTIVO';
    await env.USUARIOS.put('usuarios', JSON.stringify(users));
    return { ok: true, estado: u.estado };
}

async function eliminar(users, env, body) {
    const email = (body.email || '').toString().trim().toLowerCase();
    if (!email) return { ok: false, error: 'Correo requerido' };
    const adminEmails = USUARIOS_INICIALES.filter(u => u.rol === 'ADMIN').map(u => u.email);
    if (adminEmails.includes(email)) return { ok: false, error: 'No se puede eliminar un administrador principal' };
    const idx = users.findIndex(x => x.email === email);
    if (idx < 0) return { ok: false, error: 'Usuario no encontrado' };
    users.splice(idx, 1);
    await env.USUARIOS.put('usuarios', JSON.stringify(users));
    return { ok: true };
}

async function editar(users, env, body) {
    const email = (body.email || '').toString().trim().toLowerCase();
    const nombre = (body.nombre || '').toString().trim();
    const rol = (body.rol || '').toString().toUpperCase();
    const nueva = (body.password || '').toString();
    if (!email) return { ok: false, error: 'Correo requerido' };
    const u = users.find(x => x.email === email);
    if (!u) return { ok: false, error: 'Usuario no encontrado' };
    if (nombre) u.nombre = nombre;
    if (rol) u.rol = rol;
    if (nueva && nueva.length >= 6) u.pass = await hash(nueva);
    await env.USUARIOS.put('usuarios', JSON.stringify(users));
    return { ok: true };
}

const UBICACIONES_INICIALES = {
    "APURE": ["BIRUACA"], "CARABOBO": ["TORRE FIBEX","TORRE CRISTAL","DISTELNET","PASEO LAS INDUSTRIAS","METROPOLIS VALENCIA","ALIANZA MALL","CC SAMBIL","CENTRO DE EXPERIENCIA","JAC VALENCIA","NIUPROTECTOR","SMARTBUY"],
    "CARACAS": ["EL PARAISO","PROPATRIA","GALERIAS","CARICUAO","LA URBINA","GUARENAS"],
    "BARQUISIMETO": ["CC LEONALDO DAVINCI","METROPOLIS BARQUISIMETO"], "BARINAS": ["BARINAS"],
    "CAGUA": ["CENTRO AUTOMOTRIATRIZ CAGUA"],
    "COJEDES": ["AGROPECUARIA SIERRA MORANA","OFI SAN CARLOS","OFI TINAQUILLO"],
    "SUCRE": ["CUMANA","CARUPANO"],
    "MARGARITA": ["LA ASUNCION","RATTAN","FIBEX PRO","CERRO MAR","VILLA ROSA","JUAN GRIEGO"],
    "GUARICO": ["SAN JUAN DE LOS MORROS","CENTRO AUTOMOTRIZ VALLE DE LA PASCUA"],
    "YARACUY": ["YARITAGUA"],
    "ANZOATEGUI": ["OFICINA COMERCIAL PUENTE REAL BARCELONA","OFICINA COMERCIAL REGINA PTO LA CRUZ","OFICINA COMERCIAL SANTA FE DE PEÑALVER","OFICINA COMERCIAL BOCA DE UCHIRE","TORRE FIBEX LECHERIA","PTO PIRITU"]
};

const DEPARTAMENTOS_INICIALES = ["ADMINISTRACION","ALMACEN","ATENCION AL CLIENTE","AUDITORIA","ALIADOS INTEGRALES","BIENVENIDA Y FIDELIZACION","CALL CENTER","CDR","CECOM","CLUB FIBEX","COBRANZA","COMERCIALIZA","COMPRAS","CONCILIACION","CONTABILIDAD","DESARROLLO","FINANZAS","GESTION DEL CAMBIO","INGENIERIA","GPS","LA INTERNACIONAL","MERCADEO","MESA DE APOYO","NOC","O&M","OPERACIONES","POSTVENTAS","NEGOCIOS CORPORATIVOS","PROCESOS","RRHH","SALA DE REUNIONES","SEGURIDAD LABORAL","TECNOLOGIA Y SISTEMA","TELEVENTAS","TALLER MECANICO","VGT","VENTAS HOGAR","NIUPROTECTOR","SMARTBUY"];

async function leerOpciones(env) {
    const raw = await env.USUARIOS.get('opciones', 'json');
    if (raw && raw.ubicaciones && raw.departamentos) return raw;
    const opciones = { ubicaciones: UBICACIONES_INICIALES, departamentos: DEPARTAMENTOS_INICIALES };
    await env.USUARIOS.put('opciones', JSON.stringify(opciones));
    return opciones;
}

function listarOpciones(opciones) {
    return { ok: true, opciones };
}

async function agregarOpcion(opciones, env, body) {
    const tipo = (body.tipo || '').toString();
    const nombre = (body.nombre || '').toString().trim().toUpperCase();
    const ubicacion = (body.ubicacion || '').toString().trim().toUpperCase();
    if (!nombre) return { ok: false, error: 'Nombre requerido' };
    if (tipo === 'ubicacion') {
        if (opciones.ubicaciones[nombre]) return { ok: false, error: 'Ese estado ya existe' };
        opciones.ubicaciones[nombre] = [];
    } else if (tipo === 'sede') {
        if (!ubicacion) return { ok: false, error: 'Debe seleccionar un estado' };
        if (!opciones.ubicaciones[ubicacion]) opciones.ubicaciones[ubicacion] = [];
        if (opciones.ubicaciones[ubicacion].includes(nombre)) return { ok: false, error: 'Esa sede ya existe en ese estado' };
        opciones.ubicaciones[ubicacion].push(nombre);
    } else if (tipo === 'departamento') {
        if (opciones.departamentos.includes(nombre)) return { ok: false, error: 'Ese departamento ya existe' };
        opciones.departamentos.push(nombre);
    } else {
        return { ok: false, error: 'Tipo invalido' };
    }
    await env.USUARIOS.put('opciones', JSON.stringify(opciones));
    return { ok: true };
}

async function eliminarOpcion(opciones, env, body) {
    const tipo = (body.tipo || '').toString();
    const nombre = (body.nombre || '').toString().trim().toUpperCase();
    const ubicacion = (body.ubicacion || '').toString().trim().toUpperCase();
    if (!nombre) return { ok: false, error: 'Nombre requerido' };
    if (tipo === 'ubicacion') {
        delete opciones.ubicaciones[nombre];
    } else if (tipo === 'sede') {
        if (opciones.ubicaciones[ubicacion]) {
            opciones.ubicaciones[ubicacion] = opciones.ubicaciones[ubicacion].filter(function(s){ return s.toUpperCase() !== nombre; });
        }
    } else if (tipo === 'departamento') {
        opciones.departamentos = opciones.departamentos.filter(function(d){ return d.toUpperCase() !== nombre; });
    } else {
        return { ok: false, error: 'Tipo invalido' };
    }
    await env.USUARIOS.put('opciones', JSON.stringify(opciones));
    return { ok: true };
}

async function reordenarOpcion(opciones, env, body) {
    const tipo = (body.tipo || '').toString();
    const nombre = (body.nombre || '').toString().trim().toUpperCase();
    const direccion = (body.direccion || '').toString();
    if (tipo !== 'departamento') return { ok: false, error: 'Solo se puede reordenar departamentos' };
    if (!nombre || (direccion !== 'up' && direccion !== 'down')) return { ok: false, error: 'Parametros invalidos' };
    const idx = opciones.departamentos.findIndex(function(d){ return d.toUpperCase() === nombre; });
    if (idx < 0) return { ok: false, error: 'Departamento no encontrado' };
    const nuevoIdx = direccion === 'up' ? idx - 1 : idx + 1;
    if (nuevoIdx < 0 || nuevoIdx >= opciones.departamentos.length) return { ok: false, error: 'No se puede mover mas' };
    const item = opciones.departamentos[idx];
    opciones.departamentos.splice(idx, 1);
    opciones.departamentos.splice(nuevoIdx, 0, item);
    await env.USUARIOS.put('opciones', JSON.stringify(opciones));
    return { ok: true, departamentos: opciones.departamentos };
}

async function leerCorreos(env) {
    const raw = await env.USUARIOS.get('correos', 'json');
    return (raw && Array.isArray(raw)) ? raw : [];
}

function listarCorreos(correos) {
    return { ok: true, correos };
}

function nuevoIdCorreo(correos) {
    let id = 1;
    const nums = correos.map(c => parseInt(String(c.id), 10)).filter(n => !isNaN(n));
    if (nums.length) id = Math.max(...nums) + 1;
    return id;
}

async function agregarCorreo(correos, env, body) {
    const nombre = (body.nombre || '').toString().trim();
    const cargo = (body.cargo || '').toString().trim();
    const ubicacion = (body.ubicacion || '').toString().trim();
    const sede = (body.sede || '').toString().trim();
    const departamento = (body.departamento || '').toString().trim();
    const correo = (body.correo || '').toString().trim().toLowerCase();
    const contrasena = (body.contrasena || '').toString();
    if (!nombre) return { ok: false, error: 'Nombre y apellido son obligatorios' };
    if (!correo) return { ok: false, error: 'El correo corporativo es obligatorio' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { ok: false, error: 'Correo corporativo invalido' };
    if (correos.some(c => String(c.correo || '').toLowerCase() === correo)) return { ok: false, error: 'Ese correo ya esta registrado' };
    correos.push({ id: nuevoIdCorreo(correos), nombre, cargo: cargo || '-', ubicacion: ubicacion || '-', sede: sede || '-', departamento: departamento || '-', correo, contrasena: contrasena || '', last_update: new Date().toISOString() });
    await env.USUARIOS.put('correos', JSON.stringify(correos));
    return { ok: true };
}

async function eliminarCorreo(correos, env, body) {
    const id = parseInt(String(body.id || ''), 10);
    if (isNaN(id)) return { ok: false, error: 'Id requerido' };
    const idx = correos.findIndex(c => parseInt(String(c.id), 10) === id);
    if (idx < 0) return { ok: false, error: 'Registro no encontrado' };
    correos.splice(idx, 1);
    await env.USUARIOS.put('correos', JSON.stringify(correos));
    return { ok: true };
}

async function editarCorreo(correos, env, body) {
    const id = parseInt(String(body.id || ''), 10);
    if (isNaN(id)) return { ok: false, error: 'Id requerido' };
    const idx = correos.findIndex(c => parseInt(String(c.id), 10) === id);
    if (idx < 0) return { ok: false, error: 'Registro no encontrado' };
    const correo = (body.correo || '').toString().trim().toLowerCase();
    const existente = correos.find(c => c !== correos[idx] && String(c.correo || '').toLowerCase() === correo);
    if (existente) return { ok: false, error: 'Ese correo ya esta registrado' };
    if (body.nombre !== undefined) correos[idx].nombre = (body.nombre || '').toString().trim();
    if (body.cargo !== undefined) correos[idx].cargo = (body.cargo || '').toString().trim() || '-';
    if (body.ubicacion !== undefined) correos[idx].ubicacion = (body.ubicacion || '').toString().trim() || '-';
    if (body.sede !== undefined) correos[idx].sede = (body.sede || '').toString().trim() || '-';
    if (body.departamento !== undefined) correos[idx].departamento = (body.departamento || '').toString().trim() || '-';
    if (body.correo !== undefined) correos[idx].correo = correo;
    if (body.contrasena !== undefined) correos[idx].contrasena = (body.contrasena || '').toString().trim();
    if (!correos[idx].nombre) return { ok: false, error: 'Nombre y apellido son obligatorios' };
    if (!correos[idx].correo) return { ok: false, error: 'El correo corporativo es obligatorio' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correos[idx].correo)) return { ok: false, error: 'Correo corporativo invalido' };
    correos[idx].last_update = new Date().toISOString();
    await env.USUARIOS.put('correos', JSON.stringify(correos));
    return { ok: true };
}

// ===== MODULO TURICOPY (inventario independiente) =====
// Los registros TuriCopy se guardan en su propia clave de KV ('turicopy')
// y nunca se mezclan con los del inventario general.

const TC_CATEGORIAS = ['Desktop', 'Laptop', 'Impresora'];
const TC_ESTADOS = ['Operativo', 'En revision', 'Fuera de servicio'];
const TC_MAX_REGISTROS = 5000;

async function leerTuriCopy(env) {
    const raw = await env.USUARIOS.get('turicopy', 'json');
    return (raw && Array.isArray(raw)) ? raw : [];
}

function listarTuriCopy(registros) {
    return { ok: true, registros };
}

function nuevoIdTuriCopy(registros) {
    let id = 1;
    const nums = registros.map(r => parseInt(String(r.id), 10)).filter(n => !isNaN(n));
    if (nums.length) id = Math.max(...nums) + 1;
    return id;
}

function soloTexto(v) {
    if (v === undefined || v === null) return '';
    return String(v).trim();
}

function construirTuriCopy(body) {
    const categoria = soloTexto(body.categoria);
    const usuario = soloTexto(body.usuario);
    if (!categoria) return { error: 'La categoria es obligatoria' };
    if (!TC_CATEGORIAS.includes(categoria)) return { error: 'Categoria no valida (Desktop, Laptop o Impresora)' };
    if (!usuario) return { error: 'El usuario responsable es obligatorio' };
    const estado = soloTexto(body.estado) || 'Operativo';
    if (!TC_ESTADOS.includes(estado)) return { error: 'Estado no valido' };
    return { registro: {
        categoria,
        usuario,
        cedula_identidad: soloTexto(body.cedula_identidad),
        ubicacion: soloTexto(body.ubicacion) || '-',
        sede: soloTexto(body.sede) || '-',
        departamento: soloTexto(body.departamento) || '-',
        nombre_pc: soloTexto(body.nombre_pc),
        os: soloTexto(body.os),
        cpu: soloTexto(body.cpu),
        memoria_gb: soloTexto(body.memoria_gb),
        disco: soloTexto(body.disco),
        marca: soloTexto(body.marca),
        modelo: soloTexto(body.modelo),
        serial: soloTexto(body.serial).toUpperCase(),
        estado,
        observaciones: soloTexto(body.observaciones),
        last_update: new Date().toISOString()
    }};
}

function haySerialDuplicado(registros, serial, ignorarIdx) {
    if (!serial) return false;
    return registros.some(function(r, i) {
        return i !== ignorarIdx && String(r.serial || '').toUpperCase() === serial;
    });
}

async function agregarTuriCopy(registros, env, body) {
    if (registros.length >= TC_MAX_REGISTROS) return { ok: false, error: 'Se alcanzo el limite de ' + TC_MAX_REGISTROS + ' registros' };
    const res = construirTuriCopy(body);
    if (res.error) return { ok: false, error: res.error };
    if (haySerialDuplicado(registros, res.registro.serial, -1)) return { ok: false, error: 'Ya existe un registro con ese serial en TuriCopy' };
    res.registro.id = nuevoIdTuriCopy(registros);
    registros.push(res.registro);
    await env.USUARIOS.put('turicopy', JSON.stringify(registros));
    return { ok: true, id: res.registro.id };
}

async function editarTuriCopy(registros, env, body) {
    const id = parseInt(String(body.id || ''), 10);
    if (isNaN(id)) return { ok: false, error: 'Id requerido' };
    const idx = registros.findIndex(r => parseInt(String(r.id), 10) === id);
    if (idx < 0) return { ok: false, error: 'Registro no encontrado' };
    const res = construirTuriCopy(body);
    if (res.error) return { ok: false, error: res.error };
    if (haySerialDuplicado(registros, res.registro.serial, idx)) return { ok: false, error: 'Ya existe otro registro con ese serial en TuriCopy' };
    registros[idx] = Object.assign({}, registros[idx], res.registro, { id });
    await env.USUARIOS.put('turicopy', JSON.stringify(registros));
    return { ok: true };
}

async function eliminarTuriCopy(registros, env, body) {
    const id = parseInt(String(body.id || ''), 10);
    if (isNaN(id)) return { ok: false, error: 'Id requerido' };
    const idx = registros.findIndex(r => parseInt(String(r.id), 10) === id);
    if (idx < 0) return { ok: false, error: 'Registro no encontrado' };
    registros.splice(idx, 1);
    await env.USUARIOS.put('turicopy', JSON.stringify(registros));
    return { ok: true };
}

async function importarTuriCopy(registros, env, body) {
    const lista = Array.isArray(body.registros) ? body.registros : [];
    if (!lista.length) return { ok: false, error: 'No hay registros para importar' };
    let agregados = 0;
    let omitidos = 0;
    let primerError = '';
    let siguienteId = nuevoIdTuriCopy(registros);
    for (const item of lista) {
        if (registros.length >= TC_MAX_REGISTROS) { omitidos++; break; }
        const res = construirTuriCopy(item || {});
        if (res.error) { omitidos++; if (!primerError) primerError = res.error; continue; }
        if (haySerialDuplicado(registros, res.registro.serial, -1)) { omitidos++; if (!primerError && res.registro.serial) primerError = 'Serial duplicado: ' + res.registro.serial; continue; }
        res.registro.id = siguienteId++;
        registros.push(res.registro);
        agregados++;
    }
    if (agregados) await env.USUARIOS.put('turicopy', JSON.stringify(registros));
    return { ok: true, agregados, omitidos, primerError };
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (request.method === 'OPTIONS' && (url.pathname.startsWith('/api/usuarios/') || url.pathname.startsWith('/api/opciones/') || url.pathname.startsWith('/api/correos/') || url.pathname.startsWith('/api/turicopy/'))) {
            return new Response(null, {
                status: 204,
                headers: {
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Methods': 'POST, OPTIONS',
                    'Access-Control-Allow-Headers': 'Content-Type'
                }
            });
        }

        if (request.method === 'POST' && url.pathname.startsWith('/api/usuarios/')) {
            if (!esOrigenPermitido(request)) return json({ ok: false, error: 'Origen no permitido' }, 403);
            const body = await leerBody(request);
            const accion = url.pathname.slice('/api/usuarios/'.length);
            const users = await leerUsuarios(env);
            if (accion === 'verificar') return json(await verificar(users, env, body));
            if (accion === 'cambiar') return json(await cambiar(users, env, body));
            if (accion === 'listar') return json(listar(users));
            if (accion === 'agregar') return json(await agregar(users, env, body));
            if (accion === 'toggle') return json(await toggleEstado(users, env, body));
            if (accion === 'eliminar') return json(await eliminar(users, env, body));
            if (accion === 'editar') return json(await editar(users, env, body));
            return json({ ok: false, error: 'Accion desconocida' });
        }

        if (request.method === 'POST' && url.pathname.startsWith('/api/opciones/')) {
            if (!esOrigenPermitido(request)) return json({ ok: false, error: 'Origen no permitido' }, 403);
            const body = await leerBody(request);
            const accion = url.pathname.slice('/api/opciones/'.length);
            const opciones = await leerOpciones(env);
            if (accion === 'listar') return json(listarOpciones(opciones));
            if (accion === 'agregar') return json(await agregarOpcion(opciones, env, body));
            if (accion === 'eliminar') return json(await eliminarOpcion(opciones, env, body));
            if (accion === 'reordenar') return json(await reordenarOpcion(opciones, env, body));
            return json({ ok: false, error: 'Accion no valida' }, 400);
        }

        if (request.method === 'POST' && url.pathname.startsWith('/api/correos/')) {
            if (!esOrigenPermitido(request)) return json({ ok: false, error: 'Origen no permitido' }, 403);
            const body = await leerBody(request);
            const accion = url.pathname.slice('/api/correos/'.length);
            const correos = await leerCorreos(env);
            if (accion === 'listar') return json(listarCorreos(correos));
            if (accion === 'agregar') return json(await agregarCorreo(correos, env, body));
            if (accion === 'editar') return json(await editarCorreo(correos, env, body));
            if (accion === 'eliminar') return json(await eliminarCorreo(correos, env, body));
            return json({ ok: false, error: 'Accion no valida' }, 400);
        }

        if (request.method === 'POST' && url.pathname.startsWith('/api/turicopy/')) {
            if (!esOrigenPermitido(request)) return json({ ok: false, error: 'Origen no permitido' }, 403);
            const body = await leerBody(request);
            const accion = url.pathname.slice('/api/turicopy/'.length);
            const registros = await leerTuriCopy(env);
            if (accion === 'listar') return json(listarTuriCopy(registros));
            if (accion === 'agregar') return json(await agregarTuriCopy(registros, env, body));
            if (accion === 'editar') return json(await editarTuriCopy(registros, env, body));
            if (accion === 'eliminar') return json(await eliminarTuriCopy(registros, env, body));
            if (accion === 'importar') return json(await importarTuriCopy(registros, env, body));
            return json({ ok: false, error: 'Accion no valida' }, 400);
        }

        return env.ASSETS.fetch(request);
    }
};
