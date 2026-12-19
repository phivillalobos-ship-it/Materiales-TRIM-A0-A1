// Creación de nodos sin innerHTML y formatos en español.
export function h(tag, props, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat(Infinity).filter(x => x != null && x !== false));
  return el;
}

export const $ = s => document.querySelector(s);

export function fecha(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : (v ?? '');
}

const miles = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0, useGrouping: 'always' });
export const num = v => (typeof v === 'number' ? miles.format(v) : (v ?? ''));
export const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
