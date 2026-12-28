(() => {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const demo = $('#demo'), canvas = $('#visor'), ayuda = $('#ayuda'), lienzo = $('#lienzo');
const quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- Datos de la demo (ficticios): editar acá ----------
   caja: lugar del departamento en la foto del edificio (fracción de 0 a 1)
   zoom: a dónde y cuánto se acerca la cámara antes de empezar el video
   desde / hasta / vel: tramo del video que se usa (en segundos) y su velocidad
   mira: hacia dónde arranca la cámara 360. puertas: botones dentro de la foto (u, v de 0 a 1) */
const DEPTOS = {
  a: {
    nombre: '10° A', estilo: 'Luminoso, con balcón al río', amb: 3, sup: '92 m²', lado: 'izq',
    caja: [.331, .2948, .0745, .052], zoom: { x: .366, y: .326, s: 6 }, desde: 5.95, hasta: 9, vel: 1.2,
    salas: {
      living: { mira: .47, puertas: [{ u: .79, v: .5, ir: 'balcon', t: 'Salir al balcón' }] },
      dormitorio: { mira: .5, puertas: [{ u: .655, v: .5, ir: 'living', t: 'Ir al living' }, { u: .86, v: .5, ir: 'balcon', t: 'Salir al balcón' }] },
      balcon: { mira: .5, puertas: [{ u: .95, v: .5, ir: 'living', t: 'Entrar al living' }] },
      planta: {}
    }
  },
  b: {
    nombre: '7° B', estilo: 'Loft con ladrillo a la vista', amb: 2, sup: '74 m²', lado: 'der',
    caja: [.5945, .4511, .0745, .052], zoom: { x: .6292, y: .4704, s: 5 }, desde: 1, hasta: 8.3, vel: 2.4,
    salas: {
      living: { mira: .38, puertas: [{ u: .225, v: .5, ir: 'dormitorio', t: 'Ir al dormitorio' }] },
      dormitorio: { mira: .5, puertas: [{ u: .765, v: .5, ir: 'living', t: 'Ir al living' }] }
    }
  }
};
for (const id in DEPTOS) { DEPTOS[id].id = id; DEPTOS[id].video = $('#vuelo-' + id); }

let depto = DEPTOS.a, turno = 0;
const estado = e => { demo.dataset.estado = e; };
const espera = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Apertura ---------- */
const intro = $('#intro');
const cerrarIntro = () => intro.classList.add('fin');
if (quieto || location.hash) cerrarIntro(); else { setTimeout(cerrarIntro, 3700); intro.onclick = cerrarIntro; }

/* ---------- Edificio ---------- */
const RATIO = 2400 / 1350;
let marco = {};
function encuadrar() {
  const w = demo.clientWidth, h = demo.clientHeight, cubre = Math.max(w, h * RATIO);
  const celu = w <= 860 && h > w, a = celu ? w / .46 : cubre;
  marco = { w, h, cubre, a, x: (w - a) / 2, y: celu ? 52 : (h - a / RATIO) / 2 };
  Object.assign(lienzo.style, { width: a + 'px', height: a / RATIO + 'px', left: marco.x + 'px', top: marco.y + 'px' });
}
function alejar() { demo.classList.remove('acercando'); lienzo.style.transform = ''; }
function acercar(z) {
  const { w, h, cubre, a, x, y } = marco, s = z.s * cubre / a;
  demo.classList.add('acercando');
  lienzo.style.transform = `translate(${w / 2 - x - z.x * a * s}px,${h / 2 - y - z.y * a / RATIO * s}px) scale(${s})`;
}
function mostrarFicha(d) {
  $('#f-nombre').textContent = d.nombre;
  $('#f-estilo').textContent = d.estilo;
  $('#f-amb').textContent = d.amb;
  $('#f-sup').textContent = d.sup;
  $('#ficha').classList.add('on');
}
const ocultarFicha = () => $('#ficha').classList.remove('on');
for (const d of Object.values(DEPTOS)) {
  const b = document.createElement('button');
  b.className = 'depto ' + d.lado;
  ['left', 'top', 'width', 'height'].forEach((k, i) => b.style[k] = d.caja[i] * 100 + '%');
  b.setAttribute('aria-label', `Entrar al departamento ${d.nombre}`);
  b.innerHTML = `<span>${d.nombre}</span>`;
  b.onmouseenter = b.onfocus = () => mostrarFicha(d);
  b.onmouseleave = b.onblur = ocultarFicha;
  b.onclick = () => { turno++; volar(d); };
  d.boton = b;
  $('#deptos').append(b);
  d.video.addEventListener('loadedmetadata', () => { d.video.currentTime = d.desde; }, { once: true });
  if (d.video.readyState > 0) d.video.currentTime = d.desde;
}

/* ---------- Vuelo: zoom sobre el departamento elegido y, desde ahí, su propio video ---------- */
let finVuelo = null;
async function volar(d) {
  const t = turno, v = d.video;
  depto = d;
  ocultarFicha();
  cargar(d.id + '-living').catch(() => {});
  if (!quieto) {
    v.pause(); v.currentTime = d.desde; v.playbackRate = d.vel;
    $$('.vuelo').forEach(x => x.classList.toggle('on', x === v));
    acercar(d.zoom);
    await espera(1130);
    if (t !== turno) return;
    await new Promise(async listo => {
      finVuelo = listo;
      v.onended = listo; v.onerror = listo;
      v.ontimeupdate = () => { if (v.currentTime >= d.hasta) listo(); };
      $('#t-texto').textContent = `Entrando al ${d.nombre}`;
      estado('vuelo');
      try { await v.play(); } catch { listo(); }
    });
    v.pause();
    if (t !== turno) return;
  }
  await entrar('living');
  alejar();
}
$('#saltar').onclick = () => finVuelo && finVuelo();

/* ---------- Visor 360 (WebGL) ---------- */
const gl = canvas.getContext('webgl', { antialias: false });
const ALTO = 2 * Math.PI * 1312 / 3061; // ángulo vertical que cubre cada foto
let yaw = 0, pitch = 0, fov = 1.25, sala = null, girar = true, ultimo = 0, uni = {};
const texturas = {};
if (gl) {
  const prog = gl.createProgram();
  [[gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 q;void main(){q=p;gl_Position=vec4(p,0.,1.);}'],
   [gl.FRAGMENT_SHADER, `precision highp float;varying vec2 q;uniform sampler2D t;uniform float yaw,pitch,f,asp,alto;
    void main(){vec3 d=normalize(vec3(q.x*asp*f,q.y*f,1.));
    float c=cos(pitch),s=sin(pitch);d=vec3(d.x,d.y*c+d.z*s,d.z*c-d.y*s);
    float lon=atan(d.x,d.z)+yaw,lat=asin(clamp(d.y,-1.,1.));
    gl_FragColor=texture2D(t,vec2(fract(lon/6.2831853),clamp(.5-lat/alto,.001,.999)));}`]]
  .forEach(([tipo, src]) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); });
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(prog, 'p'));
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
  ['yaw', 'pitch', 'f', 'asp', 'alto'].forEach(n => uni[n] = gl.getUniformLocation(prog, n));
}
const cargar = n => texturas[n] ||= new Promise((ok, mal) => {
  if (!gl) return mal();
  const im = new Image();
  im.onload = () => {
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    ok(tx);
  };
  im.onerror = mal;
  im.src = PANORAMAS[n];
});
let texActual = null;
function dibujar(ms) {
  requestAnimationFrame(dibujar);
  const dt = Math.min(ms - ultimo, 50); ultimo = ms;
  if (demo.dataset.estado !== 'sala' || !texActual) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  if (girar && !quieto) yaw += dt * .00011;
  const tope = Math.max(0, ALTO / 2 - fov / 2 - .02);
  pitch = Math.max(-tope, Math.min(tope, pitch));
  const f = Math.tan(fov / 2), asp = w / h;
  gl.bindTexture(gl.TEXTURE_2D, texActual);
  gl.uniform1f(uni.yaw, yaw); gl.uniform1f(uni.pitch, pitch); gl.uniform1f(uni.f, f);
  gl.uniform1f(uni.asp, asp); gl.uniform1f(uni.alto, ALTO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  for (const p of sala.puertas) {
    const lon = p.u * 2 * Math.PI - yaw, lat = (.5 - p.v) * ALTO;
    const x = Math.sin(lon) * Math.cos(lat), y0 = Math.sin(lat), z0 = Math.cos(lon) * Math.cos(lat);
    const y = y0 * Math.cos(pitch) - z0 * Math.sin(pitch), z = z0 * Math.cos(pitch) + y0 * Math.sin(pitch);
    const px = (x / z / f / asp + 1) / 2 * w, py = (1 - y / z / f) / 2 * h;
    const ve = z > .1 && px > 70 && px < w - 70 && py > 90 && py < h - 130;
    p.el.style.display = ve ? '' : 'none';
    if (ve) p.el.style.transform = `translate(-50%,-50%) translate(${px}px,${py}px)`;
  }
}

const marcar = n => $$('.ambientes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.ir === n));
async function entrar(n) {
  const d = depto, s = d.salas[n];
  $$('.ambientes button').forEach(b => b.hidden = !d.salas[b.dataset.ir]);
  let tx = null;
  if (n !== 'planta') { try { tx = await cargar(d.id + '-' + n); } catch {} }
  if (d !== depto) return;
  if (!tx) { marcar('planta'); estado('planta'); return; }
  texActual = tx; sala = s; yaw = s.mira * 2 * Math.PI; pitch = -.06; fov = 1.25; girar = true;
  $('#puertas').replaceChildren(...s.puertas.map(p => {
    p.el = document.createElement('button');
    p.el.className = 'puerta'; p.el.textContent = p.t; p.el.style.display = 'none';
    p.el.onclick = () => { turno++; entrar(p.ir); };
    return p.el;
  }));
  marcar(n); estado('sala');
  ayuda.classList.add('on');
}
const tomar = () => { girar = false; turno++; ayuda.classList.remove('on'); };
const dedos = new Map(); let pellizco = 0;
canvas.onpointerdown = e => { tomar(); canvas.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); pellizco = 0; };
canvas.onpointermove = e => {
  const a = dedos.get(e.pointerId); if (!a) return;
  if (dedos.size === 1) {
    const k = fov / canvas.clientHeight;
    yaw -= (e.clientX - a[0]) * k; pitch += (e.clientY - a[1]) * k;
  }
  dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 2) {
    const [p, q] = [...dedos.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (pellizco) zoom(pellizco / d); pellizco = d;
  }
};
canvas.onpointerup = canvas.onpointercancel = e => { dedos.delete(e.pointerId); pellizco = 0; };
const zoom = k => fov = Math.max(.6, Math.min(1.5, fov * k));
canvas.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY > 0 ? 1.07 : .93); } }, { passive: false });
canvas.onkeydown = e => {
  const m = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key];
  if (m) { e.preventDefault(); tomar(); yaw += m[0]; pitch += m[1]; }
};

/* ---------- Navegación ---------- */
$$('[data-ir]').forEach(b => b.onclick = () => { turno++; entrar(b.dataset.ir); });
$('#volver').onclick = () => { turno++; alejar(); estado('edificio'); };
$('#consultar').onclick = () => {
  turno++;
  $('#m-texto').textContent = `Hola, estuve recorriendo el ${depto.nombre} (${depto.amb} ambientes, ${depto.sup}) y me gustaría coordinar una visita.`;
  $('#mensaje').showModal();
};

/* ---------- Recorrido completo, sin tocar nada ---------- */
$('#auto').onclick = async () => {
  const t = ++turno;
  const guion = [['a', [['living', 5500], ['planta', 3500], ['dormitorio', 5000], ['balcon', 6000]]], ['b', [['living', 6500], ['dormitorio', 6000]]]];
  for (const [id, salas] of guion) {
    await volar(DEPTOS[id]);
    for (const [n, ms] of salas) {
      if (t !== turno) return;
      if (n !== 'living') await entrar(n);
      await espera(ms);
    }
    if (t !== turno) return;
    estado('edificio');
    await espera(1500);
    if (t !== turno) return;
  }
};

/* ---------- Servicios ---------- */
const tabs = $$('[role=tab]');
const elegir = (b, foco) => {
  tabs.forEach(x => { x.setAttribute('aria-selected', x === b); x.tabIndex = x === b ? 0 : -1; });
  $('#panel').setAttribute('aria-labelledby', b.id);
  $('#panel img').src = `img/k-${b.dataset.img}.webp`;
  $('#panel p').textContent = b.dataset.t;
  if (foco) b.focus();
};
tabs.forEach((b, i) => {
  new Image().src = `img/k-${b.dataset.img}.webp`;
  b.onclick = () => elegir(b);
  b.onkeydown = e => {
    const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (k) { e.preventDefault(); elegir(tabs[(i + k + tabs.length) % tabs.length], true); }
  };
});

/* ---------- Video real de drone: solo se reproduce cuando se ve ---------- */
if (!quieto) {
  const ojo = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause()), { threshold: .3 });
  $$('.alver').forEach(v => ojo.observe(v));
} else $$('.alver').forEach(v => v.controls = true);

addEventListener('resize', () => { alejar(); encuadrar(); });
encuadrar();
requestAnimationFrame(dibujar);
})();
