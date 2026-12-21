// Portada de entrada: líneas flotantes en canvas y botón INGRESAR. No pide contraseña ni protege nada:
// solo es la pantalla de bienvenida; la aplicación carga debajo.
const portada = document.getElementById('portada');
const lienzo = document.getElementById('lineas');
const ctx = lienzo.getContext('2d');
const CFG = { olas: [0.16, 0.5, 0.84], lineas: 8, radio: 6, fuerza: -2, velocidad: 1.2, colores: ['#F97316', '#151414', '#6a6a6a'] };
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
let ancho = 0, alto = 0, mx = -1e4, my = -1e4, tx = 0, ty = 0, vivo = true;
const t0 = performance.now();

document.body.classList.add('con-portada');

function medir() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  ancho = lienzo.clientWidth;
  alto = lienzo.clientHeight;
  lienzo.width = ancho * dpr;
  lienzo.height = alto * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (quieto) pintar(performance.now());
}

function pintar(ahora) {
  if (!vivo) return;
  const t = quieto ? 0 : (ahora - t0) / 1000 * CFG.velocidad;
  const px = mx > -1e3 ? (mx - ancho / 2) / ancho : 0;
  const py = my > -1e3 ? (my - alto / 2) / alto : 0;
  tx += (px * 18 - tx) * 0.05;
  ty += (py * 12 - ty) * 0.05;
  ctx.clearRect(0, 0, ancho, alto);
  const g = ctx.createLinearGradient(0, 0, ancho, 0);
  CFG.colores.forEach((c, i) => g.addColorStop(i / 2, c));
  ctx.strokeStyle = g;
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  const sep = Math.max(9, alto * 0.18 / CFG.lineas), R = CFG.radio * 28;
  CFG.olas.forEach((wy, wi) => {
    for (let i = 0; i < CFG.lineas; i++) {
      const base = alto * wy + (i - (CFG.lineas - 1) / 2) * sep, amp = 14 + i * 2.2, k = 0.0042 + wi * 0.0009, fase = i * 0.55 + wi * 1.7;
      ctx.beginPath();
      for (let x = -20; x <= ancho + 20; x += 6) {
        let y = base + Math.sin(x * k + t * 0.9 + fase) * amp + Math.sin(x * k * 2.3 - t * 0.6 + fase) * amp * 0.35;
        const dx = x - mx + tx, dy = y - my + ty, d2 = dx * dx + dy * dy;
        if (d2 < R * R * 4) y += CFG.fuerza * 14 * Math.exp(-d2 / (R * R)) * (dy < 0 ? -1 : 1);
        const X = x + tx * (0.4 + wi * 0.3), Y = y + ty * (0.4 + wi * 0.3);
        x === -20 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
      }
      ctx.globalAlpha = 0.55 + 0.45 * (i / CFG.lineas);
      ctx.stroke();
    }
  });
  ctx.globalAlpha = 1;
  if (!quieto) requestAnimationFrame(pintar);
}

function entrar() {
  if (!portada.isConnected) return;
  portada.classList.add('fuera');
  document.body.classList.remove('con-portada');
  removeEventListener('keydown', tecla);
  setTimeout(() => { vivo = false; portada.remove(); }, 700);
}
function tecla(e) {
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); entrar(); }
}

portada.addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; });
portada.addEventListener('pointerleave', () => { mx = my = -1e4; });
document.getElementById('ingresar').addEventListener('click', entrar);
addEventListener('keydown', tecla);
addEventListener('resize', medir);
medir();
requestAnimationFrame(pintar);
document.getElementById('ingresar').focus({ preventScroll: true });
