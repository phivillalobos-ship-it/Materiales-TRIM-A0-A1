// Pantalla de ingreso de la copia publicada: los datos y los planos van cifrados (AES-GCM)
// y solo se descifran en el navegador con la contraseña. publicar.py completa SAL y VUELTAS.
const SAL = 'fBp5LtasNIElikRdOvOMDA==';
const VUELTAS = 600000;

const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const original = window.fetch.bind(window);

async function derivar(clave) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(SAL), iterations: VUELTAS },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

// Cada archivo .bin es: 12 bytes de vector inicial + contenido cifrado.
async function abrir(llave, ruta) {
  const r = await original(ruta + '.bin', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`No se encontró ${ruta}`);
  const todo = new Uint8Array(await r.arrayBuffer());
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: todo.subarray(0, 12) }, llave, todo.subarray(12));
}

function iniciar(llave) {
  window.fetch = async (ruta, opciones) => {
    if (ruta !== 'datos.json' && !/^planos\/[\w-]+\.svg$/.test(ruta)) return original(ruta, opciones);
    return new Response(await abrir(llave, ruta));
  };
  return import('./app.js');
}

const caja = document.querySelector('#acceso');
const campo = caja.querySelector('input');
const boton = caja.querySelector('button');
const error = caja.querySelector('[role=alert]');

caja.querySelector('form').addEventListener('submit', async e => {
  e.preventDefault();
  error.textContent = '';
  if (!window.isSecureContext) { error.textContent = 'Abra la página desde su enlace https.'; return; }
  boton.disabled = true;
  boton.textContent = 'Abriendo…';
  try {
    const llave = await derivar(campo.value);
    await abrir(llave, 'datos.json');
    campo.value = '';
    caja.remove();
    await iniciar(llave);
  } catch (err) {
    error.textContent = err.name === 'OperationError' ? 'Contraseña incorrecta.' : `No se pudo abrir: ${err.message}`;
    boton.disabled = false;
    boton.textContent = 'Entrar';
  }
});
campo.focus();
