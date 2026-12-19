// Visor de un SVG con zoom y arrastre sobre su viewBox.
import { sinMovimiento } from './util.js';

export function crearVisor(escena) {
  let svg = null, base = null, vb = null, cuadro = 0, respaldo = 0, arrastre = null, huboArrastre = false;

  const aplicar = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  const aPlano = (cx, cy) => new DOMPoint(cx, cy).matrixTransform(svg.getScreenCTM().inverse());

  function montar(nuevo) {
    clearTimeout(respaldo);
    cancelAnimationFrame(cuadro);
    svg = nuevo;
    const b = svg.viewBox.baseVal;
    base = b && b.width ? { x: b.x, y: b.y, w: b.width, h: b.height }
      : { x: 0, y: 0, w: parseFloat(svg.getAttribute('width')) || 1000, h: parseFloat(svg.getAttribute('height')) || 600 };
    vb = { ...base };
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    escena.replaceChildren(svg);
    aplicar();
  }

  function animar(destino, ms = 420) {
    cancelAnimationFrame(cuadro);
    if (!svg) return Promise.resolve();
    if (sinMovimiento() || document.hidden) { vb = { ...destino }; aplicar(); return Promise.resolve(); }
    const de = { ...vb }, t0 = performance.now();
    return new Promise(fin => {
      // Si el navegador pausa la animación (ventana en segundo plano), se salta al final.
      clearTimeout(respaldo);
      respaldo = setTimeout(() => { cancelAnimationFrame(cuadro); if (svg) { vb = { ...destino }; aplicar(); } fin(); }, ms + 200);
      const paso = t => {
        const p = Math.min(1, Math.max(0, (t - t0) / ms)), k = 1 - Math.pow(1 - p, 4);
        for (const c of ['x', 'y', 'w', 'h']) vb[c] = de[c] + (destino[c] - de[c]) * k;
        aplicar();
        if (p < 1) cuadro = requestAnimationFrame(paso); else { clearTimeout(respaldo); fin(); }
      };
      cuadro = requestAnimationFrame(paso);
    });
  }

  function zoom(factor, cx, cy, suave) {
    if (!svg || escena.clientWidth === 0) return;
    const r = escena.getBoundingClientRect();
    const p = aPlano(cx ?? r.left + r.width / 2, cy ?? r.top + r.height / 2);
    const w = Math.min(base.w * 1.6, Math.max(base.w / 12, vb.w / factor));
    const f = w / vb.w;
    const destino = { x: p.x - (p.x - vb.x) * f, y: p.y - (p.y - vb.y) * f, w, h: vb.h * f };
    if (suave) animar(destino, 200); else { cancelAnimationFrame(cuadro); vb = destino; aplicar(); }
  }

  // Acerca la vista a un elemento del plano.
  function enfocar(el, margen = 0.12) {
    const r = el.getBoundingClientRect();
    const a = aPlano(r.left, r.top), b = aPlano(r.right, r.bottom);
    const dx = b.x - a.x, dy = b.y - a.y;
    return animar({ x: a.x - dx * margen, y: a.y - dy * margen, w: dx * (1 + 2 * margen), h: dy * (1 + 2 * margen) });
  }

  escena.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY);
  }, { passive: false });
  escena.addEventListener('pointerdown', e => {
    huboArrastre = false;
    if (e.button === 0 && svg) arrastre = { x: e.clientX, y: e.clientY, p: aPlano(e.clientX, e.clientY), id: e.pointerId };
  });
  escena.addEventListener('pointermove', e => {
    if (!arrastre || !svg) return;
    if (!huboArrastre) {
      if (Math.hypot(e.clientX - arrastre.x, e.clientY - arrastre.y) < 4) return;
      huboArrastre = true;
      cancelAnimationFrame(cuadro);
      escena.setPointerCapture(arrastre.id);
      escena.classList.add('arrastrando');
    }
    const q = aPlano(e.clientX, e.clientY);
    vb.x += arrastre.p.x - q.x;
    vb.y += arrastre.p.y - q.y;
    aplicar();
  });
  for (const ev of ['pointerup', 'pointercancel']) {
    escena.addEventListener(ev, () => { arrastre = null; escena.classList.remove('arrastrando'); });
  }
  escena.addEventListener('keydown', e => {
    if (!svg || e.target !== escena) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { e.preventDefault(); vb.x += d[0] * vb.w * 0.08; vb.y += d[1] * vb.h * 0.08; aplicar(); }
    else if (e.key === '+') zoom(1.3, null, null, true);
    else if (e.key === '-') zoom(1 / 1.3, null, null, true);
  });

  return {
    montar, enfocar, zoom,
    ajustar: () => base && animar(base, 260),
    vaciar: nodo => { cancelAnimationFrame(cuadro); clearTimeout(respaldo); svg = null; escena.replaceChildren(nodo); },
    fueArrastre: () => huboArrastre,
  };
}
