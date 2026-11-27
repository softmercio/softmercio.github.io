import * as THREE from 'three';

/* ---- datos de contacto: cámbialos por los reales ---- */
const EMAIL = 'contacto@softmercio.com';
const WHATSAPP = '520000000000'; // código de país + número, sin espacios ni "+"

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const DEG = Math.PI / 180;

$('#year').textContent = new Date().getFullYear();

/* =====================================================================
   Escenas: cada <section class="scene"> define color, pose y rumbo del dragón.
   ===================================================================== */
const scenes = $$('.scene').map(el => ({
  el,
  label: el.dataset.label,
  c1: new THREE.Color(el.dataset.c1),
  c2: new THREE.Color(el.dataset.c2),
  x: +el.dataset.x, y: +el.dataset.y, scale: +el.dataset.scale,
  amp: +el.dataset.amp, alpha: +el.dataset.alpha,
  yaw: (+el.dataset.yaw || 0) * DEG, roll: (+el.dataset.roll || 0) * DEG,
  anchor: 0
}));

function measure() {
  for (const s of scenes) {
    const r = s.el.getBoundingClientRect();
    s.anchor = r.top + scrollY + r.height / 2 - innerHeight / 2;
  }
}

// estado mezclado según el scroll
const state = { c1: new THREE.Color(), c2: new THREE.Color(), x: 0, y: 0, scale: 1, amp: .3, alpha: 1, yaw: 0, roll: 0, burst: 0, index: 0 };
function sample() {
  const y = scrollY;
  let i = 0;
  while (i < scenes.length - 1 && y > scenes[i + 1].anchor) i++;
  const a = scenes[i], b = scenes[Math.min(i + 1, scenes.length - 1)];
  const span = Math.max(1, b.anchor - a.anchor);
  const raw = a === b ? 0 : clamp((y - a.anchor) / span, 0, 1);
  const t = smooth(raw);
  const mobile = innerWidth < 900;
  const pose = s => mobile
    ? { x: 0, y: s === scenes[0] ? .3 : .64, scale: s === scenes[0] ? .62 : .5, alpha: s === scenes[0] ? 1 : s.alpha * .8, yaw: -12 * DEG, roll: 0 }
    : s;
  const pa = pose(a), pb = pose(b);
  state.c1.copy(a.c1).lerp(b.c1, t);
  state.c2.copy(a.c2).lerp(b.c2, t);
  state.x = lerp(pa.x, pb.x, t);
  state.y = lerp(pa.y, pb.y, t);
  state.scale = lerp(pa.scale, pb.scale, t);
  state.amp = lerp(a.amp, b.amp, t);
  state.alpha = lerp(pa.alpha, pb.alpha, t);
  state.yaw = lerp(pa.yaw, pb.yaw, t);
  state.roll = lerp(pa.roll, pb.roll, t);
  state.burst = Math.sin(raw * Math.PI);
  state.index = raw > .5 ? Math.min(i + 1, scenes.length - 1) : i;
}

/* ---- colores del ambiente (CSS) ---- */
const root = document.documentElement;
let lastC1 = '', lastC2 = '', lastBx = '';
function paintCSS(x) {
  const c1 = '#' + state.c1.getHexString(), c2 = '#' + state.c2.getHexString();
  const bx = (50 + x * 26).toFixed(1) + '%';
  if (c1 !== lastC1) { root.style.setProperty('--c1', c1); lastC1 = c1; }
  if (c2 !== lastC2) { root.style.setProperty('--c2', c2); lastC2 = c2; }
  if (bx !== lastBx) { root.style.setProperty('--bx', bx); lastBx = bx; }
}

/* ---- navegación por puntos ---- */
const dotsEl = $('#dots');
const dots = scenes.map((s, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dot';
  b.setAttribute('aria-label', s.label);
  const label = document.createElement('span');
  label.textContent = s.label;
  b.append(label);
  b.addEventListener('click', () => s.el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: i === 0 ? 'start' : 'center' }));
  dotsEl.append(b);
  return b;
});
let lastIndex = -1;
function paintDots() {
  if (state.index === lastIndex) return;
  if (lastIndex !== -1 && !active.length) trick('rugido');
  lastIndex = state.index;
  dots.forEach((d, i) => { d.classList.toggle('is-on', i === lastIndex); d.toggleAttribute('aria-current', i === lastIndex); });
}

/* ---- aparición de textos ---- */
const io = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}, { threshold: .3 });

/* =====================================================================
   Dragón chino de neón (Three.js).
   Cada vértice se guarda en coordenadas locales respecto a un punto de la
   columna (aS: 0 = cabeza, 1 = cola). El shader calcula la columna ondulante
   y coloca cada vértice sobre ella, así todo el cuerpo nada como una serpiente.
   Tipos (aKind): 0 cuerpo · 1 cresta, cuernos y boca · 2 ojos · 3 bigotes,
   melena y cola (ondean) · 4 perla · 5 patas (dan zancadas) · 7 brillo interior.
   ===================================================================== */
const DRAGON_LEN = 4.4;
const TRAIL_N = 128;

function buildDragon() {
  const lines = [], pts = [];
  const V = (s, x, y, z, kind = 0, u = 0) => ({ s, x, y, z, kind, u });
  const seg = (a, b) => lines.push(a, b);
  const pt = a => pts.push(a);

  // cuerpo: anillos a lo largo de la columna
  const NS = 96, NV = 10;
  const rad = s => s < .07 ? lerp(.17, .23, s / .07) : .23 * (1 - Math.pow((s - .07) / .93, 1.25) * .84);
  const body = [];
  for (let i = 0; i <= NS; i++) {
    const s = i / NS, r = rad(s), ring = [];
    for (let j = 0; j < NV; j++) {
      const a = j / NV * Math.PI * 2;
      ring.push(V(s, Math.cos(a) * r, Math.sin(a) * r * .92, 0));
    }
    body.push(ring);
  }
  for (let i = 0; i <= NS; i++) {
    for (let j = 0; j < NV; j++) {
      const p = body[i][j];
      if (i % 3 === 0) seg(p, body[i][(j + 1) % NV]);                              // anillos
      if (i < NS && j % 2 === 0) seg(p, body[i + 1][j]);                            // líneas a lo largo
      if (i < NS && i % 4 === 2 && j % 2 === 1) seg(p, body[i + 1][(j + 1) % NV]); // conexiones "neuronales"
      if ((i + j) % 3 === 0) pt(p);
    }
  }
  // brillo interior (tubo de neón)
  for (let i = 0; i <= 120; i++) pt(V(i / 120, 0, 0, 0, 7));

  // cresta del lomo en zigzag
  const CREST = 64;
  let prevTip = null;
  for (let i = 0; i <= CREST; i++) {
    const s = .03 + i / CREST * .9, r = rad(s);
    const h = (.1 + (i % 2) * .05) * (1 - s * .6);
    const base = V(s, 0, r * .92, 0, 1), tip = V(s, 0, r + h, -.05, 1, 1);
    seg(base, tip);
    if (prevTip) seg(prevTip, base);
    pt(tip);
    prevTip = tip;
  }

  // patas con garras
  for (const s0 of [.16, .56]) {
    for (const side of [-1, 1]) {
      const r = rad(s0), sx = side;
      const hip = V(s0, sx * r * .85, -r * .25, 0, 5, 0);
      const hip2 = V(s0 + .025, sx * r * .8, -r * .3, 0, 5, 0);
      const knee = V(s0, sx * (r + .17), -r - .1, .1, 5, .5);
      const ankle = V(s0, sx * (r + .13), -r - .28, -.02, 5, .85);
      seg(hip, knee); seg(hip2, knee); seg(knee, ankle);
      pt(knee); pt(ankle);
      for (const d of [-1, 0, 1]) {
        const claw = V(s0, sx * (r + .13 + d * .05), -r - .37, .06 + Math.abs(d) * -.02, 5, 1);
        seg(ankle, claw); pt(claw);
      }
    }
  }

  // mechón de la cola (flamas)
  for (let k = 0; k < 7; k++) {
    const sp = (k - 3) / 3;
    let prev = V(1, 0, 0, 0, 3, 0);
    for (let n = 1; n <= 10; n++) {
      const u = n / 10;
      const p = V(1, sp * u * .16, sp * u * .28 + Math.sin(u * 3) * .03, -u * .5, 3, u);
      seg(prev, p); if (n % 2 === 0) pt(p);
      prev = p;
    }
  }

  // melena a lo largo del cuello
  for (let k = 0; k < 16; k++) {
    const s0 = .015 + k * .008, side = k % 2 ? 1 : -1;
    let prev = V(s0, side * .04, rad(s0) * .9, 0, 3, 0);
    for (let n = 1; n <= 8; n++) {
      const u = n / 8;
      const p = V(s0 + u * .07, side * (.04 + u * .14), rad(s0) + .04 + u * .22, -u * .06, 3, u);
      seg(prev, p); if (n % 2 === 0) pt(p);
      prev = p;
    }
  }

  // cabeza al estilo de los dragones chinos tradicionales (z local hacia delante)
  // [z, ancho, alto, desplazamiento vertical]
  const H = [
    [-.05, .17, .16, .02], [.05, .2, .19, .03], [.15, .2, .18, .03], [.25, .16, .13, .02],
    [.34, .13, .1, .01], [.42, .125, .09, .01], [.49, .135, .095, .015], [.55, .12, .085, .01], [.6, .07, .05, 0]
  ];
  const hr = H.map(([z, w, h, yo]) => {
    const ring = [];
    for (let j = 0; j < NV; j++) {
      const a = j / NV * Math.PI * 2;
      ring.push(V(0, Math.cos(a) * w, Math.sin(a) * h + yo, z, 0));
    }
    return ring;
  });
  hr.forEach((ring, i) => ring.forEach((p, j) => {
    if (i % 2 === 0 || i === hr.length - 1) seg(p, ring[(j + 1) % NV]);
    if (i < hr.length - 1) seg(p, hr[i + 1][j]);
    if (j % 3 === 0) pt(p);
  }));
  const Hd = (x, y, z, kind = 1, u = 0) => V(0, x, y, z, kind, u);
  const poly = (list, closed = false) => {
    for (let i = 0; i < list.length - 1; i++) seg(list[i], list[i + 1]);
    if (closed) seg(list[list.length - 1], list[0]);
  };

  for (const sx of [-1, 1]) {
    // nariz grande y redonda con fosas nasales
    const nose = [];
    for (let j = 0; j < 10; j++) {
      const a = j / 10 * Math.PI * 2;
      nose.push(Hd(sx * (.07 + Math.cos(a) * .038), .07 + Math.sin(a) * .032, .57 + Math.cos(a) * .012));
    }
    poly(nose, true);
    const nostril = [];
    for (let j = 0; j < 7; j++) {
      const a = j / 7 * Math.PI * 2;
      nostril.push(Hd(sx * (.07 + Math.cos(a) * .016), .065 + Math.sin(a) * .012, .6));
    }
    poly(nostril, true);

    // ojo almendrado con pupila
    const eye = [];
    for (let j = 0; j < 14; j++) {
      const a = j / 14 * Math.PI * 2, top = Math.sin(a) > 0;
      eye.push(Hd(sx * .178, .1 + Math.sin(a) * (top ? .038 : .026), .22 + Math.cos(a) * .065 + (top ? .0 : -.01)));
    }
    poly(eye, true);
    pt(Hd(sx * .182, .1, .235, 2));
    // pliegue bajo el ojo
    poly([Hd(sx * .17, .055, .3), Hd(sx * .18, .05, .2), Hd(sx * .17, .07, .12)]);

    // cejas de flama: tres lenguas que se enroscan hacia atrás
    const browBase = [];
    for (let k = 0; k < 3; k++) {
      const z0 = .3 - k * .085;
      const base = Hd(sx * .155, .16 + k * .005, z0);
      const mid = Hd(sx * .165, .24 + k * .015, z0 - .03);
      const tip = Hd(sx * .15, .31 + k * .025, z0 - .11);
      const curl = Hd(sx * .135, .28 + k * .02, z0 - .15);
      poly([base, mid, tip, curl]);
      pt(tip);
      browBase.push(base);
    }
    poly([Hd(sx * .14, .15, .36), ...browBase, Hd(sx * .15, .17, .02)]);

    // oreja puntiaguda
    poly([Hd(sx * .18, .13, .03), Hd(sx * .31, .23, -.11), Hd(sx * .2, .06, -.06)], true);
    poly([Hd(sx * .19, .12, .0), Hd(sx * .28, .2, -.09)]);
    pt(Hd(sx * .31, .23, -.11));

    // cuernos de asta: doble línea para dar grosor, con bandas y una rama
    const horn = off => [Hd(sx * (.07 + off), .17, .05 - off), Hd(sx * (.12 + off), .33, -.07 - off * .5), Hd(sx * (.15 + off), .48, -.19), Hd(sx * (.145 + off * .4), .63, -.27)];
    const hA = horn(0), hB = horn(.035);
    poly(hA); poly(hB);
    for (let i = 1; i < 4; i++) seg(hA[i], hB[i]);
    poly([hA[1], Hd(sx * .2, .44, .02), Hd(sx * .215, .52, .07)]);
    poly([hB[1], Hd(sx * .235, .43, .0), Hd(sx * .215, .52, .07)]);
    pt(hA[3]); pt(Hd(sx * .215, .52, .07));

    // mandíbula superior con dientes y colmillos
    const lipU = [];
    for (let i = 0; i <= 9; i++) {
      const z = .1 + i * .052;
      lipU.push(Hd(sx * (.15 - z * .11), -.045 + Math.sin(i * .9) * .006, z));
    }
    poly(lipU);
    for (let i = 1; i < 9; i++) {
      const a = lipU[i], fang = i === 3 || i === 8;
      const tip = Hd(a.x * .98, a.y - (fang ? .11 : .035), a.z + .015);
      seg(a, tip); seg(tip, lipU[i + 1]);
      if (fang) pt(tip);
    }

    // mandíbula inferior (baja cuando abre la boca)
    const lipL = [];
    for (let i = 0; i <= 9; i++) {
      const z = .06 + i * .052;
      lipL.push(Hd(sx * (.14 - z * .1), -.11 - z * .17, z, 6));
    }
    lipL.push(Hd(0, -.22, .58, 6));
    poly(lipL);
    for (let i = 1; i < 9; i++) {
      const a = lipL[i], fang = i === 7;
      const tip = Hd(a.x * .98, a.y + (fang ? .09 : .03), a.z + .015, 6);
      seg(a, tip); seg(tip, lipL[i + 1]);
      if (fang) pt(tip);
    }
    poly([Hd(sx * .13, -.15, .03, 6), Hd(sx * .1, -.22, .25, 6), Hd(sx * .05, -.27, .48, 6), Hd(0, -.27, .56, 6)]); // borde inferior

    // melena de flamas en las mejillas (ondean)
    for (let k = 0; k < 4; k++) {
      let prev = Hd(sx * .16, -.02 - k * .05, .08 - k * .02, 3, 0);
      for (let n = 1; n <= 7; n++) {
        const u = n / 7;
        const p = Hd(sx * (.16 + u * .14), -.02 - k * .05 + Math.sin(u * 3.2) * .06 - u * .05, .08 - k * .02 - u * .4, 3, u);
        seg(prev, p); if (n === 7) pt(p);
        prev = p;
      }
    }

    // bigotes largos desde el labio, junto a la nariz
    let prev = Hd(sx * .09, .0, .52, 9, 0);
    for (let n = 1; n <= 22; n++) {
      const u = n / 22;
      const p = Hd(sx * (.1 + u * .4), -.0 - u * .14 + Math.sin(u * 5) * .06, .52 - u * 1.2, 9, u);
      seg(prev, p); if (n % 4 === 0) pt(p);
      prev = p;
    }

    // barba de flamas bajo la barbilla (se mueve con la mandíbula)
    for (const dx of [.02, .06, .1]) {
      let bp = Hd(sx * dx, -.25, .46 - dx, 10, 0);
      for (let n = 1; n <= 6; n++) {
        const u = n / 6;
        const p = Hd(sx * (dx + u * .05), -.25 - u * .2, .46 - dx - u * .18, 10, u);
        seg(bp, p); bp = p;
      }
    }
  }

  // la cabeza un poco más grande que el cuello
  const HEAD = 1.3, seen = new Set();
  for (const v of [...lines, ...pts]) if (v.s === 0 && v.kind !== 4 && !seen.has(v)) { seen.add(v); v.x *= HEAD; v.y *= HEAD; v.z *= HEAD; }

  const pack = list => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(v => [v.x, v.y, v.z]), 3));
    g.setAttribute('aS', new THREE.Float32BufferAttribute(list.map(v => v.s), 1));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(list.map(v => v.kind), 1));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(list.map(v => v.u), 1));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(list.map(() => Math.random()), 1));
    return g;
  };
  return { lg: pack(lines), pg: pack(pts) };
}

const SPINE = /* glsl */`
uniform float uTime; uniform float uPhase; uniform float uAmp;
uniform float uThick; uniform float uHead; uniform float uCrest; uniform float uWhisk; uniform float uMouth; uniform float uPearl;
uniform vec4 uTrail[${TRAIL_N}]; uniform float uBodyLen; uniform float uSpin; uniform float uNear; uniform float uBlink;
attribute float aS; attribute float aKind; attribute float aU; attribute float aSeed;
bool is(float k,float n){ return abs(k-n)<0.5; }
// punto del rastro: xyz = posición, w = giro sobre su eje (voltereta al cambiar de dirección)
vec4 trailAt(float s){
  if(s<0.0){
    vec3 d=normalize(uTrail[0].xyz-uTrail[1].xyz+vec3(1e-5,0.0,0.0));
    return vec4(uTrail[0].xyz+d*(-s)*uBodyLen,uTrail[0].w);
  }
  float fi=min(s,1.0)*${(TRAIL_N - 1).toFixed(1)};
  int i=int(floor(fi));
  float t=fi-float(i);
  vec4 p0=uTrail[max(i-1,0)], p1=uTrail[i], p2=uTrail[min(i+1,${TRAIL_N - 1})], p3=uTrail[min(i+2,${TRAIL_N - 1})];
  return 0.5*((2.0*p1)+(-p0+p2)*t+(2.0*p0-5.0*p1+4.0*p2-p3)*t*t+(-p0+3.0*p1-3.0*p2+p3)*t*t*t);
}
float thick(float s){ return uThick*(1.0+0.13*sin(uTime*2.4-s*16.0)); } // respiración que recorre el cuerpo
vec3 place(vec3 L){
  float ss=is(aKind,4.0)?aS*(0.6+0.55*uHead):aS;   // la perla se mantiene delante aunque la cabeza crezca
  vec4 tr=trailAt(ss);
  vec3 c=tr.xyz;
  vec3 f=normalize(trailAt(ss-0.012).xyz-trailAt(ss+0.012).xyz+vec3(1e-5,0.0,0.0));
  bool isHead=aS<0.001&&!is(aKind,4.0)&&!is(aKind,7.0);
  if(isHead){ vec3 fx=normalize(vec3(f.x,f.y,0.0)+vec3(1e-5,0.0,0.0)); f=normalize(mix(f,normalize(fx+vec3(0.0,0.0,0.9)),uNear*0.6)); }
  vec3 perp=normalize(cross(vec3(0.0,0.0,1.0),f)+vec3(0.0,1e-5,0.0));
  vec3 toCam=normalize(cross(f,perp));
  float ang=tr.w+uSpin;
  vec3 up=normalize(cos(ang)*perp+sin(ang)*toCam);
  vec3 side=normalize(cross(up,f));
  // ondulación suave encima del recorrido
  float env=0.25+0.75*smoothstep(0.0,0.5,aS);
  c+=up*sin(6.2831*aS*2.0-uPhase)*0.07*env*uAmp+side*sin(6.2831*aS*1.3-uPhase*0.8)*0.1*env*uAmp;

  bool head=aS<0.001&&!is(aKind,4.0)&&!is(aKind,7.0);
  if(!head&&(is(aKind,0.0)||is(aKind,1.0)||is(aKind,5.0)||is(aKind,3.0))){
    float t=thick(aS);
    if(is(aKind,1.0)&&aU>0.5) L.y=L.y*t*uCrest; else L.xy*=t;
  }
  if(is(aKind,6.0)||is(aKind,10.0)) L.y-=uMouth*0.16*(L.z+0.1);        // abre la boca
  if(is(aKind,3.0)||is(aKind,9.0)||is(aKind,10.0)){
    L.y+=sin(uTime*2.6-aU*6.5+aS*9.0)*0.07*aU;
    L.x+=cos(uTime*2.1-aU*5.5+aS*7.0)*0.06*aU;
  }
  if(is(aKind,9.0)){ L.x*=1.0+(uWhisk-1.0)*aU; L.z-=(uWhisk-1.0)*aU*0.9; L.y+=sin(uTime*4.0-aU*8.0)*0.05*aU*(uWhisk-0.8); }
  if(head) L*=uHead;
  if(is(aKind,5.0)) L.z+=sin(uPhase*1.6+aS*25.0)*0.09*aU;
  if(is(aKind,4.0)) L=vec3(L.x,L.y-0.02,L.z)*(1.0+0.1*sin(uTime*3.0))*uPearl+vec3(0.0,0.02+sin(uTime*1.3)*0.05,0.0);
  return c+side*L.x+up*L.y+f*L.z;
}`;

const LINE_VERT = /* glsl */`
${SPINE}
varying float vTone; varying float vKind; varying float vU; varying float vDepth; varying float vHead;
void main(){
  vTone=clamp(aS,0.0,1.0); vKind=aKind; vU=aU;
  vHead=(aS<0.001&&!is(aKind,4.0)&&!is(aKind,7.0))?1.0:0.0;
  vec4 mv=modelViewMatrix*vec4(place(position),1.0);
  vDepth=-mv.z;
  gl_Position=projectionMatrix*mv;
}`;
const LINE_FRAG = /* glsl */`
uniform vec3 uC1; uniform vec3 uC2; uniform float uAlpha; uniform float uTime; uniform float uPearl; uniform float uMouth; uniform float uNear;
varying float vTone; varying float vKind; varying float vU; varying float vDepth; varying float vHead;
bool is(float k,float n){ return abs(k-n)<0.5; }
void main(){
  vec3 col=mix(uC1,uC2,smoothstep(0.0,1.0,vTone));
  float pulse=pow(0.5+0.5*sin(vTone*22.0-uTime*4.5),12.0);   // datos viajando de la cabeza a la cola
  float a=0.32+pulse*0.5;
  if(is(vKind,1.0)||is(vKind,6.0)) a=0.55+pulse*0.4+uMouth*0.3;
  if(is(vKind,3.0)||is(vKind,9.0)||is(vKind,10.0)){ a=0.6*(1.0-vU*0.55); }
  if(is(vKind,4.0)){ col=mix(uC1,uC2,0.35); a=0.55+0.35*uPearl; }
  if(is(vKind,5.0)) a=0.5;
  float fog=clamp(1.35-(vDepth-3.0)*0.12,0.35,1.15);
  if(vHead>0.5){ if(is(vKind,0.0)) a*=0.5; else a=min(1.0,a*(1.0+0.6*uNear)); }   // rasgos de la cara más nítidos que el cráneo
  else a*=1.0-0.65*uNear;                                                          // de cerca el cuerpo pasa a segundo plano
  gl_FragColor=vec4(col*(1.0+pulse),a*fog*uAlpha);
}`;
const POINT_VERT = /* glsl */`
${SPINE}
uniform float uSize;
varying float vTone; varying float vKind; varying float vSeed;
void main(){
  vTone=clamp(aS,0.0,1.0); vKind=aKind; vSeed=aSeed;
  vec4 mv=modelViewMatrix*vec4(place(position),1.0);
  float s=1.0;
  if(is(aKind,2.0)) s=2.2*uHead*(1.0+uMouth*0.4)*(1.0-0.92*uBlink);
  else if(is(aKind,4.0)) s=1.6*uPearl;
  else if(is(aKind,7.0)) s=9.0*(1.0-aS*0.7)*thick(aS);
  gl_PointSize=uSize*s*(0.75+0.5*aSeed)*(4.0/-mv.z);
  gl_PointSize=min(gl_PointSize,uSize*(is(aKind,7.0)?4.0:(is(aKind,2.0)?2.6:1.4)));   // de cerca no se vuelven manchas
  gl_Position=projectionMatrix*mv;
}`;
const POINT_FRAG = /* glsl */`
uniform vec3 uC1; uniform vec3 uC2; uniform float uAlpha; uniform float uTime;
varying float vTone; varying float vKind; varying float vSeed;
bool is(float k,float n){ return abs(k-n)<0.5; }
void main(){
  float d=length(gl_PointCoord-0.5);
  if(d>0.5) discard;
  vec3 col=mix(uC1,uC2,vTone);
  if(is(vKind,7.0)){ float g=exp(-d*d*14.0); gl_FragColor=vec4(col,g*0.09*uAlpha); return; }
  float core=smoothstep(0.5,0.0,d);
  float tw=0.6+0.4*sin(uTime*3.0+vSeed*40.0);
  if(is(vKind,2.0)){ col=uC1; tw=1.0; }
  if(is(vKind,4.0)){ col=mix(uC1,uC2,0.35); tw=1.0; }
  gl_FragColor=vec4(col,core*tw*uAlpha);
}`;
const GLOW_FRAG = /* glsl */`
uniform vec3 uC1; uniform vec3 uC2; uniform float uAlpha;
varying vec2 vUv;
void main(){
  vec2 q=(vUv-0.5)*2.0;
  float d=length(q);
  float g=pow(max(1.0-d,0.0),2.4);
  vec3 col=mix(uC2,uC1,smoothstep(-1.0,1.0,q.x))*g;
  gl_FragColor=vec4(col,g*0.5*uAlpha);
}`;
const SPARK_VERT = /* glsl */`
uniform float uSize; attribute float aLife; attribute float aSeed;
varying float vLife; varying float vSeed;
void main(){
  vLife=aLife; vSeed=aSeed;
  vec4 mv=modelViewMatrix*vec4(position,1.0);
  gl_PointSize=aLife>0.0?min(uSize*1.5,uSize*(0.6+aSeed*1.2)*(0.4+aLife)*(4.0/-mv.z)):0.0;
  gl_Position=projectionMatrix*mv;
}`;
const SPARK_FRAG = /* glsl */`
uniform vec3 uC1; uniform vec3 uC2; uniform float uAlpha;
varying float vLife; varying float vSeed;
void main(){
  float d=length(gl_PointCoord-0.5);
  if(d>0.5||vLife<=0.0) discard;
  float core=smoothstep(0.5,0.0,d);
  gl_FragColor=vec4(mix(uC1,uC2,vSeed*vSeed),core*vLife*uAlpha);
}`;
const MOTE_VERT = /* glsl */`
uniform float uTime; uniform float uSize; attribute float aSeed;
varying float vSeed;
void main(){
  vSeed=aSeed;
  vec3 p=position;
  p.y=mod(p.y+uTime*(0.1+aSeed*0.22)+3.0,6.0)-3.0;
  p.x+=sin(uTime*0.6+aSeed*30.0)*0.1;
  vec4 mv=modelViewMatrix*vec4(p,1.0);
  gl_PointSize=uSize*(0.3+aSeed*0.8)*(4.0/-mv.z);
  gl_Position=projectionMatrix*mv;
}`;
const MOTE_FRAG = /* glsl */`
uniform vec3 uC1; uniform vec3 uC2; uniform float uAlpha; uniform float uTime;
varying float vSeed;
void main(){
  float d=length(gl_PointCoord-0.5);
  if(d>0.5) discard;
  float a=smoothstep(0.5,0.0,d)*(0.5+0.5*sin(uTime*2.0+vSeed*50.0));
  gl_FragColor=vec4(mix(uC1,uC2,vSeed),a*0.55*uAlpha);
}`;

let three = null;
function initThree() {
  const canvas = $('#orb');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, .1, 50);
  camera.position.z = 6;

  const rig = new THREE.Group();     // posición en pantalla
  const heading = new THREE.Group(); // orientación del dragón
  rig.add(heading);
  scene.add(rig);

  const shared = {
    uTime: { value: 0 }, uPhase: { value: 0 }, uAmp: { value: 1 },
    uCurl: { value: 0 }, uRing: { value: 0 }, uLen: { value: 1 }, uThick: { value: 1 },
    uHead: { value: 1 }, uCrest: { value: 1 }, uWhisk: { value: 1 }, uMouth: { value: 0 }, uPearl: { value: 1 },
    uTrail: { value: trail }, uBodyLen: { value: DRAGON_LEN }, uSpin: { value: 0 }, uNear: { value: 0 }, uBlink: { value: 0 },
    uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uAlpha: { value: 0 },
    uSize: { value: 8 * renderer.getPixelRatio() }
  };
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: shared, ...additive,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: GLOW_FRAG
  }));
  glow.scale.set(7, 4, 1);
  glow.position.z = -1.6;
  rig.add(glow);

  const { lg, pg } = buildDragon();
  const lines = new THREE.LineSegments(lg, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, ...additive }));
  const points = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: POINT_VERT, fragmentShader: POINT_FRAG, ...additive }));
  lines.frustumCulled = points.frustumCulled = false;
  heading.add(lines, points);

  const N = innerWidth < 700 ? 70 : 150;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - .5) * 7;
    pos[i * 3 + 1] = (Math.random() - .5) * 6;
    pos[i * 3 + 2] = (Math.random() - .5) * 3;
    seed[i] = Math.random();
  }
  const mg = new THREE.BufferGeometry();
  mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  mg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  rig.add(new THREE.Points(mg, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, ...additive })));

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  resize();
  const SPARK_N = 320;
  const spGeo = new THREE.BufferGeometry();
  const spPos = new Float32Array(SPARK_N * 3), spLife = new Float32Array(SPARK_N);
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute('aLife', new THREE.BufferAttribute(spLife, 1));
  spGeo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(SPARK_N).map(() => Math.random()), 1));
  const sparkPts = new THREE.Points(spGeo, new THREE.ShaderMaterial({ uniforms: shared, vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, ...additive }));
  sparkPts.frustumCulled = false;
  rig.add(sparkPts);
  const sparks = { geo: spGeo, pos: spPos, life: spLife, vel: new Float32Array(SPARK_N * 3), n: SPARK_N, next: 0, carry: 0 };

  return { renderer, scene, camera, rig, heading, glow, shared, resize, sparks };
}

/* =====================================================================
   Bucle
   ===================================================================== */
const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', e => {
  pointer.x = e.clientX / innerWidth * 2 - 1;
  pointer.y = e.clientY / innerHeight * 2 - 1;
}, { passive: true });

/* ---- trucos del dragón: cada uno cambia su forma y sus proporciones ---- */
const BASE = { curl: 0, ring: 0, len: 1, thick: 1, head: 1, crest: 1, whisk: 1, mouth: 0, pearl: 1, speed: 0, zig: 0, cork: 0, dive: 0 };
const TRICKS = {
  rugido:     { dur: 2.4, d: { mouth: 1, head: .3, pearl: .9, crest: .45, whisk: .4, speed: 1.4, thick: .12 } },
  enroscarse: { dur: 5.2, d: { curl: 1, len: -.12, thick: .18, crest: .25, speed: .5 } },
  perseguir:  { dur: 6.0, d: { ring: 1, speed: 1.1, whisk: .35, pearl: .3 } },
  estirarse:  { dur: 3.4, d: { len: .3, thick: -.32, crest: -.35, whisk: .5, speed: 1.2 } },
  inflarse:   { dur: 2.8, d: { len: -.24, thick: .5, head: .18, crest: .8, mouth: .35 } },
  girar:      { dur: 1.8, d: { speed: 1 }, spin: true },
  zigzag:     { dur: 3.2, d: { zig: 1, speed: .7, whisk: .3 } },
  sacacorchos:{ dur: 4.6, d: { cork: 1, speed: .4, thick: .12, crest: .3 } },
  clavado:    { dur: 3.4, d: { dive: 1, speed: 1.6, len: .18, thick: -.15 } }
};
// las figuras de la danza ya mueven el cuerpo; estos trucos cambian forma y proporciones
const NAMES = ['rugido', 'estirarse', 'inflarse', 'girar'];
const P = { ...BASE };
let active = [], nextTrick = 2.5, lastTrick = '', spin = 0;
function trick(name) {
  if (reduce || active.some(a => a.name === name)) return;
  active.push({ name, t0: time });
  lastTrick = name;
}
function randomTrick() {
  const pool = NAMES.filter(n => n !== lastTrick);
  trick(pool[(Math.random() * pool.length) | 0]);
}
function updateTricks(dt) {
  if (!reduce && active.length === 0) {
    nextTrick -= dt;
    if (nextTrick <= 0) { randomTrick(); nextTrick = 2.5 + Math.random() * 3; }
  }
  Object.assign(P, BASE);
  spin = 0;
  active = active.filter(a => {
    const def = TRICKS[a.name], t = (time - a.t0) / def.dur;
    if (t >= 1) return false;
    const env = smooth(clamp(t / .22, 0, 1)) * (1 - smooth(clamp((t - .72) / .28, 0, 1)));
    for (const k in def.d) P[k] += def.d[k] * env;
    if (def.spin) spin += smooth(t) * Math.PI * 2;
    return true;
  });
  // al cambiar de sección se enrosca un poco y se estira
  P.curl = clamp(P.curl + state.burst * .45, 0, 1);
  P.len += state.burst * .08;
}

const live = { x: 0, y: 0, scale: 0, amp: .3, alpha: 0, yaw: -12 * DEG, roll: 0, c1: new THREE.Color(), c2: new THREE.Color() };
let first2 = true, intro = 0, time = 0, phase = 0, last = performance.now(), first = true, prevScroll = scrollY, scrollVel = 0, scrollDelta = 0;

/* ---- nado tipo protector de pantalla ----
   La cabeza recorre una curva suave y continua (suma de senos) por toda la
   pantalla y el cuerpo sigue exactamente el camino que dejó la cabeza. */
const trail = Array.from({ length: TRAIL_N }, () => new THREE.Vector4());
const hist = []; // posiciones recientes de la cabeza, la más nueva primero
const SEEDS = Array.from({ length: 5 }, () => Math.random() * 6.28);
/* ---- coreografía inspirada en la danza del dragón ----
   En la danza tradicional el dragón sigue una perla: si la perla sube, el dragón
   se eleva; si baja, se clava; si gira, se enrosca. Aquí la perla es invisible y
   dibuja figuras de esa danza. La cabeza la persigue con un giro máximo por
   segundo (técnica de los "gusanos procedurales"), así las curvas siempre son
   suaves, y el cuerpo sigue exactamente el camino que dejó la cabeza. */
const DANCES = {
  vagar:   { dur: [6, 9],    speed: 1.25, turn: 1.5 },  // nado libre
  perla:   { dur: [5, 7],    speed: 1.9,  turn: 2.4 },  // Zhui Zhu: persigue la perla sin alcanzarla
  ola:     { dur: [6, 8],    speed: 1.6,  turn: 2.2 },  // You Long: cruza la pantalla ondulando en S
  ocho:    { dur: [7, 9],    speed: 1.5,  turn: 2.6 },  // figura de ocho, como el taiji
  espiral: { dur: [6, 8],    speed: 1.45, turn: 3.2 },  // Pan Long: se enrosca hacia dentro y se abre
  pilar:   { dur: [7, 9],    speed: 1.4,  turn: 2.8 },  // rodea un pilar invisible mientras sube
  cara:    { dur: [6, 7.5],  speed: .8,   turn: 1.6 },  // pasa muy cerca de la pantalla
  reposo:  { dur: [2.5, 4],  speed: .45,  turn: 1.2 }   // casi flota en su lugar
};
const DANCE_ODDS = [['vagar', 18], ['perla', 16], ['ola', 14], ['ocho', 13], ['espiral', 12], ['pilar', 12], ['cara', 10], ['reposo', 5]];
const W = {
  dance: 'vagar', danceT0: 0, danceUntil: 5, speed: 1.2, turn: 1.5,
  x: 0, y: 0, z: 0, ux: 1, uy: 0, uz: 0, zW: 0, started: false,
  cx: 0, cy: 0, dir: 1, ang: 0, pX: 0, pY: 0, pZ: 0, qX: 0, qY: 0, qZ: 0, pearlNext: 0,
  face: 0, faceRoared: false, blinkAt: 3, roll: 0, rollT: 0, ax: 0, ay: 0, aUntil: 0,
  prev: null, S: .5, HW: 6, HH: 4, nx: 0
};
function startDance(name) {
  const { HW, HH } = W;
  W.dance = name;
  W.danceT0 = time;
  const [a, b] = DANCES[name].dur;
  W.danceUntil = time + a + Math.random() * (b - a);
  W.cx = clamp(W.x, -HW * .3, HW * .3);
  W.cy = clamp(W.y, -HH * .25, HH * .25);
  W.dir = W.x < 0 ? 1 : -1;
  W.ang = Math.atan2(W.y - W.cy, W.x - W.cx);
  W.pearlNext = 0;
  W.qX = W.x; W.qY = W.y; W.qZ = W.zW;
}
function nextDance() {
  const pool = DANCE_ODDS.filter(([n]) => n !== W.dance);
  let r = Math.random() * pool.reduce((t, [, w]) => t + w, 0);
  for (const [n, w] of pool) if ((r -= w) <= 0) return n;
  return 'vagar';
}

// dónde está la perla invisible según la figura que se baila (x, y en unidades locales; z en el mundo)
function pearlTarget(dt) {
  const { HW, HH } = W, ax = HW * .72, ay = HH * .62;
  const u = time - W.danceT0, D = Math.max(1, W.danceUntil - W.danceT0), p = clamp(u / D, 0, 1);
  switch (W.dance) {
    case 'perla': {
      if (time > W.pearlNext) {
        W.pearlNext = time + .9 + Math.random() * 1.1;
        W.pX = (Math.random() * 2 - 1) * ax; W.pY = (Math.random() * 2 - 1) * ay; W.pZ = -2.6 + Math.random() * 4;
      }
      const k = 1 - Math.pow(.04, dt);
      W.qX = lerp(W.qX, W.pX, k); W.qY = lerp(W.qY, W.pY, k); W.qZ = lerp(W.qZ, W.pZ, k);
      return [W.qX, W.qY, W.qZ];
    }
    case 'ola':
      return [W.dir * ax * 1.15 * (2 * p - 1) + W.dir * 1.5, ay * .75 * Math.sin(p * Math.PI * 3), .7 * Math.sin(p * Math.PI * 2)];
    case 'ocho': {
      const w = Math.PI * 2 / 5.5;
      return [W.cx + ax * .6 * Math.sin(w * u), W.cy + ay * .5 * Math.sin(2 * w * u), .9 * Math.sin(w * u)];
    }
    case 'espiral': {
      const r = ax * (.1 + .42 * Math.abs(Math.cos(Math.PI * p)));
      W.ang += dt * Math.min(3.2, W.speed / Math.max(r, .4)) * 1.15;
      return [W.cx + r * Math.cos(W.ang), W.cy + r * .8 * Math.sin(W.ang), .6 * Math.sin(W.ang * .5)];
    }
    case 'pilar': {
      W.ang += dt * 1.5;
      const R = Math.min(ax * .38, 2.4);
      return [W.cx + R * Math.cos(W.ang), lerp(-ay * .75, ay * .75, W.dir > 0 ? p : 1 - p), 1.3 * Math.sin(W.ang)];
    }
    case 'cara':
      return [W.dir * ax * .55 * (2 * p - 1), ay * .15 * Math.sin(u * .8), 2.7];
    case 'reposo':
      return [W.x + W.ux * .6, W.y + Math.sin(u * 1.2) * .3, W.zW];
    default: // vagar
      return [
        ax * Math.sin(.31 * time + SEEDS[0]) * Math.cos(.13 * time + SEEDS[1]),
        ay * Math.sin(.27 * time + SEEDS[2]),
        1.1 * Math.sin(.17 * time + SEEDS[3])
      ];
  }
}

function headPath(dt) {
  const { HW, HH } = W;
  if (!W.started) {
    W.x = -HW * 1.25; W.y = HH * .1; W.z = 0; W.ux = 1; W.uy = 0; W.uz = 0; W.zW = 0;
    W.started = true; startDance('vagar');
  }
  if (time > W.danceUntil && !reduce) startDance(nextDance());
  const def = DANCES[W.dance];

  let [tx, ty, tzW] = pearlTarget(dt);
  // el mouse inclina un poco la coreografía; el clic manda la perla a ese punto
  tx += pointer.x * HW * .12; ty -= pointer.y * HH * .12;
  if (time < W.aUntil) { tx = W.ax; ty = W.ay; tzW = .6; }
  // si se aleja demasiado, la perla lo regresa al centro
  if (Math.abs(W.x) > HW * 1.2 || Math.abs(W.y) > HH * 1.15) { tx *= .3; ty *= .3; }
  tzW = clamp(tzW, -4.8, 2.9);

  // velocidad viva: depende de la figura y nunca es constante
  const wob = 1 + .25 * Math.sin(time * .9) * Math.sin(time * .37 + 1.3);
  const target = reduce ? .5 : def.speed * wob * (1 + P.speed * .35 + scrollVel * .8) * (W.grab ? 1.6 : 1);
  W.speed = lerp(W.speed, target, 1 - Math.pow(.3, dt));
  W.turn = lerp(W.turn, W.grab ? 3.8 : def.turn, 1 - Math.pow(W.grab ? .02 : .3, dt)); // responde al instante cuando lo guías

  // gira hacia la perla, pero nunca más rápido que "turn" radianes por segundo
  let dx = tx - W.x, dy = ty - W.y, dz = tzW / W.S - W.z;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;
  const dot = clamp(W.ux * dx + W.uy * dy + W.uz * dz, -1, 1);
  if (dot < -.97) { dx = -W.uy; dy = W.ux; dz = 0; } // detrás: empieza a dar la vuelta de lado
  const ang = Math.acos(clamp(W.ux * dx + W.uy * dy + W.uz * dz, -1, 1));
  const k = ang > 1e-4 ? Math.min(1, W.turn * dt / ang) : 1;
  let ux = lerp(W.ux, dx, k), uy = lerp(W.uy, dy, k), uz = lerp(W.uz, dz, k);
  const ul = Math.hypot(ux, uy, uz) || 1;
  W.ux = ux / ul; W.uy = uy / ul; W.uz = uz / ul;

  W.x += W.ux * W.speed * dt;
  W.y += W.uy * W.speed * dt;
  W.z = clamp(W.z + W.uz * W.speed * dt, -4.8 / W.S, 2.9 / W.S);
  W.zW = W.z * W.S;

  // pasada cara a cara: ruge cuando está más cerca
  W.face = lerp(W.face, W.dance === 'cara' ? 1 : 0, 1 - Math.pow(.35, dt));
  if (W.face > .8 && W.zW > 2 && !W.faceRoared) { trick('rugido'); W.faceRoared = true; }
  if (W.face < .2) W.faceRoared = false;

  return [W.x, W.y, W.z];
}

function resample(head, segLen) {
  trail[0].set(head.x, head.y, head.z, head.r);
  let k = 1, prev = head, dist = 0, used = 0;
  for (let j = 0; j < hist.length && k < TRAIL_N; j++) {
    const q = hist[j];
    const d = Math.hypot(q.x - prev.x, q.y - prev.y, q.z - prev.z);
    while (k < TRAIL_N && k * segLen <= dist + d) {
      const t = d > 0 ? (k * segLen - dist) / d : 0;
      trail[k].set(lerp(prev.x, q.x, t), lerp(prev.y, q.y, t), lerp(prev.z, q.z, t), lerp(prev.r, q.r, t));
      k++;
    }
    dist += d; prev = q; used = j;
  }
  while (k < TRAIL_N) {                 // si falta rastro, sigue en línea recta
    const a = trail[k - 1], b = trail[Math.max(0, k - 2)];
    let dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    if (k < 2) { dx = -1; dy = 0; dz = 0; }
    trail[k].set(a.x + dx / l * segLen, a.y + dy / l * segLen, a.z + dz / l * segLen, a.w);
    k++;
  }
  if (hist.length > used + 60) hist.length = used + 60; // descarta el rastro que ya no se usa
}

function swim(dt) {
  const [hx, hy, hz] = headPath(dt);
  // voltereta suave cuando cambia de dirección (así la cresta queda arriba)
  if (W.prev) {
    const vx = hx - W.prev[0], vy = hy - W.prev[1], v = Math.hypot(vx, vy);
    if (v > 1e-5) { if (vx > .3 * v) W.rollT = 0; else if (vx < -.3 * v) W.rollT = Math.PI; }
  }
  W.prev = [hx, hy, hz];
  W.roll = lerp(W.roll, W.rollT, 1 - Math.pow(.35, dt));
  const head = { x: hx, y: hy, z: hz, r: W.roll };
  if (!hist.length) for (let i = 1; i <= 260; i++) hist.push({ x: hx - i * .03, y: hy, z: hz, r: 0 });
  const h0 = hist[0];
  if (Math.hypot(hx - h0.x, hy - h0.y, hz - h0.z) > .012) hist.unshift(head);
  resample(head, DRAGON_LEN * P.len / (TRAIL_N - 1));
  W.nx = clamp(hx * W.S / (W.HW * W.S), -1, 1);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  time += dt * (reduce ? .35 : 1);
  sample();

  // velocidad de scroll: el dragón nada más rápido mientras bajas
  scrollDelta = scrollY - prevScroll;
  scrollVel = lerp(scrollVel, Math.min(1, Math.abs(scrollDelta) / 40), 1 - Math.pow(.01, dt));
  prevScroll = scrollY;

  const k = first ? 1 : 1 - Math.pow(.0015, dt);
  const kc = Math.min(1, k * 1.4);
  const kr = 1 - Math.pow(.03, dt);
  first = false;
  live.x = lerp(live.x, state.x, k);
  live.y = lerp(live.y, state.y, k);
  live.scale = lerp(live.scale, state.scale, k);
  live.amp = lerp(live.amp, state.amp, k);
  live.alpha = lerp(live.alpha, state.alpha, k);
  live.yaw = lerp(live.yaw, state.yaw, kr);
  live.roll = lerp(live.roll, state.roll, kr);
  live.c1.lerp(state.c1, kc);
  live.c2.lerp(state.c2, kc);
  pointer.sx = lerp(pointer.sx, pointer.x, 1 - Math.pow(.02, dt));
  pointer.sy = lerp(pointer.sy, pointer.y, 1 - Math.pow(.02, dt));

  paintCSS(W.nx);
  paintDots();

  if (!three) return;
  const { renderer, scene, camera, rig, heading, shared } = three;
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  const halfW = halfH * camera.aspect;
  const introE = 1 - Math.pow(1 - intro, 3);

  updateTricks(dt);
  const energy = reduce ? .3 : clamp(.5 + live.amp + state.burst * .7 + scrollVel * .9 + P.speed * .6, 0, 3);
  phase += dt * (1.3 + energy * 2.1) * (.45 + .6 * W.speed);

  W.S = (innerWidth < 900 ? .4 : .5) * Math.min(1.2, Math.max(.7, halfW / 3.1));
  W.HW = halfW / W.S; W.HH = halfH / W.S;
  rig.scale.setScalar(W.S);
  swim(dt);
  const near = clamp(W.zW / 2.3, 0, 1);
  P.head += 1.1 * near;
  P.mouth = Math.max(P.mouth, .5 * near);
  shared.uNear.value = near;
  // parpadeo cada pocos segundos
  if (time > W.blinkAt + .16) W.blinkAt = time + 2.5 + Math.random() * 4;
  shared.uBlink.value = time > W.blinkAt ? Math.sin((time - W.blinkAt) / .16 * Math.PI) : 0;
  // chispas al rugir
  {
    const sp = three.sparks, h = trail[0], b = trail[3];
    let fx = h.x - b.x, fy = h.y - b.y, fzv = h.z - b.z;
    const fl = Math.hypot(fx, fy, fzv) || 1;
    fx /= fl; fy /= fl; fzv /= fl;
    fx = lerp(fx, 0, near * .8); fy = lerp(fy, 0, near * .8); fzv = lerp(fzv, 1, near * .8);
    const dl = Math.hypot(fx, fy, fzv) || 1; fx /= dl; fy /= dl; fzv /= dl;
    const reach = .75 * P.head * 1.3;
    sp.carry += (P.mouth > .45 && !reduce ? 160 : 0) * dt;
    while (sp.carry >= 1) {
      sp.carry -= 1;
      const i = sp.next; sp.next = (sp.next + 1) % sp.n;
      sp.pos[i * 3] = h.x + fx * reach; sp.pos[i * 3 + 1] = h.y + fy * reach - .1 * P.head; sp.pos[i * 3 + 2] = h.z + fzv * reach;
      const v = 2.2 + Math.random() * 2.5;
      sp.vel[i * 3] = fx * v + (Math.random() - .5) * 1.6;
      sp.vel[i * 3 + 1] = fy * v + (Math.random() - .5) * 1.6;
      sp.vel[i * 3 + 2] = fzv * v + (Math.random() - .5) * 1.6;
      sp.life[i] = 1;
    }
    const drag = Math.pow(.35, dt);
    for (let i = 0; i < sp.n; i++) {
      if (sp.life[i] <= 0) continue;
      sp.life[i] -= dt / 1.4;
      sp.vel[i * 3] *= drag; sp.vel[i * 3 + 1] = sp.vel[i * 3 + 1] * drag + .6 * dt; sp.vel[i * 3 + 2] *= drag;
      sp.pos[i * 3] += sp.vel[i * 3] * dt; sp.pos[i * 3 + 1] += sp.vel[i * 3 + 1] * dt; sp.pos[i * 3 + 2] += sp.vel[i * 3 + 2] * dt;
    }
    sp.geo.attributes.position.needsUpdate = true;
    sp.geo.attributes.aLife.needsUpdate = true;
  }
  P.whisk += .25 * near;
  const mid = trail[Math.floor(TRAIL_N * .35)];
  three.glow.position.set(mid.x, mid.y, mid.z - 2.5);
  heading.rotation.set(0, 0, 0);
  shared.uSpin.value = spin;
  shared.uBodyLen.value = DRAGON_LEN * P.len;

  shared.uTime.value = time;
  shared.uPhase.value = phase;
  shared.uAmp.value = (.8 + energy * .25) * (.7 + .35 * Math.min(W.speed, 2));
  shared.uCurl.value = P.curl; shared.uRing.value = P.ring; shared.uLen.value = P.len; shared.uThick.value = P.thick;
  shared.uHead.value = P.head; shared.uCrest.value = P.crest; shared.uWhisk.value = P.whisk; shared.uMouth.value = P.mouth; shared.uPearl.value = P.pearl;
  three.glow.scale.set(7 * (.8 + .2 * P.thick + .3 * P.ring), 4 * (1 + .5 * P.ring + .3 * P.curl), 1);
  shared.uC1.value.copy(live.c1);
  shared.uC2.value.copy(live.c2);
  shared.uAlpha.value = live.alpha * introE;

  renderer.render(scene, camera);
}

/* =====================================================================
   Interacción
   ===================================================================== */
const cInteres = $('#c-interes'), form = $('#contact-form'), note = $('#form-note');
$$('[data-interest]').forEach(b => b.addEventListener('click', () => {
  cInteres.value = b.dataset.interest;
  $('#contacto').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  setTimeout(() => $('#c-nombre').focus({ preventScroll: true }), reduce ? 0 : 900);
}));

const waLink = text => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
form.addEventListener('submit', e => {
  e.preventDefault();
  const via = e.submitter?.dataset.via || 'mail';
  let ok = true;
  $$('[required]', form).forEach(f => {
    const valid = f.value.trim() !== '' && (f.type !== 'email' || /^\S+@\S+\.\S+$/.test(f.value));
    f.classList.toggle('is-invalid', !valid);
    f.setAttribute('aria-invalid', String(!valid));
    if (!valid) ok = false;
  });
  if (!ok) {
    note.textContent = 'Completa nombre, correo y mensaje.';
    note.className = 'form-note err';
    form.querySelector('.is-invalid')?.focus();
    return;
  }
  const d = Object.fromEntries(new FormData(form));
  const body = `Nombre: ${d.nombre}\nEmpresa: ${d.empresa || '-'}\nCorreo: ${d.correo}\nTeléfono: ${d.telefono || '-'}\nInterés: ${d.interes}\n\n${d.mensaje}`;
  if (via === 'whatsapp') {
    window.open(waLink(`Hola Softmercio\n\n${body}`), '_blank', 'noopener');
    note.textContent = '¡Gracias! Abrimos WhatsApp con tu mensaje listo.';
  } else {
    location.href = `mailto:${EMAIL}?subject=${encodeURIComponent('Contacto web · ' + d.interes)}&body=${encodeURIComponent(body)}`;
    note.textContent = '¡Gracias! Abrimos tu correo con el mensaje listo.';
  }
  note.className = 'form-note ok';
});
form.addEventListener('input', e => e.target.classList.remove('is-invalid'));

addEventListener('resize', () => { measure(); three?.resize(); });
/* Manipulación directa (principio de diseño de Apple):
   mantén presionado en un espacio vacío y el dragón sigue tu dedo al instante;
   al soltar, se proyecta tu impulso (misma fórmula que el desplazamiento con
   inercia de Apple) y el dragón sale disparado hacia donde iba tu gesto. */
const grab = { on: false, hist: [] };
const toLocal = (cx, cy) => [(cx / innerWidth * 2 - 1) * W.HW, -(cy / innerHeight * 2 - 1) * W.HH];
const projectMomentum = (v, d = .998) => (v / 1000) * d / (1 - d);
const NOT_GRABBABLE = 'a, button, input, select, textarea, label, form, .dots, p, h1, h2, h3, li, .plan';
document.addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.target.closest(NOT_GRABBABLE)) return;
  grab.on = W.grab = true;
  grab.hist = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
  [W.ax, W.ay] = toLocal(e.clientX, e.clientY);
  W.aUntil = Infinity;
});
addEventListener('pointermove', e => {
  if (!grab.on) return;
  grab.hist.push({ x: e.clientX, y: e.clientY, t: performance.now() });
  if (grab.hist.length > 6) grab.hist.shift();
  [W.ax, W.ay] = toLocal(e.clientX, e.clientY);
}, { passive: true });
function releaseGrab() {
  if (!grab.on) return;
  grab.on = W.grab = false;
  const h = grab.hist, a = h[0], b = h[h.length - 1];
  const span = Math.max(16, b.t - a.t);
  const vx = (b.x - a.x) / span * 1000, vy = (b.y - a.y) / span * 1000; // px/s al soltar
  const px = clamp(b.x + projectMomentum(vx), 0, innerWidth);
  const py = clamp(b.y + projectMomentum(vy), 0, innerHeight);
  [W.ax, W.ay] = toLocal(px, py);
  W.aUntil = time + 2.5;
  if (Math.hypot(vx, vy) > 700) trick('rugido');   // lanzamiento fuerte: ruge
  else if (h.length < 3) randomTrick();             // toque simple: hace un truco
}
addEventListener('pointerup', releaseGrab);
addEventListener('pointercancel', releaseGrab);

/* =====================================================================
   Arranque: contador de carga y el dragón entra volando desde la izquierda.
   ===================================================================== */
three = initThree();
if (!three) root.classList.add('no-webgl');
measure();
requestAnimationFrame(frame);

// sin pantalla de carga: el dragón entra nadando en cuanto abre la página
{
  const s0 = performance.now();
  (function grow(n) {
    intro = clamp((n - s0) / 2200, 0, 1);
    if (intro < 1) requestAnimationFrame(grow);
  })(s0);
  scenes.forEach(s => io.observe(s.el));
}

/* ---- galería de trabajos al estilo Apple ----
   Tarjetas con scroll-snap; los botones ‹ › y los puntos se sincronizan con
   la posición, y los botones se apagan al llegar a cada extremo. */
{
  const track = $('#g-track'), dotsBox = $('#g-dots'), prev = $('#g-prev'), next = $('#g-next');
  if (track) {
    const cards = $$('.g-card', track);
    const gdots = cards.map((c, i) => {
      const d = document.createElement('button');
      d.type = 'button';
      d.className = 'g-dot';
      d.setAttribute('role', 'tab');
      d.setAttribute('aria-label', `Trabajo ${i + 1} de ${cards.length}`);
      d.addEventListener('click', () => go(i));
      dotsBox.append(d);
      return d;
    });
    const step = () => cards[0].getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 20);
    const current = () => Math.round(track.scrollLeft / step());
    function go(i) {
      i = clamp(i, 0, cards.length - 1);
      track.scrollTo({ left: i * step(), behavior: reduce ? 'auto' : 'smooth' });
    }
    function sync() {
      const i = current(), max = track.scrollWidth - track.clientWidth - 2;
      gdots.forEach((d, k) => d.setAttribute('aria-selected', String(k === i)));
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= max;
    }
    prev.addEventListener('click', () => go(current() - 1));
    next.addEventListener('click', () => go(current() + 1));
    track.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
    track.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(current() + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(current() - 1); }
    });
    addEventListener('resize', sync);
    sync();
  }
}
document.fonts?.ready.then(measure);
