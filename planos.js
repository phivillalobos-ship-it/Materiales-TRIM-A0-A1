import { $, h, fecha, num, sinMovimiento } from './util.js';
import { crearVisor } from './visor.js';
import { PLANTAS, avancePlanta, construir as construirResumen } from './resumen.js';

const TIPOS = [['rm', 'Molino de Barras'], ['bm', 'Molino de Bolas'], ['bma', 'Molino de Bolas A'], ['bhc', 'Adicionales']];
const ESTADOS = { stock: 'En stock', oc: 'Con OC a tiempo', falta: 'Falta' };

let datos, escenario = 'B';
let sec = null;                    // sección activa
let vista = { tipo: 'seccion' };   // seccion | equipo (equipo) | linea | resumen (planta)
let piezas = [];                   // [{el, clave}] del plano montado
let info = new Map();              // clave -> componente o etiqueta
let claveFija = null;
let turno = 0;
const cache = new Map();
const escena = $('#escena'), panel = $('#panel'), ficha = $('#ficha'), globo = $('#globo');
const visor = crearVisor(escena);

const tipoDe = n => /^Molino de Barras/.test(n) ? 'rm' : /^Molino de Bolas .*A$/.test(n) ? 'bma'
  : /^Molino de Bolas/.test(n) ? 'bm' : /^Adicionales/.test(n) ? 'bhc' : null;
const estado = c => c?.estado?.[escenario] ?? 'falta';
const rotulo = c => !c?.estado ? (c?.codigo ? 'Sin datos' : 'Sin código')
  : estado(c) === 'falta' && c.stock == null ? 'Sin dato' : ESTADOS[estado(c)];
const avance = comps => ({ ok: comps.filter(c => estado(c) !== 'falta').length, oc: comps.filter(c => estado(c) === 'oc').length, total: comps.length });
const todos = s => s.equipos.flatMap(e => e.componentes);

function barra(a) {
  const st = h('i', { class: 'stock' }), oc = h('i', { class: 'oc' });
  st.style.width = `${a.total ? (a.ok - a.oc) / a.total * 100 : 0}%`;
  oc.style.width = `${a.total ? a.oc / a.total * 100 : 0}%`;
  return h('span', { class: 'avance', 'aria-hidden': 'true' }, st, oc);
}

export function cargar(d) {
  datos = d;
  cache.clear();
  const previa = sec && datos.secciones.find(s => s.id === sec.id);
  sec = previa || datos.secciones[0];
  lineaTiempo();
  if (previa && vista.tipo === 'equipo') {
    const e = sec.equipos.find(x => x.nombre === vista.equipo.nombre);
    if (e) return abrirEquipo(e);
  }
  if (previa && vista.tipo === 'linea') return abrirLinea();
  if (vista.tipo === 'resumen') return abrirResumen(vista.planta);
  abrirSeccion(sec);
}

function lineaTiempo() {
  const resumenes = Object.entries(PLANTAS).map(([planta, p]) => {
    const a = avancePlanta(datos, planta, escenario);
    const cubiertos = a.stock + a.oc;
    return h('li', { class: 'resumen' }, h('button', {
      'data-id': `R${planta}`,
      'aria-current': vista.tipo === 'resumen' && vista.planta === planta ? 'true' : null,
      'aria-label': `Resumen ${p.titulo}, secciones ${p.rango}, ${cubiertos} de ${a.total} componentes disponibles`,
      title: `Resumen de ${p.titulo}: ${cubiertos} de ${a.total} componentes disponibles`,
      onclick: () => abrirResumen(planta),
    }, h('b', null, `Resumen ${planta}`), h('span', { class: 'cuenta' }, `${cubiertos}/${a.total}`),
    h('time', null, p.rango), barra({ ok: cubiertos, oc: a.oc, total: a.total })));
  });
  $('#linea-tiempo').replaceChildren(...resumenes, ...datos.secciones.map(s => {
    const a = avance(todos(s));
    return h('li', null, h('button', {
      'data-id': s.id,
      'aria-current': vista.tipo !== 'resumen' && s === sec ? 'true' : null,
      'aria-label': `Sección ${s.id}, inicio ${fecha(s.inicio)}, ${a.ok} de ${a.total} disponibles`,
      title: `${a.ok} de ${a.total} componentes disponibles`,
      onclick: () => abrirSeccion(s),
    }, h('b', null, s.id), h('span', { class: 'cuenta' }, `${a.ok}/${a.total}`), h('time', null, fecha(s.inicio)), barra(a)));
  }));
}

function marcarSeccion() {
  const actual = vista.tipo === 'resumen' ? `R${vista.planta}` : sec.id;
  document.querySelectorAll('#linea-tiempo button').forEach(b => {
    if (b.dataset.id === actual) {
      b.setAttribute('aria-current', 'true');
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else b.removeAttribute('aria-current');
  });
}

async function traerSvg(nombre) {
  if (!cache.has(nombre)) {
    const r = await fetch(`planos/${nombre}.svg`);
    if (!r.ok) throw new Error('no disponible');
    cache.set(nombre, await r.text());
  }
  const doc = new DOMParser().parseFromString(cache.get(nombre), 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') {
    cache.delete(nombre);
    throw new Error('archivo dañado');
  }
  doc.querySelectorAll('script, foreignObject').forEach(n => n.remove());
  return document.importNode(doc.documentElement, true);
}

function limpiarPlano() {
  claveFija = null;
  ficha.hidden = true;
  globo.hidden = true;
  piezas = [];
  sobre = null;
  escena.classList.remove('con-resalte');
}

// Monta un plano; devuelve null si el usuario ya cambió de vista o no hay plano.
async function montar(nombre) {
  const mio = ++turno;
  limpiarPlano();
  let svg;
  try {
    svg = await traerSvg(nombre);
  } catch (err) {
    if (mio === turno) {
      visor.vaciar(h('p', { class: 'vacio' }, `El plano ${nombre}.svg no se pudo abrir (${err.message}). La lista de la derecha sigue disponible.`));
    }
    return null;
  }
  if (mio !== turno) return null;
  visor.montar(svg);
  if (!sinMovimiento()) svg.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.23,1,.32,1)' });
  return svg;
}

function cabecera(titulo, conVolver) {
  $('.mesa').hidden = false;
  $('#resumen').hidden = true;
  $('#titulo-plano').textContent = titulo;
  $('#volver').hidden = !conVolver;
  $('#volver').textContent = `Volver a la sección ${sec.id}`;
}

// ---------- Resumen por planta ----------
function abrirResumen(planta) {
  turno++;
  limpiarPlano();
  vista = { tipo: 'resumen', planta };
  marcarSeccion();
  $('.mesa').hidden = true;
  const caja = $('#resumen');
  caja.hidden = false;
  const p = PLANTAS[planta];
  caja.replaceChildren(
    h('div', { class: 'miga' }, h('h2', null, `Resumen ${p.titulo} · secciones ${p.rango}`), h('span', { class: 'espacio' }),
      h('span', { class: 'nota' }, 'Cada celda es un componente del kit en una sección; clic para abrirlo en el plano.')),
    h('div', { class: 'resumen-cuerpo' }, construirResumen(datos, planta, escenario, fila => {
      if (!fila.equipo) abrirSeccion(datos.secciones.find(x => x.id === fila.seccion));
      else irA(fila);
    })),
    h('div', { class: 'pie' }, h('ul', { class: 'leyenda' },
      h('li', null, h('i', { class: 'm stock' }), 'En stock'),
      h('li', { class: 'solo-b' }, h('i', { class: 'm oc' }), 'Con OC a tiempo'),
      h('li', null, h('i', { class: 'm parcial' }), 'Cobertura parcial'),
      h('li', null, h('i', { class: 'm' }), 'Falta'),
      h('li', null, h('span', { class: 'punto' }, '·'), 'El kit no lo pide'))));
}

// ---------- Vista de sección ----------
async function abrirSeccion(s) {
  sec = s;
  vista = { tipo: 'seccion' };
  marcarSeccion();
  cabecera(`Sección ${s.id} · Planta ${s.planta} · inicio ${fecha(s.inicio)}`, false);
  info = new Map();
  panelSeccion();
  const svg = await montar(`seccion-${s.planta.toLowerCase()}`);
  if (!svg) return;
  svg.querySelectorAll('g[data-equipo]').forEach(g => {
    const e = s.equipos.find(x => tipoDe(x.nombre) === g.dataset.equipo);
    g.classList.add('equipo');
    if (!e) { g.classList.add('sin-datos'); return; }
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `Abrir despiece de ${e.nombre}`);
    g.dataset.nombreEquipo = e.nombre;
    g.querySelectorAll('.pieza').forEach(p => {
      p.dataset.estado = estado(e.componentes.find(x => String(x.codigo) === p.dataset.codigo));
    });
  });
}

function panelSeccion() {
  const filas = sec.equipos.map(e => {
    const a = avance(e.componentes), linea = !tipoDe(e.nombre);
    return h('li', null, h('button', {
      class: 'equipo-item', 'data-nombre-equipo': e.nombre,
      onclick: () => linea ? abrirLinea() : irAEquipo(e),
      onpointerenter: () => resaltarEquipo(e.nombre, true), onpointerleave: () => resaltarEquipo(e.nombre, false),
      onfocus: () => resaltarEquipo(e.nombre, true), onblur: () => resaltarEquipo(e.nombre, false),
    }, h('b', null, e.nombre), h('span', null, `${a.ok} de ${a.total} disponibles`), barra(a)));
  });
  if (sec.num >= 13) {
    const de = datos.etiquetas.filter(t => t.linea === sec.num);
    filas.push(h('li', null, h('button', { class: 'equipo-item', onclick: abrirLinea },
      h('b', null, `Línea de ductos ${sec.num}`), h('span', null, `${de.filter(t => !t.codigo).length} de ${de.length} etiquetas sin código`))));
  }
  const faltan = TIPOS.filter(([t]) => (t !== 'bma' || sec.planta === 'A0') && !sec.equipos.some(e => tipoDe(e.nombre) === t));
  const a = avance(todos(sec));
  panel.replaceChildren(
    h('div', { class: 'panel-cab' }, h('h3', null, `${a.ok} de ${a.total} componentes disponibles`),
      h('p', null, 'Elija un equipo en el plano o en la lista para ver su despiece.')),
    h('ul', { class: 'lista' }, filas),
    ...faltan.map(f => h('p', { class: 'aclaracion' }, `${f[1]}: sin componentes en esta sección; se muestra neutro.`)));
}

function resaltarEquipo(nombre, si) {
  escena.querySelectorAll('g.equipo').forEach(g => { if (g.dataset.nombreEquipo === nombre) g.classList.toggle('activo', si); });
  panel.querySelector(`[data-nombre-equipo="${CSS.escape(nombre)}"]`)?.classList.toggle('activo', si);
}

// Zoom animado sobre el equipo y luego su despiece.
async function irAEquipo(e) {
  const g = [...escena.querySelectorAll('g.equipo')].find(x => x.dataset.nombreEquipo === e.nombre);
  if (g && vista.tipo === 'seccion') {
    const mio = ++turno;
    globo.hidden = true;
    await visor.enfocar(g);
    if (mio !== turno) return;
  }
  abrirEquipo(e);
}

// ---------- Despiece ----------
async function abrirEquipo(e, clave, faltaPieza) {
  vista = { tipo: 'equipo', equipo: e };
  marcarSeccion();
  cabecera(`${sec.id} · ${e.nombre}`, true);
  info = new Map(e.componentes.map(c => [String(c.codigo), c]));
  panelEquipo(e);
  const nombre = tipoDe(e.nombre) === 'bhc' ? `adicionales-${sec.planta}` : `molino-${e.kit}`;
  const svg = await montar(nombre);
  if (vista.equipo !== e) return;
  if (svg) {
    pintar(svg, p => p.dataset.codigo);
    const dibujadas = new Set(piezas.map(p => p.clave));
    panel.querySelectorAll('[data-clave]').forEach(b => {
      if (!dibujadas.has(b.dataset.clave)) b.querySelector('.datos').append(h('em', null, 'no dibujado'));
    });
  }
  if (faltaPieza) mostrarSuelta(faltaPieza);
  else if (clave) fijar(clave);
}

function pintar(svg, claveDe) {
  piezas = [...svg.querySelectorAll('.pieza')].map(el => ({ el, clave: claveDe(el) }));
  for (const { el, clave } of piezas) el.dataset.estado = estado(info.get(clave));
}

function item(clave, c, titulo, detalle) {
  return h('li', null, h('button', {
    class: 'comp', 'data-clave': clave,
    onclick: () => fijar(clave, true),
    onpointerenter: () => resaltar(clave), onpointerleave: () => resaltar(claveFija),
    onfocus: () => resaltar(clave), onblur: () => resaltar(claveFija),
  },
    h('i', { class: `m ${estado(c)}` }),
    h('span', { class: 'nombre' }, titulo),
    h('span', { class: 'estado' }, rotulo(c)),
    h('span', { class: 'datos' }, detalle)));
}

const textoOc = c => c.oc?.length ? `OC ${c.oc.map(o => `${num(o.cantidad)} el ${fecha(o.fecha)}`).join('; ')}` : 'sin OC';

const itemComp = c => item(String(c.codigo), c, c.nombre, [
  h('span', null, `Cód. ${c.codigo}`), h('span', null, `Req. ${num(c.requerido)}`),
  h('span', null, `Stock ${c.stock == null ? 'sin dato' : num(c.stock)}`),
  h('span', null, textoOc(c))]);

function panelEquipo(e) {
  const a = avance(e.componentes);
  const niveles = [...new Set(e.componentes.map(c => c.nivel))];
  panel.replaceChildren(
    h('div', { class: 'panel-cab' }, h('h3', null, e.nombre), h('p', null, `${a.ok} de ${a.total} disponibles`), barra(a)),
    h('div', { class: 'desplaza' }, niveles.map(n => [
      h('h4', null, n),
      h('ul', { class: 'lista' }, e.componentes.filter(c => c.nivel === n).map(itemComp))])));
}

// ---------- Línea de ductos (secciones 13 a 15) ----------
async function abrirLinea() {
  const mia = vista = { tipo: 'linea' };
  marcarSeccion();
  cabecera(`${sec.id} · Línea de ductos ${sec.num}`, true);
  const etiquetas = datos.etiquetas.filter(t => t.linea === sec.num);
  const porCodigo = new Map(todos(sec).map(c => [c.codigo, c]));
  const ductos = sec.equipos.find(e => e.nombre.startsWith('Ductos'));
  info = new Map();
  for (const t of etiquetas) {
    const c = t.codigo ? porCodigo.get(t.codigo) : null;
    info.set(t.etiqueta, c ? { ...c, etiqueta: t.etiqueta } : { etiqueta: t.etiqueta, codigo: t.codigo });
  }
  for (const c of ductos?.componentes ?? []) info.set(String(c.codigo), c);
  const sin = etiquetas.filter(t => !t.codigo).length;
  panel.replaceChildren(
    h('div', { class: 'panel-cab' }, h('h3', null, `Línea de ductos ${sec.num}`),
      h('p', null, sin ? `Faltan ${sin} de ${etiquetas.length} etiquetas por asociar a un código; se muestran neutras.` : `${etiquetas.length} etiquetas con código.`)),
    h('div', { class: 'desplaza' },
      ductos ? [h('h4', null, `Componentes de ${ductos.nombre}`), h('ul', { class: 'lista' }, ductos.componentes.map(itemComp))] : null,
      h('h4', null, 'Etiquetas del plano'),
      h('ul', { class: 'lista' }, etiquetas.map(t => item(t.etiqueta, info.get(t.etiqueta), t.etiqueta,
        t.codigo ? `Cód. ${t.codigo}` : '')))));
  const svg = await montar(`linea-${sec.num}`);
  if (svg && vista === mia) pintar(svg, p => p.dataset.tag ?? p.dataset.codigo);
}

// ---------- Resaltado, ficha y globo ----------
function resaltar(clave) {
  for (const p of piezas) p.el.classList.toggle('resaltada', p.clave === clave);
  escena.classList.toggle('con-resalte', piezas.some(p => p.clave === clave));
  panel.querySelectorAll('[data-clave]').forEach(b => b.classList.toggle('activo', b.dataset.clave === clave));
}

function tarjeta(titulo, ...cuerpo) {
  ficha.replaceChildren(h('div', { class: 'ficha-cab' }, h('h3', null, titulo),
    h('button', { class: 'boton', onclick: cerrarFicha }, 'Cerrar')), ...cuerpo.flat(Infinity).filter(Boolean));
  ficha.hidden = false;
}

// Columnas de TD Resumen que se muestran en la ficha.
const CAMPOS = [['Orden', f => f.orden], ['Status Pos reserva', f => f.status], ['Status spot', f => f.spot],
  ['Proveedor', f => f.proveedor], ['OC próxima', f => f.oc], ['Pos pedido', f => f.pospedido],
  ['Fecha entrega', f => f.fentrega && fecha(f.fentrega)], ['¿Pedido en fecha?', f => f.enfecha],
  ['Status activación', f => f.activacion], ['Fecha entrega activación', f => f.factivacion && fecha(f.factivacion)],
  ['LT material', f => f.lt], ['USD Reserva abierta', f => typeof f.usd === 'number' ? `$ ${num(f.usd)}` : null],
  ['Denominación usuario', f => f.denom]];
const claseStatus = v => v === 'Stock disponible' ? 'stock' : /^(OC|Solped)/.test(v ?? '') ? 'oc' : 'falta';

// Solo reservas del material en la sección en pantalla (y en el equipo abierto, si las tiene).
// Si ninguna sigue abierta, se muestran las atendidas o cerradas de la misma sección.
function reservas(codigo) {
  const enSeccion = datos.filas.filter(f => String(f.material) === String(codigo) && f.seccion === sec.id);
  const equipo = vista.tipo === 'equipo' ? enSeccion.filter(f => f.equipo === vista.equipo.nombre) : [];
  const delPlano = equipo.length ? equipo : enSeccion;
  const abiertas = delPlano.filter(f => f.estado_reserva === 'Reserva abierta');
  const lista = abiertas.length ? abiertas : delPlano;
  const titulo = !lista.length ? `Sin reserva en ${sec.id}.` : abiertas.length ? `Reserva en ${sec.id}` : `Sin reserva abierta en ${sec.id}`;
  return [h('h4', null, titulo), lista.map(f => h('dl', { class: 'reserva' },
    [['Estado reserva', x => x.estado_reserva], ...CAMPOS].map(([k, v]) => {
      const valor = v(f) ?? '–';
      return [h('dt', null, k), h('dd', null, k === 'Status Pos reserva'
        ? h('span', { class: `chip ${claseStatus(valor)}` }, String(valor)) : String(valor))];
    })))];
}

// La llave de pedido es OC (10 dígitos) seguida de la posición.
const pedido = p => /^\d{11,}$/.test(p) ? `${p.slice(0, 10)} / ${p.slice(10)}` : p;

function fijar(clave, centrar) {
  claveFija = clave;
  resaltar(clave);
  const c = info.get(clave);
  const pieza = piezas.find(p => p.clave === clave);
  panel.querySelector(`[data-clave="${CSS.escape(clave)}"]`)?.scrollIntoView({ block: 'nearest' });
  if (!c) tarjeta(pieza?.el.dataset.nombre ?? clave, h('p', null, 'Esta pieza no tiene datos en esta sección.'));
  else if (!c.estado) tarjeta(c.etiqueta, h('p', null, c.codigo ? `Código ${c.codigo}: sin datos en esta sección.` : 'Etiqueta sin código asociado todavía.'));
  else tarjeta(c.nombre,
    h('p', { class: `chip ${estado(c)}` }, rotulo(c)),
    h('dl', null, [['Código', c.codigo], c.etiqueta && ['Etiqueta', c.etiqueta], ['Requerido', num(c.requerido)],
      ['Stock', c.stock == null ? 'sin dato' : num(c.stock)], ['Nivel', c.nivel]]
      .filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, String(v))])),
    c.oc?.length ? h('table', { class: 'ocs' },
      h('thead', null, h('tr', null, h('th', null, 'OC / posición'), h('th', null, 'Cant.'), h('th', null, 'Entrega'))),
      h('tbody', null, c.oc.map(o => h('tr', null, h('td', null, pedido(o.pedido)), h('td', null, String(num(o.cantidad))), h('td', null, fecha(o.fecha))))))
      : h('p', null, 'Sin OC registrada.'),
    reservas(c.codigo),
    !pieza && h('p', { class: 'aclaracion' }, 'No está dibujado en este plano.'));
  if (centrar && pieza) pieza.el.animate?.([{ opacity: .3 }, { opacity: 1 }], { duration: 450, easing: 'ease-out' });
}

function mostrarSuelta(fila) {
  tarjeta(fila.texto, h('p', null, `${fila.equipo}: el material ${fila.material} (orden ${fila.orden}) no tiene pieza en este plano.`),
    h('p', null, fila.status ?? ''));
}

function cerrarFicha() {
  claveFija = null;
  ficha.hidden = true;
  resaltar(null);
}

// Desde una fila de la tabla.
export async function irA(fila) {
  const s = datos.secciones.find(x => x.id === fila.seccion);
  if (!s) return;
  sec = s;
  const e = s.equipos.find(x => x.nombre === fila.equipo);
  const clave = String(fila.material);
  if (!e) { await abrirSeccion(s); return mostrarSuelta(fila); }
  const existe = e.componentes.some(c => String(c.codigo) === clave);
  if (tipoDe(e.nombre)) return abrirEquipo(e, existe ? clave : null, existe ? null : fila);
  await abrirLinea();
  if (existe) fijar(clave); else mostrarSuelta(fila);
}

// ---------- Eventos del plano ----------
const bajoPuntero = t => vista.tipo === 'seccion' ? t.closest?.('g.equipo') : t.closest?.('.pieza');

function activar(t) {
  const nodo = bajoPuntero(t);
  if (!nodo) return;
  if (vista.tipo === 'seccion') {
    const e = sec.equipos.find(x => x.nombre === nodo.dataset.nombreEquipo);
    if (e) irAEquipo(e);
  } else {
    const p = piezas.find(x => x.el === nodo);
    if (p) fijar(p.clave);
  }
}

// El objetivo real se toma al pulsar: la captura del puntero cambia el del clic.
let pulsado = null, sobre = null;
escena.addEventListener('pointerdown', e => { pulsado = e.target; });
escena.addEventListener('click', () => { if (!visor.fueArrastre() && pulsado) activar(pulsado); });
escena.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target !== escena) { e.preventDefault(); activar(e.target); }
});

function salir() {
  if (sobre?.dataset.nombreEquipo) resaltarEquipo(sobre.dataset.nombreEquipo, false);
  else if (sobre) resaltar(claveFija);
  sobre = null;
  globo.hidden = true;
}
escena.addEventListener('pointerover', e => {
  const nuevo = bajoPuntero(e.target) ?? null;
  if (nuevo === sobre) return;
  salir();
  if (!nuevo) return;
  sobre = nuevo;
  let titulo, detalle;
  if (vista.tipo === 'seccion') {
    const eq = sec.equipos.find(x => x.nombre === nuevo.dataset.nombreEquipo);
    if (eq) resaltarEquipo(eq.nombre, true);
    const a = eq && avance(eq.componentes);
    titulo = eq ? eq.nombre : 'Sin componentes en esta sección';
    detalle = a ? `${a.ok} de ${a.total} disponibles` : '';
  } else {
    const p = piezas.find(x => x.el === nuevo);
    if (!p) return;
    resaltar(p.clave);
    const c = info.get(p.clave);
    titulo = c?.nombre ?? nuevo.dataset.nombre ?? nuevo.dataset.tag ?? p.clave;
    detalle = [c?.etiqueta, c?.codigo && `Cód. ${c.codigo}`, rotulo(c)].filter(Boolean).join(' · ');
  }
  globo.replaceChildren(h('b', null, titulo), h('span', null, detalle));
  globo.hidden = false;
});
escena.addEventListener('pointermove', e => {
  if (globo.hidden) return;
  globo.style.left = `${Math.min(e.clientX + 14, innerWidth - globo.offsetWidth - 8)}px`;
  globo.style.top = `${Math.min(e.clientY + 16, innerHeight - globo.offsetHeight - 8)}px`;
});
escena.addEventListener('pointerleave', salir);

$('#volver').addEventListener('click', () => abrirSeccion(sec));
$('#z-mas').addEventListener('click', () => visor.zoom(1.4, null, null, true));
$('#z-menos').addEventListener('click', () => visor.zoom(1 / 1.4, null, null, true));
$('#z-ajustar').addEventListener('click', () => visor.ajustar());

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || $('#vista-planos').hidden || !datos) return;
  if (!ficha.hidden) cerrarFicha();
  else if (vista.tipo !== 'seccion' && vista.tipo !== 'resumen') abrirSeccion(sec);
});

$('#escenario').addEventListener('click', e => {
  const b = e.target.closest('[data-esc]');
  if (!b || !datos) return;
  escenario = b.dataset.esc;
  $('#escenario').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  document.body.classList.toggle('esc-a', escenario === 'A');
  lineaTiempo();
  if (vista.tipo === 'resumen') abrirResumen(vista.planta);
  else if (vista.tipo === 'seccion') abrirSeccion(sec);
  else if (vista.tipo === 'equipo') abrirEquipo(vista.equipo, claveFija);
  else abrirLinea();
});
