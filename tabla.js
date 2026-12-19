// Réplica de la hoja "TD Resumen": recuadro de conteo, segmentadores y tabla dinámica.
import { $, h, fecha, num } from './util.js';

const raiz = $('#vista-tabla');
const FECHAS = new Set(['fentrega', 'factivacion', 'fini', 'fnec']);
const NUMERICAS = new Set(['usd', 'lt', 'pospedido']);
const comparar = new Intl.Collator('es', { numeric: true }).compare;

let datos, ui, menu = null, elegir = () => {};
let segmentos = new Map();          // clave -> Set de valores seleccionados
const columnas = new Map();         // filtros por columna
const multi = new Set();            // segmentadores en selección múltiple
let orden = null;                   // {clave, dir}
let agrupar = true;
let visibles = [];

export const alElegirFila = fn => { elegir = fn; };

const vacio = v => v == null || v === '';
const texto = (k, v) => vacio(v) ? '(en blanco)' : FECHAS.has(k) ? fecha(v) : k === 'usd' ? num(v) : String(v);
const clase = s => s === 'Stock disponible' ? 'stock' : s === 'OC en curso' || s === 'Solped sincronizada' ? 'oc' : '';
// Vacíos y guiones quedan siempre al final, en ambos sentidos.
const sinValor = v => vacio(v) || v === '-';
function comparaValores(a, b, dir = 1) {
  if (sinValor(a) || sinValor(b)) return sinValor(a) - sinValor(b);
  return dir * (typeof a === 'number' && typeof b === 'number' ? a - b : comparar(String(a), String(b)));
}
const filtrar = (omitirSeg, omitirCol) => datos.filas.filter(f =>
  [...segmentos].every(([k, s]) => k === omitirSeg || s.has(f[k])) &&
  [...columnas].every(([k, s]) => k === omitirCol || s.has(f[k])));
const inicial = () => new Map(Object.entries(datos.filtro_inicial).map(([k, v]) => [k, new Set(v)]));

export function cargar(d) {
  const primera = !datos;
  datos = d;
  if (primera) { segmentos = inicial(); armar(); }
  cerrarMenu();
  pintar();
}

function armar() {
  ui = {
    estado: h('div', { class: 'recuadro' }),
    seg: h('div', { class: 'segmentadores' }),
    cab: h('thead'), cuerpo: h('tbody'),
    cuenta: h('span'), suma: h('strong'),
    vacio: h('p', { class: 'vacio', hidden: true }, 'Ninguna fila cumple los filtros. Borre un filtro o use "Restablecer filtros".'),
  };
  const rollo = h('div', { class: 'rollo' }, h('table', { class: 'td' }, ui.cab, ui.cuerpo), ui.vacio);
  const ocultar = h('button', { class: 'boton', 'aria-expanded': 'true', onclick: () => {
    const oculto = raiz.classList.toggle('sin-riel');
    ocultar.textContent = oculto ? 'Mostrar segmentadores' : 'Ocultar segmentadores';
    ocultar.setAttribute('aria-expanded', String(!oculto));
  } }, 'Ocultar segmentadores');
  raiz.replaceChildren(
    h('aside', { class: 'riel', 'aria-label': 'Segmentadores' }, ui.estado, ui.seg),
    h('div', { class: 'principal' },
      h('div', { class: 'herramientas' }, ocultar,
        h('button', { class: 'boton', onclick: () => { segmentos = inicial(); columnas.clear(); multi.clear(); orden = null; pintar(); } }, 'Restablecer filtros'),
        h('label', null, h('input', { type: 'checkbox', checked: true, onchange: e => { agrupar = e.target.checked; pintar(); } }), 'Agrupar por Orden'),
        h('span', { class: 'espacio' }), h('span', { class: 'pista' }, 'Clic en una fila para verla en el plano')),
      rollo,
      h('div', { class: 'totales' }, ui.cuenta, h('span', null, 'Suma USD Reserva abierta: ', ui.suma))));
  ui.cuerpo.addEventListener('click', e => abrirFila(e.target));
  ui.cuerpo.addEventListener('keydown', e => {
    if (e.key === 'Enter') abrirFila(e.target);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const tr = e.target.closest('tr');
      (e.key === 'ArrowDown' ? tr.nextElementSibling : tr.previousElementSibling)?.focus();
    }
  });
}

function abrirFila(t) {
  const tr = t.closest('tr');
  if (tr && !String(getSelection())) elegir(visibles[tr.dataset.i]);
}

function pintar() {
  const filas = filtrar();
  pintarEstado(filas);
  pintarSegmentos();
  pintarCabecera();
  pintarCuerpo(filas);
  ui.cuenta.textContent = `${filas.length} de ${datos.filas.length} filas`;
  ui.suma.textContent = num(filas.reduce((s, f) => s + (f.usd || 0), 0));
  ui.vacio.hidden = filas.length > 0;
}

function pintarEstado(filas) {
  const cuenta = new Map();
  for (const f of filas) cuenta.set(f.status, (cuenta.get(f.status) || 0) + 1);
  ui.estado.replaceChildren(h('table', null,
    h('thead', null, h('tr', null, h('th', null, 'Status'), h('th', null, 'N° Posiciones OT'))),
    h('tbody', null, [...cuenta].sort((a, b) => comparaValores(a[0], b[0])).map(([s, n]) =>
      h('tr', null, h('td', { class: clase(s) }, texto('status', s)), h('td', null, String(n))))),
    h('tfoot', null, h('tr', null, h('td', null, 'Total'), h('td', null, String(filas.length))))));
}

function pintarSegmentos() {
  const rollos = [...ui.seg.querySelectorAll('ul')].map(u => u.scrollTop);
  const foco = document.activeElement?.dataset?.foco;
  ui.seg.replaceChildren(...datos.filtros.map(({ clave, titulo }) => {
    const valores = [...new Set(datos.filas.map(f => f[clave]))].sort((a, b) => comparaValores(a, b));
    const conDatos = new Set(filtrar(clave).map(f => f[clave]));
    const sel = segmentos.get(clave);
    valores.sort((a, b) => conDatos.has(b) - conDatos.has(a));
    const clic = (v, e) => {
      let s;
      if (e.ctrlKey || e.metaKey || e.shiftKey || multi.has(clave)) {
        s = new Set(sel ?? valores);
        s.has(v) ? s.delete(v) : s.add(v);
      } else s = new Set([v]);
      if (!s.size || s.size === valores.length) segmentos.delete(clave); else segmentos.set(clave, s);
      pintar();
    };
    return h('section', { class: 'segmentador', 'aria-label': titulo },
      h('header', null, h('h3', { title: titulo }, titulo),
        h('button', { class: 'mini', 'aria-pressed': String(multi.has(clave)), title: 'Selección múltiple (o Ctrl + clic)', 'data-foco': `m:${clave}`,
          onclick: () => { multi.has(clave) ? multi.delete(clave) : multi.add(clave); pintar(); } }, 'Múltiple'),
        h('button', { class: 'mini', disabled: !sel, title: 'Borrar filtro', 'aria-label': `Borrar filtro ${titulo}`,
          onclick: () => { segmentos.delete(clave); pintar(); } }, 'Borrar')),
      h('ul', null, valores.map(v => h('li', null, h('button', {
        class: conDatos.has(v) ? null : 'sin-datos', 'aria-pressed': String(!sel || sel.has(v)), title: texto(clave, v),
        'data-foco': `${clave}:${v}`, onclick: e => clic(v, e) }, texto(clave, v))))));
  }));
  ui.seg.querySelectorAll('ul').forEach((u, i) => { u.scrollTop = rollos[i] || 0; });
  if (foco) ui.seg.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
}

function pintarCabecera() {
  ui.cab.replaceChildren(h('tr', null, datos.columnas.map(({ clave, titulo }) => {
    const activo = columnas.has(clave), dir = orden?.clave === clave ? orden.dir : 0;
    return h('th', { class: `c-${clave}`, 'aria-sort': dir ? (dir > 0 ? 'ascending' : 'descending') : null },
      h('button', { class: 'titulo', title: 'Ordenar', onclick: () => {
        orden = !dir ? { clave, dir: 1 } : dir > 0 ? { clave, dir: -1 } : null;
        pintar();
      } }, titulo, dir ? h('span', { class: `flecha ${dir > 0 ? 'sube' : 'baja'}` }) : null),
      h('button', { class: `filtro${activo ? ' activo' : ''}`, 'aria-label': `Filtrar ${titulo}`, title: `Filtrar ${titulo}`,
        onclick: e => abrirMenu(clave, titulo, e.currentTarget) }));
  })));
}

function pintarCuerpo(filas) {
  let lista = [...filas];
  if (orden) lista.sort((a, b) => comparaValores(a[orden.clave], b[orden.clave], orden.dir));
  else lista.sort((a, b) => comparar(a.fini ?? '', b.fini ?? '') || comparar(String(a.orden), String(b.orden)));
  if (agrupar) {
    const grupos = new Map();
    for (const f of lista) {
      if (!grupos.has(f.orden)) grupos.set(f.orden, []);
      grupos.get(f.orden).push(f);
    }
    lista = [...grupos.values()].flat();
  }
  visibles = lista;
  ui.cuerpo.replaceChildren(...lista.map((f, i) => {
    const nuevo = !agrupar || i === 0 || lista[i - 1].orden !== f.orden;
    return h('tr', { 'data-i': String(i), tabindex: '0', class: nuevo && agrupar ? 'grupo' : null },
      datos.columnas.map(({ clave }) => {
        const v = f[clave];
        const t = clave === 'orden' ? (nuevo ? String(v ?? '') : '') : vacio(v) ? '' : texto(clave, v);
        let c = `c-${clave}`;
        if (clave === 'status') c += ` ${clase(v)}`;
        if (NUMERICAS.has(clave)) c += ' n';
        if (v === 'Fuera de plazo') c += ' tarde';
        return h('td', { class: c, title: clave === 'texto' || clave === 'denom' || clave === 'proveedor' ? t : null }, t);
      }));
  }));
}

function cerrarMenu(devolverFoco = true) {
  if (!menu) return false;
  menu.el.remove();
  if (devolverFoco && menu.origen.isConnected) menu.origen.focus({ preventScroll: true });
  menu = null;
  return true;
}

// Autofiltro por columna.
function abrirMenu(clave, titulo, origen) {
  const mismo = menu?.clave === clave;
  cerrarMenu();
  if (mismo) return;
  const valores = [...new Set(filtrar(null, clave).map(f => f[clave]))].sort((a, b) => comparaValores(a, b));
  const previa = columnas.get(clave);
  const marcados = new Set(valores.filter(v => !previa || previa.has(v)));
  const lista = h('ul');
  const buscar = h('input', { type: 'search', placeholder: 'Buscar…', 'aria-label': `Buscar en ${titulo}` });
  const aplicarBtn = h('button', { class: 'boton primario' }, 'Aplicar');
  const coinciden = () => valores.filter(v => texto(clave, v).toLowerCase().includes(buscar.value.trim().toLowerCase()));
  const todo = h('input', { type: 'checkbox' });
  const sincronizar = () => {
    const c = coinciden(), n = c.filter(v => marcados.has(v)).length;
    todo.checked = n === c.length && n > 0;
    todo.indeterminate = n > 0 && n < c.length;
    aplicarBtn.disabled = n === 0;
  };
  const listar = () => {
    lista.replaceChildren(...coinciden().map(v => h('li', null, h('label', null,
      h('input', { type: 'checkbox', checked: marcados.has(v), onchange: e => { e.target.checked ? marcados.add(v) : marcados.delete(v); sincronizar(); } }),
      texto(clave, v)))));
    sincronizar();
  };
  todo.addEventListener('change', () => { coinciden().forEach(v => todo.checked ? marcados.add(v) : marcados.delete(v)); listar(); });
  buscar.addEventListener('input', () => {
    // Como en Excel: al buscar quedan marcadas solo las coincidencias.
    marcados.clear();
    coinciden().forEach(v => marcados.add(v));
    listar();
  });
  const volverAlFiltro = () => ui.cab.querySelector(`th.c-${clave} .filtro`)?.focus({ preventScroll: true });
  const terminar = () => { cerrarMenu(false); pintar(); volverAlFiltro(); };
  const aplicar = () => {
    const sel = new Set(coinciden().filter(v => marcados.has(v)));
    if (sel.size === valores.length) columnas.delete(clave); else columnas.set(clave, sel);
    terminar();
  };
  aplicarBtn.addEventListener('click', aplicar);
  buscar.addEventListener('keydown', e => { if (e.key === 'Enter' && !aplicarBtn.disabled) aplicar(); });
  const ordenarPor = dir => () => { orden = { clave, dir }; terminar(); };
  const el = h('div', { class: 'menu', role: 'dialog', 'aria-label': `Filtro de ${titulo}` },
    h('button', { class: 'linea', onclick: ordenarPor(1) }, 'Ordenar de menor a mayor'),
    h('button', { class: 'linea', onclick: ordenarPor(-1) }, 'Ordenar de mayor a menor'),
    h('button', { class: 'linea', disabled: !previa, onclick: () => { columnas.delete(clave); terminar(); } }, 'Borrar filtro de la columna'),
    buscar, h('label', null, todo, '(Seleccionar todo)'), lista,
    h('div', { class: 'acciones' }, h('button', { class: 'boton', onclick: () => cerrarMenu() }, 'Cancelar'), aplicarBtn));
  document.body.append(el);
  const r = origen.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + 4}px`;
  el.style.maxHeight = `${innerHeight - r.bottom - 12}px`;
  menu = { el, origen, clave };
  listar();
  buscar.focus();
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && cerrarMenu()) e.preventDefault(); }, true);
document.addEventListener('pointerdown', e => {
  if (menu && !menu.el.contains(e.target) && e.target !== menu.origen) cerrarMenu(false);
});
$('#tab-planos').addEventListener('click', () => cerrarMenu(false));
