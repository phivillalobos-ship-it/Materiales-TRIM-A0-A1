import { $, fecha } from './util.js';
import * as planos from './planos.js';
import * as tabla from './tabla.js';

function aviso(texto) {
  const a = $('#aviso');
  a.hidden = !texto;
  a.querySelector('span').textContent = texto || '';
}
$('#aviso button').addEventListener('click', () => aviso(''));

async function mensajeError(r) {
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
  const detalle = [...doc.querySelectorAll('p')].map(p => p.textContent.trim()).find(t => t.startsWith('Error code explanation'));
  return detalle ? detalle.replace(/^Error code explanation:\s*\d+\s*-\s*/, '').replace(/\.$/, '') : `el servidor respondió ${r.status}`;
}

async function cargar() {
  const r = await fetch('datos.json');
  if (!r.ok) throw new Error(await mensajeError(r));
  const datos = await r.json();
  $('#fecha-datos').textContent = fecha(datos.fecha_datos);
  planos.cargar(datos);
  tabla.cargar(datos);
}

function mostrar(vista) {
  for (const v of ['planos', 'tabla']) {
    $('#tab-' + v).setAttribute('aria-selected', String(v === vista));
    $('#vista-' + v).hidden = v !== vista;
  }
  $('#escenario').hidden = vista !== 'planos';
  $('#globo').hidden = true;
  history.replaceState(null, '', vista === 'tabla' ? '#tabla' : location.pathname);
}
$('#tab-planos').addEventListener('click', () => mostrar('planos'));
$('#tab-tabla').addEventListener('click', () => mostrar('tabla'));

$('#actualizar')?.addEventListener('click', async e => {
  const b = e.currentTarget;
  b.disabled = true;
  b.classList.add('ocupado');
  b.textContent = 'Releyendo el Excel…';
  aviso('');
  try {
    const r = await fetch('/api/regenerar', { method: 'POST' });
    if (!r.ok) throw new Error(await mensajeError(r));
    await cargar();
    b.textContent = 'Datos actualizados';
    setTimeout(() => { if (!b.disabled) b.textContent = 'Actualizar datos'; }, 2500);
  } catch (err) {
    aviso(`No se pudieron actualizar los datos: ${err.message}. Si el Excel está abierto, ciérrelo y vuelva a intentar.`);
    b.textContent = 'Actualizar datos';
  } finally {
    b.disabled = false;
    b.classList.remove('ocupado');
  }
});

tabla.alElegirFila(fila => { mostrar('planos'); planos.irA(fila); });

mostrar(location.hash === '#tabla' ? 'tabla' : 'planos');
cargar()
  .catch(err => aviso(`No se pudieron cargar los datos: ${err.message}. Recargue la página.`))
  .finally(() => { $('#cargando').hidden = true; });
