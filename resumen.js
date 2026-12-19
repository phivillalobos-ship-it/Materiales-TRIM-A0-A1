// Resumen por planta: cada componente de kit contra cada sección, con su cobertura.
import { h, fecha } from './util.js';

export const PLANTAS = {
  A0: { titulo: 'Planta A0', rango: 'S01–S12', secciones: s => s.planta === 'A0' && s.num >= 1 },
  A1: { titulo: 'Planta A1', rango: 'S13–S15', secciones: s => s.planta === 'A1' },
};
const KITS = { BMA0: 'Molino de bolas A0', RMA0: 'Molino de barras A0', BMA1: 'Molino de bolas A1', RMA1: 'Molino de barras A1' };
const nombreKit = k => KITS[k] ?? k;

// Cobertura de un conjunto de filas de kit en un escenario.
function cobertura(filas, esc) {
  const stock = filas.filter(c => c.estado[esc] === 'stock').length;
  const oc = filas.filter(c => c.estado[esc] === 'oc').length;
  return { total: filas.length, stock, oc, falta: filas.length - stock - oc };
}

export const seccionesDe = (datos, planta) => datos.secciones.filter(PLANTAS[planta].secciones);

export function avancePlanta(datos, planta, esc) {
  const filas = seccionesDe(datos, planta).flatMap(s => s.equipos.flatMap(e => e.componentes));
  return cobertura(filas, esc);
}

export function construir(datos, planta, esc, alAbrir) {
  const secs = seccionesDe(datos, planta);
  const filas = new Map();   // kit|codigo -> {kit, codigo, nombre, porSeccion: Map(id -> filas)}
  for (const s of secs) {
    for (const e of s.equipos) {
      for (const c of e.componentes) {
        const clave = `${c.kit}|${c.codigo}`;
        if (!filas.has(clave)) filas.set(clave, { kit: c.kit, codigo: c.codigo, nombre: c.nombre, nivel: c.nivel, porSeccion: new Map() });
        const f = filas.get(clave);
        if (!f.porSeccion.has(s.id)) f.porSeccion.set(s.id, []);
        f.porSeccion.get(s.id).push({ ...c, equipo: e.nombre });
      }
    }
  }
  const grupos = new Map();
  for (const f of filas.values()) {
    if (!grupos.has(f.kit)) grupos.set(f.kit, []);
    grupos.get(f.kit).push(f);
  }

  const tot = avancePlanta(datos, planta, esc);
  const pct = n => tot.total ? `${Math.round(n / tot.total * 100)} %` : '0 %';
  const tarjeta = (titulo, valor, detalle, clase) => h('div', { class: `tarjeta ${clase ?? ''}` },
    h('span', { class: 'tarjeta-t' }, titulo), h('b', null, String(valor)), h('span', { class: 'tarjeta-d' }, detalle));

  const celda = (f, s) => {
    const rs = f.porSeccion.get(s.id);
    if (!rs) return h('td', { class: 'nada', title: `${s.id}: el kit no lo pide` }, '·');
    const c = cobertura(rs, esc), cubiertos = c.stock + c.oc;
    const clase = cubiertos === 0 ? 'falta' : cubiertos < c.total ? 'parcial' : c.oc ? 'oc' : 'stock';
    const texto = c.total > 1 ? `${cubiertos}/${c.total}` : '';
    const estado = clase === 'stock' ? 'en stock' : clase === 'oc' ? 'con OC a tiempo' : clase === 'parcial' ? 'cobertura parcial' : 'falta';
    const abrir = () => alAbrir({ seccion: s.id, equipo: rs[0].equipo, material: f.codigo });
    return h('td', { class: `cel ${clase}` }, h('button', {
      title: `${s.id} · ${f.nombre}: ${estado}${c.total > 1 ? ` (${cubiertos} de ${c.total})` : ''}`,
      'aria-label': `${s.id}, ${f.nombre}: ${estado}. Abrir en el plano`, onclick: abrir,
    }, texto));
  };

  const cuerpo = [...grupos.entries()].flatMap(([kit, lista]) => {
    const a = cobertura(lista.flatMap(f => [...f.porSeccion.values()].flat()), esc);
    return [
      h('tr', { class: 'grupo' }, h('th', { colspan: secs.length + 3, scope: 'colgroup' },
        h('span', null, nombreKit(kit)), h('span', { class: 'grupo-n' }, `${a.stock + a.oc} de ${a.total} cubiertos`))),
      lista.map(f => {
        const todas = [...f.porSeccion.values()].flat(), a = cobertura(todas, esc);
        return h('tr', null,
          h('th', { scope: 'row', class: 'comp-n' }, f.nombre),
          h('td', { class: 'cod' }, String(f.codigo)),
          secs.map(s => celda(f, s)),
          h('td', { class: 'sub' }, `${a.stock + a.oc}/${a.total}`));
      }),
    ];
  });

  return h('div', { class: 'resumen-int' },
    h('div', { class: 'tarjetas' },
      tarjeta('Componentes por armar', tot.total, `${secs.length} secciones, ${PLANTAS[planta].rango}`),
      tarjeta('En stock', tot.stock, pct(tot.stock), 'stock'),
      esc === 'B' ? tarjeta('Con OC a tiempo', tot.oc, pct(tot.oc), 'oc') : null,
      tarjeta('Faltan', tot.falta, pct(tot.falta))),
    planta === 'A0' ? h('p', { class: 'aclaracion' }, 'Sección 0 pendiente: no está incluida en este resumen.') : null,
    h('div', { class: 'matriz-caja' },
      h('table', { class: 'matriz' },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col', class: 'comp-n' }, 'Componente'), h('th', { scope: 'col' }, 'Código'),
          secs.map(s => h('th', { scope: 'col', class: 'col-sec' }, h('button', {
            title: `Abrir la sección ${s.id}`, onclick: () => alAbrir({ seccion: s.id }),
          }, h('b', null, s.id), h('time', null, fecha(s.inicio))))),
          h('th', { scope: 'col' }, 'Total'))),
        h('tbody', null, cuerpo))));
}
