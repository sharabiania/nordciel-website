import * as THREE from 'three';
import { Text } from 'troika-three-text';
import { initI18n, t as tr, getLang, setLang, onLangChange, formatDate, LANGUAGES, BUILD } from './i18n.js?v=__BUILD__';
import { email, openMail, SOCIALS } from './contact.js?v=__BUILD__';
import { CATEGORIES } from './projects.js?v=__BUILD__';
import { NEWS } from './news.js?v=__BUILD__';
import { setCursorHover } from './cursor.js?v=__BUILD__';

await initI18n();
const up = (key, params) => String(tr(key, params)).toUpperCase();

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const FONTS = 'https://cdn.jsdelivr.net/npm/@fontsource';
const F_DISPLAY = `${FONTS}/space-grotesk@5.1.0/files/space-grotesk-latin-700-normal.woff`;
const F_MED = `${FONTS}/space-grotesk@5.1.0/files/space-grotesk-latin-500-normal.woff`;
const F_BODY = `${FONTS}/inter@5.1.0/files/inter-latin-400-normal.woff`;

const COL = { mint: 0x3df5b0, violet: 0x7b6cff, cyan: 0x2bd9ff, text: 0xe8ecff, muted: 0x9aa3c7, dark: 0x050816 };
const SECTIONS = ['home', 'work', 'news', 'services', 'contact'];
const navLabels = () => SECTIONS.map((s) => up(`nav.${s}`));
/** A section's two-digit number, as shown above its title ("02"). */
const secNum = (name) => String(SECTIONS.indexOf(name) + 1).padStart(2, '0');
const YEAR = new Date().getFullYear();
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Phones and tablets get a lighter scene (fewer stars, lower pixel ratio, no glass refraction).
const LOW_POWER = window.matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;

const V3 = THREE.Vector3;
const smooth = THREE.MathUtils.smoothstep;

// ---------------------------------------------------------------------------
// Renderer / scene
// ---------------------------------------------------------------------------
const canvas = document.getElementById('sky');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (err) {
  document.body.classList.remove('boot');
  document.body.classList.add('fallback');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW_POWER ? 1.5 : 2));
renderer.setClearColor(COL.dark, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(COL.dark, 0.018);
// Layout is computed for BASE_FOV; flights temporarily widen the FOV for a sense of speed.
const BASE_FOV = 60;
const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 300);
scene.add(camera);

const uTime = { value: 0 };

// ---------------------------------------------------------------------------
// Background: stars + aurora (follows the camera so it always surrounds you)
// ---------------------------------------------------------------------------
const bg = new THREE.Group();
scene.add(bg);

const STAR_COUNT = LOW_POWER ? 2200 : 3500;
const starPos = new Float32Array(STAR_COUNT * 3);
const starSize = new Float32Array(STAR_COUNT);
for (let i = 0; i < STAR_COUNT; i++) {
  const r = 40 + Math.random() * 80;
  const th = Math.random() * Math.PI * 2;
  const ph = Math.acos(2 * Math.random() - 1);
  starPos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
  starSize[i] = Math.random() * 1.5 + 0.5;
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
starGeo.setAttribute('size', new THREE.BufferAttribute(starSize, 1));
const stars = new THREE.Points(starGeo, new THREE.ShaderMaterial({
  uniforms: { uTime, uPixelRatio: { value: renderer.getPixelRatio() } },
  vertexShader: `
    attribute float size; uniform float uTime; uniform float uPixelRatio; varying float vTw;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vTw = 0.6 + 0.4 * sin(uTime * 2.0 + position.x * 10.0);
      gl_PointSize = size * uPixelRatio * (90.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying float vTw;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), smoothstep(0.5, 0.0, d) * vTw);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
}));
bg.add(stars);

// ---------------------------------------------------------------------------
// Constellations: every few seconds a handful of nearby stars (as seen on
// screen) are linked by a minimum spanning tree, drawn line by line, held,
// then faded out. Lines live in the star field, so they drift with it.
// ---------------------------------------------------------------------------
const constellations = [];
const constellationLayer = new THREE.Group();
stars.add(constellationLayer);

const nodeMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uPixelRatio: { value: renderer.getPixelRatio() } },
  vertexShader: `
    attribute float aAlpha; uniform float uPixelRatio; varying float vA;
    void main() {
      vA = aAlpha;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = 14.0 * uPixelRatio;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying float vA;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float core = smoothstep(0.12, 0.0, d);
      float halo = smoothstep(0.5, 0.0, d) * 0.35;
      gl_FragColor = vec4(mix(vec3(0.24, 0.96, 0.69), vec3(1.0), core), (core + halo) * vA);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
});

const _w = new V3();
function screenStars() {
  // Project every star once; keep those comfortably on screen.
  stars.updateMatrixWorld();
  const out = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    _w.fromArray(starPos, i * 3).applyMatrix4(stars.matrixWorld).project(camera);
    if (_w.z < 1 && Math.abs(_w.x) < 0.92 && Math.abs(_w.y) < 0.85) out.push({ i, x: _w.x * camera.aspect, y: _w.y });
  }
  return out;
}

// Screen rectangles (x scaled by aspect) of the text, cards and menu currently
// on screen, so constellations only form in empty sky.
const _box = new THREE.Box3();
const _corner = new V3();
function contentBoxes() {
  const boxes = [];
  const roots = [hud];
  if (current >= 0) roots.push(sections[SECTIONS[current]]);
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const isPanel = o.isMesh && o.material?.uniforms?.uSize;
      if (!(o instanceof Text) && !isPanel && !o.userData.avoid) return;
      if (!o.visible) return;
      _box.setFromObject(o);
      if (_box.isEmpty()) return;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        _corner.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).project(camera);
        x0 = Math.min(x0, _corner.x); x1 = Math.max(x1, _corner.x);
        y0 = Math.min(y0, _corner.y); y1 = Math.max(y1, _corner.y);
      }
      boxes.push([x0 * camera.aspect, x1 * camera.aspect, y0, y1]);
    });
  }
  return boxes;
}
const PAD = 0.05;
const inBoxes = (boxes, x, y) => boxes.some(([x0, x1, y0, y1]) => x > x0 - PAD && x < x1 + PAD && y > y0 - PAD && y < y1 + PAD);
const edgeHitsBoxes = (boxes, a, b) => {
  for (let k = 1; k < 10; k++) {
    const f = k / 10;
    if (inBoxes(boxes, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f)) return true;
  }
  return false;
};

function spawnConstellation() {
  const used = new Set(constellations.flatMap((c) => c.nodes));
  const boxes = contentBoxes();
  const pool = screenStars().filter((s) => !used.has(s.i) && !inBoxes(boxes, s.x, s.y));
  if (pool.length < 20) return false;
  // Prefer the sky above/around the content: upper half or the sides.
  const seeds = pool.filter((s) => starSize[s.i] > 1.2 && (s.y > 0.2 || Math.abs(s.x) > camera.aspect * 0.6));
  const seed = (seeds.length ? seeds : pool)[Math.floor(Math.random() * (seeds.length || pool.length))];
  const R = 0.8;
  const near = pool
    .map((s) => ({ ...s, d: Math.hypot(s.x - seed.x, s.y - seed.y) }))
    .filter((s) => s.d < R && s.i !== seed.i)
    .sort((a, b) => a.d - b.d);
  // Skip stars crowding an already chosen one, so shapes read clearly.
  const chosen = [seed];
  const want = 5 + Math.floor(Math.random() * 4);
  for (const s of near) {
    if (chosen.length >= want) break;
    if (chosen.every((c) => Math.hypot(c.x - s.x, c.y - s.y) > 0.16)
      && !edgeHitsBoxes(boxes, chosen.reduce((m, c) => (Math.hypot(c.x - s.x, c.y - s.y) < Math.hypot(m.x - s.x, m.y - s.y) ? c : m)), s)) {
      chosen.push(s);
    }
  }
  if (chosen.length < 4) return false;

  // Prim's MST in screen space, recording draw order from the seed outwards.
  const n = chosen.length;
  const inTree = new Array(n).fill(false);
  inTree[0] = true;
  const edgesList = [];
  const dist = (a, b) => Math.hypot(chosen[a].x - chosen[b].x, chosen[a].y - chosen[b].y);
  const crosses = (a, b) => edgeHitsBoxes(boxes, chosen[a], chosen[b]);
  for (let k = 1; k < n; k++) {
    let best = null;
    for (let a = 0; a < n; a++) if (inTree[a]) for (let b = 0; b < n; b++) if (!inTree[b]) {
      const d = dist(a, b);
      if ((!best || d < best.d) && !crosses(a, b)) best = { a, b, d };
    }
    if (!best) return false; // can't connect without crossing content; try again soon
    inTree[best.b] = true;
    edgesList.push([best.a, best.b]);
  }
  // Sometimes close a loop between two nodes, like many real asterisms.
  if (n >= 5 && Math.random() < 0.4) {
    const deg = new Array(n).fill(0);
    edgesList.forEach(([a, b]) => { deg[a]++; deg[b]++; });
    const leaves = [...deg.keys()].filter((i) => deg[i] === 1);
    let best = null;
    for (const a of leaves) for (let b = 0; b < n; b++) {
      if (a === b || edgesList.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) continue;
      const d = dist(a, b);
      if (d < 0.5 && (!best || d < best.d) && !crosses(a, b)) best = { a, b, d };
    }
    if (best) edgesList.push([best.a, best.b]);
  }

  const P = (k) => new V3().fromArray(starPos, chosen[k].i * 3);
  const linePos = new Float32Array(edgesList.length * 6);
  const lineCol = new Float32Array(edgesList.length * 6);
  const cA = new THREE.Color(COL.mint);
  const cB = new THREE.Color(COL.cyan);
  edgesList.forEach(([a], e) => {
    P(a).toArray(linePos, e * 6);
    P(a).toArray(linePos, e * 6 + 3);
    cA.toArray(lineCol, e * 6);
    cB.toArray(lineCol, e * 6 + 3);
  });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lg.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));

  const nodePos = new Float32Array(n * 3);
  chosen.forEach((_, k) => P(k).toArray(nodePos, k * 3));
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
  ng.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
  const nodes = new THREE.Points(ng, nodeMaterial());

  constellationLayer.add(lines, nodes);
  const EDGE_STEP = 0.32;
  const EDGE_DUR = 0.7;
  constellations.push({
    nodes: chosen.map((c) => c.i),
    edges: edgesList,
    from: edgesList.map(([a]) => P(a)),
    to: edgesList.map(([, b]) => P(b)),
    lines, nodesObj: nodes, n,
    born: uTime.value,
    drawEnd: (edgesList.length - 1) * EDGE_STEP + EDGE_DUR,
    EDGE_STEP, EDGE_DUR,
    hold: 2.6, fade: 1.8,
  });
  return true;
}

let nextConstellation = 1.5;
function updateConstellations(time) {
  if (reduceMotion) return;
  if (transition) {
    // Clear the sky while flying; start fresh shortly after arriving.
    constellations.forEach((k) => { k.leaveAt ??= time; });
    nextConstellation = Math.max(nextConstellation, time + 1.2);
  } else if (time > nextConstellation) {
    const ok = constellations.length >= 2 || spawnConstellation();
    nextConstellation = time + (ok ? 2.4 + Math.random() * 1.6 : 0.25);
  }
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  for (let c = constellations.length - 1; c >= 0; c--) {
    const k = constellations[c];
    const age = time - k.born;
    const fadeStart = k.drawEnd + k.hold;
    let alpha = age < fadeStart ? 1 : Math.max(0, 1 - (age - fadeStart) / k.fade);
    if (k.leaveAt != null) alpha = Math.min(alpha, Math.max(0, 1 - (time - k.leaveAt) / 0.6));
    if (alpha <= 0) {
      constellationLayer.remove(k.lines, k.nodesObj);
      k.lines.geometry.dispose(); k.lines.material.dispose();
      k.nodesObj.geometry.dispose(); k.nodesObj.material.dispose();
      constellations.splice(c, 1);
      continue;
    }
    const pos = k.lines.geometry.attributes.position;
    const nodeA = k.nodesObj.geometry.attributes.aAlpha;
    nodeA.array.fill(0);
    nodeA.array[k.edges[0][0]] = Math.min(1, age / 0.4) * alpha;
    k.edges.forEach(([, b], e) => {
      const p = easeOut(THREE.MathUtils.clamp((age - e * k.EDGE_STEP) / k.EDGE_DUR, 0, 1));
      _w.copy(k.from[e]).lerp(k.to[e], p).toArray(pos.array, e * 6 + 3);
      // A star lights up as its line arrives
      nodeA.array[b] = Math.max(nodeA.array[b], p * p * alpha);
    });
    pos.needsUpdate = true;
    nodeA.needsUpdate = true;
    k.lines.material.opacity = 0.42 * alpha;
  }
}

function auroraMaterial(a, b, off) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uOff: { value: off } },
    vertexShader: `
      uniform float uTime; uniform float uOff; varying vec2 vUv;
      void main() {
        vUv = uv; vec3 p = position; float t = uTime * 0.25 + uOff;
        p.y += sin(p.x * 0.35 + t) * 1.2 + sin(p.x * 0.9 + t * 1.7) * 0.35;
        p.z += cos(p.x * 0.25 + t * 0.8) * 1.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uOff; varying vec2 vUv;
      void main() {
        float bands = 0.5 + 0.5 * sin(vUv.x * 40.0 + uTime * 0.6 + uOff * 3.0);
        float fy = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
        float fx = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        vec3 col = mix(uA, uB, vUv.y + 0.2 * sin(vUv.x * 6.0 + uTime * 0.3));
        gl_FragColor = vec4(col, fy * fx * (0.35 + 0.65 * bands) * 0.5);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  });
}
[
  [COL.mint, COL.violet, 0.0, 9, -26],
  [COL.cyan, 0xb26cff, 2.1, 12, -34],
  [COL.mint, COL.cyan, 4.2, 6, -42],
].forEach(([a, b, off, y, z]) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(90, 9, LOW_POWER ? 120 : 240, LOW_POWER ? 10 : 20), auroraMaterial(a, b, off));
  m.position.set(0, y, z);
  m.rotation.x = -0.3;
  bg.add(m);
});

scene.add(new THREE.AmbientLight(0x6070ff, 0.6));
const keyLight = new THREE.PointLight(COL.mint, 40, 40);
const fillLight = new THREE.PointLight(COL.violet, 30, 40);
scene.add(keyLight, fillLight);
// A white light over the viewer's left shoulder, so the card miniatures are
// shaded the same way wherever the camera is.
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(-3, 5, 6);
sun.target.position.set(0, 0, -10);
camera.add(sun, sun.target);

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------
let booted = false;
let pendingText = 0;
let totalText = 0;
// The loading bar fills as the scene's text gets ready (fonts are the slow part).
const loaderFill = document.querySelector('#loader .loader-bar span');
function loaderProgress() {
  if (loaderFill) loaderFill.style.transform = `scaleX(${Math.max(0.04, 1 - (pendingText - 1) / totalText)})`;
}

function hudTextMaterial() {
  return new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
}

/** Create an SDF text mesh. */
function T(str, o = {}) {
  const t = new Text();
  t.text = str;
  t.font = o.font || F_BODY;
  t.fontSize = o.size || 0.3;
  t.color = o.color ?? COL.text;
  t.anchorX = o.ax || 'left';
  t.anchorY = o.ay || 'top';
  t.textAlign = o.align || 'left';
  t.lineHeight = o.lh || 1.2;
  t.letterSpacing = o.ls || 0;
  if (o.maxWidth) t.maxWidth = o.maxWidth;
  if (o.colorRanges) t.colorRanges = o.colorRanges; // { index of the first character: colour }
  if (o.glow != null) {
    t.outlineWidth = 0;
    t.outlineBlur = t.fontSize * 0.5;
    t.outlineColor = o.glow;
    t.outlineOpacity = o.glowA ?? 0.45;
  }
  if (o.hud) { t.material = hudTextMaterial(); t.renderOrder = 1000; }
  t.position.set(o.x || 0, o.y || 0, o.z ?? 0.04);
  const done = () => {
    // Shrink-to-fit: longer translations get a smaller font instead of overflowing.
    if (o.fit && !t.userData.fitted) {
      t.userData.fitted = true;
      const b = t.textRenderInfo?.blockBounds;
      const w = b ? b[2] - b[0] : 0;
      if (w > o.fit) {
        t.fontSize *= o.fit / w;
        if (o.glow != null) t.outlineBlur = t.fontSize * 0.5;
        t.sync(() => o.onSync?.(t));
        return;
      }
    }
    o.onSync?.(t);
  };
  if (!booted) {
    pendingText++;
    totalText++;
    t.sync(() => { done(); loaderProgress(); if (--pendingText === 0) markReady(); });
  } else {
    t.sync(done);
  }
  return t;
}

/** Rough line count for wrapped text, used to size cards before fonts load. */
function estLines(text, size, maxW, charW = 0.52) {
  const cw = size * charW;
  let lines = 1;
  let x = 0;
  for (const word of String(text).split(/\s+/)) {
    const w = word.length * cw;
    if (x > 0 && x + cw * 0.55 + w > maxW) { lines++; x = w; } else x += (x > 0 ? cw * 0.55 : 0) + w;
  }
  return lines;
}

const panelVS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const panelFS = `
  uniform vec2 uSize, uGlare; uniform float uTime, uHover, uOpacity, uR, uFill, uSolid, uScan; uniform vec3 uA, uB; varying vec2 vUv;
  float sdR(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main() {
    vec2 p = (vUv - 0.5) * uSize;
    float d = sdR(p, uSize * 0.5 - 0.03, uR);
    float aa = fwidth(d) * 1.2 + 1e-4;
    float inside = 1.0 - smoothstep(-aa, aa, d);
    float edge = 1.0 - smoothstep(0.0, aa * 2.0 + 0.012, abs(d));
    vec3 g = mix(uA, uB, clamp(vUv.x + 0.25 * sin(uTime * 0.6 + vUv.y * 3.0), 0.0, 1.0));
    float scan = 0.5 + 0.5 * sin(p.y * 28.0 - uTime * 4.0);
    float sweep = exp(-pow((vUv.x - fract(uTime * 0.08) * 1.6 + 0.3) * 6.0, 2.0));
    vec3 col = vec3(0.04, 0.06, 0.15) + g * (0.06 + 0.10 * uHover) + g * scan * 0.02 + g * sweep * 0.08;
    col = mix(col, g * (0.95 + 0.15 * uHover), uSolid);
    float a = inside * mix(uFill + 0.12 * uHover, 1.0, uSolid);
    vec2 c = abs(vUv - 0.5) * 2.0;
    float corner = smoothstep(0.75, 1.0, c.x) * smoothstep(0.6, 1.0, c.y);
    float e = edge * (0.35 + 0.55 * uHover + 0.5 * corner);
    col = mix(col, g * 1.4, e * (1.0 - uSolid));
    a = max(a, e);
    // Holographic glare that follows the cursor while hovered
    vec2 gd = (vUv - uGlare) * vec2(uSize.x / max(uSize.y, 1e-3), 1.0);
    float glare = exp(-dot(gd, gd) * 3.5) * uHover * inside;
    col += g * glare * 0.22 * (1.0 - uSolid) + vec3(glare * 0.08 * uSolid);
    a = max(a, glare * 0.25);
    // Scan line that sweeps top to bottom while the panel materialises (uScan 0 -> 1)
    float scanY = 1.15 - uScan * 1.3;
    float band = exp(-pow((vUv.y - scanY) * 14.0, 2.0)) * step(0.001, uScan) * step(uScan, 0.999) * inside;
    col = mix(col, g * 1.6, band * 0.7);
    a = max(a, band * 0.65);
    gl_FragColor = vec4(col, a * uOpacity);
  }`;

/**
 * Holographic glass panel with glowing border. `unit` lets HUD panels be
 * authored in pixels while the shader keeps world-like proportions.
 */
function Panel(w, h, o = {}) {
  const u = o.unit ?? 1;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSize: { value: new THREE.Vector2(w / u, h / u) }, uTime,
      uHover: { value: 0 }, uOpacity: { value: 1 },
      uA: { value: new THREE.Color(o.a ?? COL.mint) }, uB: { value: new THREE.Color(o.b ?? COL.violet) },
      uR: { value: (o.radius ?? 0.3) / u }, uFill: { value: o.fill ?? 0.42 }, uSolid: { value: o.solid ? 1 : 0 },
      uScan: { value: 0 }, uGlare: { value: new THREE.Vector2(0.5, 0.5) },
    },
    vertexShader: panelVS, fragmentShader: panelFS,
    transparent: true, depthWrite: false, depthTest: !o.hud,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  if (o.hud) m.renderOrder = 999;
  return m;
}

const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
function HitPlane() { return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hitMaterial); }

const pictureFS = `
  uniform sampler2D uMap; uniform vec2 uSize; uniform float uTime, uHover, uOpacity, uR, uScan, uLoaded, uAspect; uniform vec3 uA, uB; varying vec2 vUv;
  float sdR(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main() {
    vec2 p = (vUv - 0.5) * uSize;
    float d = sdR(p, uSize * 0.5, uR);
    float aa = fwidth(d) * 1.2 + 1e-4;
    float inside = 1.0 - smoothstep(-aa, aa, d);
    // The picture covers the frame: whichever side is too long is cropped evenly.
    float frame = uSize.x / uSize.y;
    vec2 uv = vUv - 0.5;
    if (frame > uAspect) uv.y *= uAspect / frame; else uv.x *= frame / uAspect;
    vec3 g = mix(uA, uB, clamp(vUv.x + 0.25 * sin(uTime * 0.6 + vUv.y * 3.0), 0.0, 1.0));
    vec3 waiting = vec3(0.04, 0.06, 0.15) + g * (0.07 + 0.03 * sin(uTime * 2.0 + vUv.x * 5.0));
    vec3 col = mix(waiting, texture2D(uMap, uv + 0.5).rgb * (0.95 + 0.05 * uHover), uLoaded);
    float edge = 1.0 - smoothstep(0.0, aa * 2.0 + 0.012, abs(d + 0.014));
    col = mix(col, g * 1.4, edge * (0.3 + 0.5 * uHover));
    // The same scan line as the panels, while the section assembles
    float scanY = 1.15 - uScan * 1.3;
    float band = exp(-pow((vUv.y - scanY) * 14.0, 2.0)) * step(0.001, uScan) * step(uScan, 0.999);
    col = mix(col, g * 1.6, band * 0.7);
    gl_FragColor = vec4(col, inside * uOpacity);
  }`;

// Pictures are loaded once and kept, so rebuilding a section (a resize, a
// change of language) shows them again at once.
const pictures = new Map();
function loadPicture(src) {
  if (!pictures.has(src)) {
    pictures.set(src, new Promise((resolve) => {
      new THREE.TextureLoader().load(new URL(`${src}?v=${BUILD}`, import.meta.url).href, (tex) => {
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        resolve(tex);
      }, undefined, () => resolve(null));
    }));
  }
  return pictures.get(src);
}

/** A picture with rounded corners that covers a w × h frame. Until it has loaded (or if it can't), the frame is plain glass. */
function Picture(src, w, h, o = {}) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null }, uSize: { value: new THREE.Vector2(w, h) }, uTime,
      uHover: { value: 0 }, uOpacity: { value: 1 }, uR: { value: o.radius ?? 0.2 }, uScan: { value: 0 },
      uLoaded: { value: 0 }, uAspect: { value: 16 / 9 },
      uA: { value: new THREE.Color(COL.mint) }, uB: { value: new THREE.Color(COL.violet) },
    },
    vertexShader: panelVS, fragmentShader: pictureFS, transparent: true, depthWrite: false,
  });
  loadPicture(src).then((tex) => {
    if (!tex) return;
    mat.uniforms.uMap.value = tex;
    mat.uniforms.uAspect.value = tex.image.width / tex.image.height;
    mat.uniforms.uLoaded.value = 1;
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

const lineMat = (c) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.95 });
const edges = (geo, c) => new THREE.LineSegments(new THREE.EdgesGeometry(geo), lineMat(c));
// ---------------------------------------------------------------------------
// Card miniatures: a small low-poly model per project or service, each with a
// short looping animation that shows what the thing does (a hopper crossing an
// obby, piano keys playing a tune, gears turning). They stand on a pedestal
// ring and are authored within about ±0.5 units; hovering a card speeds its
// miniature up.
// ---------------------------------------------------------------------------
const glowTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.22, 'rgba(255,255,255,0.5)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const glow = (size, color, opacity = 0.9) => new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
  map: glowTexture, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
}));
function circle(r, color, opacity = 0.45) {
  const pts = [];
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    pts.push(new V3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, fog: false }));
}

// A few colours beyond the brand palette, for the models that need them.
const TINT = { pink: 0xff9ecb, sky: 0x8fd3ff, gold: 0xffd166, red: 0xff5d73, paper: 0xe8ecff, slate: 0x3a407c, ink: 0x1a2150 };
const FLOOR = -0.38; // where a miniature stands, just above its pedestal

// Flat-shaded and slightly self-lit, so models read on the dark glass from any angle.
const matte = (color, lit = 0.3) => new THREE.MeshStandardMaterial({
  color, emissive: color, emissiveIntensity: lit, roughness: 0.6, metalness: 0.05, flatShading: true, transparent: true,
});
const at = (m, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); return m; };
const box = (w, h, d, c, x, y, z, lit) => at(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matte(c, lit)), x, y, z);
const cyl = (r, h, c, x, y, z, seg = 16, lit) => at(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), matte(c, lit)), x, y, z);
const orb = (r, c, x, y, z, lit) => at(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), matte(c, lit)), x, y, z);
const outlined = (mesh, c) => { mesh.add(edges(mesh.geometry, c)); return mesh; };
const tiny = (k) => Math.max(0.001, k); // scale that can reach "gone" without a zero matrix

/**
 * Wraps a model in its stand. `build(model, tick)` adds meshes to `model` and
 * registers animation callbacks with tick((time, delta) => ...).
 * o: { glow, tilt (how far it leans towards the viewer), sway (how far it turns side to side) }
 */
function mini(build, o = {}) {
  const root = new THREE.Group();
  const c = o.glow ?? COL.mint;
  root.add(at(glow(1.7, c, 0.2), 0, 0, -0.3));
  const model = new THREE.Group();
  model.rotation.x = o.tilt ?? 0.38;
  root.add(model);
  for (const [r, a] of [[0.6, 0.55], [0.5, 0.2]]) {
    const ring = at(circle(r, c, a), 0, -0.4, 0);
    ring.rotation.x = Math.PI / 2;
    model.add(ring);
  }
  const ticks = [];
  build(model, (fn) => ticks.push(fn));
  let time = Math.random() * 10;
  root.userData.spin = 1;
  root.userData.tick = (dt) => {
    const d = dt * root.userData.spin;
    time += d;
    for (const fn of ticks) fn(time, d);
    model.rotation.y = Math.sin(time * 0.45) * (o.sway ?? 0.5);
  };
  root.userData.tick(0);
  return root;
}

function mapleLeaf() {
  const half = [[0, 1], [0.17, 0.68], [0.33, 0.76], [0.27, 0.36], [0.5, 0.56], [0.56, 0.44], [0.8, 0.5], [0.72, 0.24],
    [0.84, 0.16], [0.42, -0.14], [0.48, -0.3], [0.05, -0.24], [0.05, -0.55]];
  const s = new THREE.Shape();
  half.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  [...half].reverse().forEach(([x, y]) => s.lineTo(-x, y));
  return s;
}

/** Gear outline with one tooth centred on angle 0. All gears share a tooth size, so they mesh. */
function gearShape(teeth, m = 0.04) {
  const pitch = (m * teeth) / 2;
  const tip = pitch + m * 0.55;
  const root = pitch - m * 0.6;
  const step = (Math.PI * 2) / teeth;
  const s = new THREE.Shape();
  for (let k = 0; k < teeth; k++) {
    [[-0.5, root], [-0.27, root], [-0.15, tip], [0.15, tip], [0.27, root]].forEach(([f, r], j) => {
      const a = (k + f) * step;
      if (k + j === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    });
  }
  s.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, root * 0.38, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return s;
}

const MINIS = {
  // Riot City: the district is taken back one block at a time.
  city: () => mini((g, tick) => {
    g.add(box(1.0, 0.03, 0.64, TINT.ink, 0, FLOOR, 0));
    const towers = [[-0.38, -0.08, 0.17, 0.36], [-0.17, 0.1, 0.16, 0.22], [0.02, -0.1, 0.18, 0.62], [0.2, 0.12, 0.15, 0.28], [0.38, -0.08, 0.15, 0.46]]
      .map(([x, z, w, h]) => outlined(box(w, h, w, TINT.slate, x, FLOOR + 0.015 + h / 2, z), COL.mint));
    g.add(...towers);
    const held = new THREE.Color(TINT.slate);
    const freed = new THREE.Color(COL.mint);
    const n = towers.length;
    tick((t) => {
      const p = (t * 0.9) % (n + 2.5);
      towers.forEach((m, i) => {
        const k = p > n + 1.5 ? n + 2.5 - p : clamp(p - i, 0, 1);
        m.material.color.copy(held).lerp(freed, k * 0.85);
        m.material.emissive.copy(m.material.color);
        m.material.emissiveIntensity = 0.25 + 0.4 * k;
      });
    });
  }, { glow: COL.violet }),

  // Rainbow Dream Obby: hop from pad to pad up to the crown, then start again.
  obby: () => mini((g, tick) => {
    const pads = [[-0.42, -0.3, 0.12, TINT.pink], [-0.15, -0.18, -0.04, TINT.sky], [0.13, -0.05, 0.1, COL.mint], [0.4, 0.09, -0.02, TINT.gold]];
    for (const [x, y, z, c] of pads) g.add(cyl(0.115, 0.05, c, x, y, z, 6, 0.45));
    [TINT.pink, TINT.gold, COL.mint, TINT.sky].forEach((c, i) => {
      g.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.45 - i * 0.055, 0.024, 5, 28, Math.PI), matte(c, 0.6)), 0, -0.32, -0.24));
    });
    const crown = at(new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), matte(TINT.gold, 0.9)), 0.4, 0.34, -0.02);
    const hopper = orb(0.055, 0xffffff, 0, 0, 0, 0.7);
    g.add(crown, hopper);
    const n = pads.length;
    tick((t) => {
      const p = (t * 1.25) % n;
      const i = Math.floor(p);
      const f = p - i;
      const a = pads[i];
      if (i < n - 1) {
        const b = pads[i + 1];
        const e = smooth(f, 0.15, 0.85); // a short rest on each pad
        hopper.position.set(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e + 0.08 + Math.sin(Math.PI * e) * 0.17, a[2] + (b[2] - a[2]) * e);
        hopper.scale.setScalar(1);
      } else {
        // On the last pad: vanish, and reappear on the first one.
        const pad = f < 0.5 ? a : pads[0];
        hopper.position.set(pad[0], pad[1] + 0.08, pad[2]);
        hopper.scale.setScalar(tiny(Math.abs(1 - f * 2)));
      }
      crown.rotation.y = t * 2;
      crown.position.y = 0.34 + Math.sin(t * 3) * 0.02;
    });
  }, { glow: TINT.pink }),

  // Moving Day: the truck on the road.
  truck: () => mini((g, tick) => {
    const body = new THREE.Group();
    body.add(
      box(0.5, 0.3, 0.28, TINT.paper, -0.1, 0.02, 0),
      box(0.505, 0.05, 0.285, COL.violet, -0.1, -0.03, 0, 0.5),
      box(0.2, 0.2, 0.28, COL.mint, 0.27, -0.03, 0, 0.4),
      box(0.02, 0.09, 0.22, TINT.ink, 0.372, 0.01, 0),
      box(0.72, 0.04, 0.24, TINT.ink, 0.01, -0.15, 0),
    );
    const wheels = [[-0.24, 0.14], [-0.24, -0.14], [0.25, 0.14], [0.25, -0.14]].map(([x, z]) => {
      const w = outlined(cyl(0.075, 0.05, TINT.slate, x, -0.2, z, 8), COL.cyan);
      w.rotation.x = Math.PI / 2;
      return w;
    });
    const truck = at(new THREE.Group(), 0, -0.1, 0);
    truck.add(body, ...wheels);
    const dashes = [0, 1, 2, 3, 4].map(() => box(0.11, 0.008, 0.03, COL.mint, 0, FLOOR, 0, 0.8));
    g.add(truck, ...dashes);
    tick((t, d) => {
      wheels.forEach((w) => { w.rotation.y -= d * 7; });
      body.position.y = Math.sin(t * 9) * 0.008;
      body.rotation.z = Math.sin(t * 4.5) * 0.015;
      dashes.forEach((m, i) => { m.position.x = 0.55 - (((i / 5 + t * 0.45) % 1) * 1.1); });
    });
  }, { glow: COL.mint }),

  // Reblossom: a tree grows for seven days, one lamp lit for each, then blossoms.
  tree: () => mini((g, tick) => {
    const tree = at(new THREE.Group(), 0, FLOOR, -0.06);
    const trunk = at(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.34, 7), matte(TINT.paper, 0.2)), 0, 0.17, 0);
    const crown = [[0, 0.5, 0, 0.19], [-0.19, 0.42, 0.03, 0.14], [0.19, 0.43, -0.02, 0.145], [-0.1, 0.62, -0.05, 0.13], [0.12, 0.61, 0.04, 0.125], [0.02, 0.4, 0.15, 0.12]]
      .map(([x, y, z, r]) => orb(r, COL.mint, x, y, z, 0.4));
    tree.add(trunk, ...crown);
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => orb(0.024, TINT.slate, -0.33 + i * 0.11, FLOOR + 0.03, 0.34, 0.4));
    const petals = [0, 1, 2, 3, 4].map(() => box(0.03, 0.006, 0.022, TINT.pink, 0, 0, 0, 0.8));
    g.add(tree, ...days, ...petals);
    const leaf = new THREE.Color(COL.mint);
    const bloom = new THREE.Color(TINT.pink);
    const off = new THREE.Color(TINT.slate);
    tick((t) => {
      const p = (t * 1.1) % 12; // seven days, then the blossom, then a new tree
      const out = clamp((12 - p) / 0.5, 0, 1);
      const grown = clamp(p / 7, 0, 1) * out;
      const pink = smooth(p, 6.6, 7.8);
      tree.scale.setScalar(0.18 + 0.82 * grown);
      crown.forEach((m, i) => {
        m.scale.setScalar(tiny(clamp(grown * 7 - i * 0.8, 0, 1)));
        m.material.color.copy(leaf).lerp(bloom, pink);
        m.material.emissive.copy(m.material.color);
      });
      days.forEach((m, i) => {
        m.material.color.copy(off).lerp(bloom, clamp((p - i) * 3, 0, 1) * out);
        m.material.emissive.copy(m.material.color);
      });
      petals.forEach((m, i) => {
        const f = (t * 0.35 + i / 5) % 1;
        m.position.set(-0.24 + i * 0.12 + Math.sin(t * 1.6 + i * 2) * 0.05, FLOOR + 0.5 * (1 - f), 0.12 + (i % 2) * 0.08);
        m.rotation.set(t * 2 + i, t + i, 0);
        m.scale.setScalar(tiny(pink * out * Math.sin(Math.PI * f)));
      });
    });
  }, { glow: TINT.pink }),

  // Canada Paycheque: pay comes in, deductions come off, and what is left is yours.
  paycheque: () => mini((g, tick) => {
    const stacks = [[-0.3, 6, COL.mint], [0, 2, COL.violet], [0.3, 4, COL.cyan]];
    const coins = [];
    stacks.forEach(([x, n, c], s) => {
      for (let k = 0; k < n; k++) {
        const coin = cyl(0.115, 0.04, c, x, 0, 0.08, 14, 0.4);
        coin.userData = { y: FLOOR + 0.03 + k * 0.05, from: s * 0.8 + (k / n) * 0.7 };
        coins.push(coin);
      }
    });
    const leaf = new THREE.Mesh(new THREE.ExtrudeGeometry(mapleLeaf(), { depth: 0.1, bevelEnabled: false }), matte(TINT.red, 0.55));
    leaf.scale.setScalar(0.3);
    at(leaf, 0, 0.2, -0.2);
    g.add(...coins, leaf);
    tick((t) => {
      const p = (t * 0.55) % 3.4;
      const out = clamp((3.4 - p) / 0.3, 0, 1);
      for (const coin of coins) {
        const k = Math.min(out, clamp((p - coin.userData.from) / 0.15, 0, 1));
        coin.scale.setScalar(tiny(k));
        coin.position.y = coin.userData.y + (1 - k) * 0.2;
      }
    });
  }, { glow: COL.cyan }),

  // Pianotes: keys play a tune, a note rises from each.
  piano: () => mini((g, tick) => {
    g.add(box(0.94, 0.06, 0.42, TINT.ink, 0, FLOOR + 0.03, 0));
    const whites = [0, 1, 2, 3, 4, 5, 6].map((i) => box(0.115, 0.05, 0.36, TINT.paper, -0.39 + i * 0.13, FLOOR + 0.085, 0.02, 0.25));
    const blacks = [0, 1, 3, 4, 5].map((i) => box(0.07, 0.05, 0.2, TINT.slate, -0.325 + i * 0.13, FLOOR + 0.125, -0.06));
    const note = new THREE.Group();
    note.add(orb(0.05, COL.mint, 0, 0, 0, 0.8), box(0.014, 0.17, 0.014, COL.mint, 0.043, 0.085, 0, 0.8), box(0.07, 0.03, 0.014, COL.mint, 0.075, 0.155, 0, 0.8));
    g.add(...whites, ...blacks, note);
    const TUNE = [0, 2, 4, 2, 5, 4, 1, 3];
    const plain = new THREE.Color(TINT.paper);
    const lit = new THREE.Color(COL.mint);
    tick((t) => {
      const p = t * 2.2;
      const key = TUNE[Math.floor(p) % TUNE.length];
      const f = p % 1;
      whites.forEach((k, i) => {
        const on = i === key ? Math.sin(Math.PI * Math.min(1, f * 1.6)) : 0;
        k.position.y = FLOOR + 0.085 - on * 0.022;
        k.material.color.copy(plain).lerp(lit, on);
        k.material.emissive.copy(k.material.color);
      });
      note.position.set(whites[key].position.x - 0.03, FLOOR + 0.3 + f * 0.3, 0.02);
      note.scale.setScalar(tiny(Math.sin(Math.PI * f)));
    });
  }, { glow: COL.cyan, tilt: 0.55 }),

  // Speed Reader: an open book, and above it one word at a time.
  reader: () => mini((g, tick) => {
    const page = (side) => {
      const p = new THREE.Group();
      p.add(box(0.4, 0.035, 0.52, TINT.paper, side * 0.2, 0, 0, 0.2));
      for (let i = 0; i < 4; i++) p.add(box(0.3 - (i % 2) * 0.08, 0.006, 0.03, COL.muted, side * 0.2 - (i % 2) * 0.04, 0.021, -0.16 + i * 0.1));
      p.rotation.z = side * 0.2; // the pages rise away from the spine
      return p;
    };
    const book = at(new THREE.Group(), 0, FLOOR + 0.08, 0.04);
    book.add(box(0.86, 0.02, 0.56, COL.violet, 0, -0.035, 0, 0.4), page(-1), page(1));
    const word = box(1, 0.09, 0.03, COL.mint, 0, 0.22, 0, 0.7);
    const focus = box(0.035, 0.14, 0.035, 0xffffff, 0, 0.22, 0.005, 0.9);
    g.add(book, word, focus);
    const WORDS = [0.34, 0.2, 0.46, 0.26, 0.4, 0.16, 0.3];
    tick((t) => {
      const p = t * 3.2;
      word.scale.x = WORDS[Math.floor(p) % WORDS.length] * (0.8 + 0.2 * Math.min(1, (p % 1) * 5));
    });
  }, { glow: COL.mint, tilt: 0.5 }),

  // Mobile & web apps: the same interface assembles in a browser window and on a phone.
  devices: () => mini((g, tick) => {
    const blocks = [];
    const screen = (frame, list) => {
      list.forEach(([x, y, w, h, c]) => {
        const b = box(w, h, 0.012, c, x, y, 0.022, 0.55);
        blocks.push(b);
        frame.add(b);
      });
      return frame;
    };
    const win = screen(at(new THREE.Group(), -0.1, -0.1, -0.1),
      [[0, 0.06, 0.6, 0.16, COL.violet], [-0.2, -0.13, 0.18, 0.14, COL.mint], [0, -0.13, 0.18, 0.14, COL.cyan], [0.2, -0.13, 0.18, 0.14, COL.mint]]);
    win.add(outlined(box(0.7, 0.5, 0.03, TINT.ink), COL.cyan), box(0.7, 0.07, 0.034, TINT.slate, 0, 0.215, 0));
    [COL.mint, COL.cyan, COL.violet].forEach((c, i) => win.add(orb(0.014, c, -0.31 + i * 0.045, 0.215, 0.02, 0.9)));
    const phone = screen(at(new THREE.Group(), 0.3, -0.13, 0.2),
      [[0, 0.12, 0.2, 0.14, COL.violet], [0, -0.02, 0.2, 0.08, COL.mint], [0, -0.13, 0.2, 0.08, COL.cyan]]);
    phone.add(outlined(box(0.26, 0.5, 0.035, TINT.ink), COL.mint));
    phone.rotation.y = -0.35;
    g.add(win, phone);
    tick((t) => {
      const p = (t * 0.8) % 4;
      blocks.forEach((b, j) => {
        const k = tiny(p > 3.6 ? (4 - p) / 0.4 : clamp((p - 0.2 - j * 0.3) / 0.25, 0, 1));
        b.scale.set(k, k, 1);
      });
    });
  }, { glow: COL.cyan, tilt: 0.22 }),

  // Games & 3D: a joystick, and the cube it steers.
  joystick: () => mini((g, tick) => {
    const top = FLOOR + 0.13;
    const stick = at(new THREE.Group(), -0.2, top, 0);
    stick.add(cyl(0.028, 0.24, TINT.paper, 0, 0.12, 0, 8), orb(0.075, COL.mint, 0, 0.27, 0, 0.6));
    const buttons = [[0.14, 0.08, COL.cyan], [0.28, -0.06, COL.violet]].map(([x, z, c]) => cyl(0.06, 0.04, c, x, top + 0.02, z, 12, 0.6));
    const cube = outlined(box(0.15, 0.15, 0.15, COL.cyan, 0, 0, 0, 0.5), 0xffffff);
    g.add(outlined(box(0.78, 0.12, 0.5, TINT.ink, 0, FLOOR + 0.07, 0), COL.violet), stick, ...buttons, cube);
    tick((t) => {
      const ax = Math.sin(t * 1.7);
      const az = Math.sin(t * 1.1 + 1);
      stick.rotation.z = -ax * 0.38;
      stick.rotation.x = az * 0.3;
      cube.position.set(0.14 + ax * 0.2, 0.28 + Math.abs(Math.sin(t * 2.2)) * 0.06, az * 0.12);
      cube.rotation.set(t * 0.9, t * 1.3, 0);
      buttons.forEach((b, i) => { b.position.y = top + 0.02 - Math.max(0, Math.sin(t * 2.2 + i * Math.PI)) * 0.02; });
    });
  }, { glow: COL.violet }),

  // Custom software: parts built to work together.
  gears: () => mini((g, tick) => {
    const A = 1.22; // direction from the middle gear to the small one
    const gear = (teeth, c, x, y) => {
      const geo = new THREE.ExtrudeGeometry(gearShape(teeth), { depth: 0.07, bevelEnabled: false, curveSegments: 10 });
      geo.translate(0, 0, -0.035);
      return at(new THREE.Mesh(geo, matte(c, 0.4)), x, y, 0);
    };
    const a = gear(12, COL.mint, -0.21, -0.1);
    const b = gear(8, COL.violet, 0.19, -0.1);
    const c = gear(6, COL.cyan, 0.19 + Math.cos(A) * 0.28, -0.1 + Math.sin(A) * 0.28);
    g.add(a, b, c);
    tick((t) => {
      // Speeds follow the tooth counts; the offsets keep teeth in gaps.
      a.rotation.z = t * 0.7;
      b.rotation.z = -a.rotation.z * 1.5 + Math.PI / 8;
      c.rotation.z = -b.rotation.z * (4 / 3) + A * (7 / 3) + (5 * Math.PI) / 6;
    });
  }, { glow: COL.cyan, tilt: 0.2, sway: 0.35 }),

  // Consulting: a compass. The needle is knocked off course, swings, and settles on north.
  compass: () => mini((g, tick) => {
    const dial = at(new THREE.Group(), 0, 0.04, 0);
    const back = cyl(0.36, 0.05, TINT.ink, 0, 0, 0, 24);
    back.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.028, 6, 32), matte(COL.cyan, 0.5));
    const marks = [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2;
      const m = box(0.03, 0.08, 0.02, i ? TINT.paper : COL.mint, Math.sin(a) * 0.27, Math.cos(a) * 0.27, 0.035, 0.5);
      m.rotation.z = -a;
      return m;
    });
    const half = (c, up) => {
      const m = at(new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.23, 4), matte(c, 0.6)), 0, up * 0.115, 0);
      m.rotation.z = up > 0 ? 0 : Math.PI;
      return m;
    };
    const needle = at(new THREE.Group(), 0, 0, 0.06);
    needle.scale.z = 0.4;
    needle.add(half(COL.mint, 1), half(TINT.paper, -1));
    dial.add(back, rim, ...marks, needle, orb(0.035, COL.cyan, 0, 0, 0.075, 0.8));
    g.add(dial, box(0.3, 0.06, 0.16, TINT.slate, 0, FLOOR + 0.03, 0));
    const north = marks[0].material;
    tick((t) => {
      const p = t % 3.6;
      const a = (Math.floor(t / 3.6) % 2 ? -1 : 1) * 2.6 * Math.exp(-1.9 * p) * Math.sin(6.5 * p);
      needle.rotation.z = a;
      north.emissiveIntensity = 0.3 + 0.9 * (1 - Math.min(1, Math.abs(a) * 4)); // north lights up once it is found
    });
  }, { glow: COL.mint, tilt: 0.2, sway: 0.45 }),
};

/** Rounded-square outline shared by the social glyphs. */
function roundedSquare(s, r) {
  const h = s / 2;
  const sq = new THREE.Shape();
  sq.moveTo(-h + r, -h); sq.lineTo(h - r, -h); sq.quadraticCurveTo(h, -h, h, -h + r);
  sq.lineTo(h, h - r); sq.quadraticCurveTo(h, h, h - r, h);
  sq.lineTo(-h + r, h); sq.quadraticCurveTo(-h, h, -h, h - r);
  sq.lineTo(-h, -h + r); sq.quadraticCurveTo(-h, -h, -h + r, -h);
  return new THREE.BufferGeometry().setFromPoints(sq.getPoints(8));
}

/** Line-art Instagram glyph (rounded square, lens, dot). */
function igIcon(s, color, hud = false) {
  const g = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, depthTest: !hud });
  const lens = new THREE.Path().absarc(0, 0, s * 0.22, 0, Math.PI * 2);
  g.add(new THREE.LineLoop(roundedSquare(s, s * 0.28), mat));
  g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(lens.getPoints(40)), mat));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(s * 0.055, 12), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: !hud }));
  dot.position.set(s * 0.26, s * 0.26, 0);
  g.add(dot);
  if (hud) g.traverse((o) => { o.renderOrder = 1001; });
  return g;
}

/** Line-art LinkedIn glyph (rounded square with "in"), matching igIcon. */
function liIcon(s, color, hud = false) {
  const g = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, depthTest: !hud });
  const line = (pts) => g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new THREE.Vector3(x * s, y * s, 0))), mat));
  g.add(new THREE.LineLoop(roundedSquare(s, s * 0.2), mat));
  // "i": stem + dot
  line([[-0.24, -0.24], [-0.24, 0.08]]);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(s * 0.055, 12), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: !hud }));
  dot.position.set(-0.24 * s, 0.2 * s, 0);
  g.add(dot);
  // "n": stem, then shoulder arc down into the right leg
  line([[-0.04, -0.24], [-0.04, 0.08]]);
  const arc = [];
  for (let k = 0; k <= 12; k++) {
    const a = Math.PI - (k / 12) * Math.PI;
    arc.push([0.1 + 0.14 * Math.cos(a), -0.04 + 0.12 * Math.sin(a)]);
  }
  line([...arc, [0.24, -0.24]]);
  if (hud) g.traverse((o) => { o.renderOrder = 1001; });
  return g;
}

/** Line-art "open in new tab" arrow (↗), centred on the origin. */
function linkArrow(s, color) {
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
  const h = s / 2;
  const pts = [[-h, -h], [h, h], [h - s * 0.55, h], [h, h], [h, h - s * 0.55]];
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new V3(x, y, 0))), mat);
}

/** Recolour every material in a glyph group (hover states). */
const tint = (icon, c) => icon.traverse((o) => o.material?.color.set(c));

/** Glyph builder per social network id (see SOCIALS in contact.js). */
const SOCIAL_ICONS = { instagram: igIcon, linkedin: liIcon };
const socialIcon = (id, s, color, hud) => SOCIAL_ICONS[id](s, color, hud);

function starShape(r = 1) {
  const s = new THREE.Shape();
  const pts = [[0, 1], [0.22, 0.22], [1, 0], [0.22, -0.22], [0, -1], [-0.22, -0.22], [-1, 0], [-0.22, 0.22]];
  pts.forEach(([x, y], i) => (i ? s.lineTo(x * r, y * r) : s.moveTo(x * r, y * r)));
  return new THREE.ShapeGeometry(s);
}

// ---------------------------------------------------------------------------
// Interaction registry
// ---------------------------------------------------------------------------
const hits = []; // { mesh, owner, onClick, apply(h), enabled(), h, t }
function addHit(mesh, owner, onClick, apply, enabled) {
  const e = { mesh, owner, onClick, apply, enabled, h: 0, t: 0 };
  hits.push(e);
  return e;
}
const mail = openMail;
const openUrl = (url) => () => window.open(url, '_blank', 'noopener');
const goPrivacy = () => { location.href = `privacy.html${location.search}`; };
const goCareers = () => { location.href = `careers.html${location.search}`; };
const EMAIL_LABEL = () => email().toUpperCase();

// Buttons are an outer group (positioned by layouts, animated by the section
// choreography) holding a body that reacts to hover: lift, scale and 3D tilt.
function Button(label, o) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const h = o.h ?? 0.9;
  const p = Panel(o.w, h, { radius: h / 2, fill: 0.22, solid: o.primary });
  body.add(p);
  const t = T(label, { font: F_MED, size: o.size ?? 0.24, ls: 0.12, ax: 'center', ay: 'middle',
    color: o.primary ? COL.dark : COL.text, z: 0.05, x: o.icon ? h * 0.3 : 0, fit: o.w - h * (o.icon ? 1.6 : 0.9) });
  body.add(t);
  if (o.icon) {
    o.icon.position.set(-o.w / 2 + h * 0.75, 0, 0.05);
    body.add(o.icon);
  }
  const e = addHit(p, o.owner, o.onClick, (v) => {
    p.material.uniforms.uHover.value = v;
    body.scale.setScalar(1 + v * 0.04);
    body.position.z = v * 0.25;
  });
  e.tilt = { obj: body, panel: p, w: o.w, h, max: 0.14 };
  return g;
}

/** Round glass button holding only an icon (used for social links). */
function IconButton(icon, o) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const d = o.d;
  const p = Panel(d, d, { radius: d / 2, fill: 0.22 });
  icon.position.set(0, 0, 0.12);
  body.add(p, icon);
  const e = addHit(p, o.owner, o.onClick, (v) => {
    p.material.uniforms.uHover.value = v;
    body.scale.setScalar(1 + v * 0.08);
    body.position.z = v * 0.3;
  });
  e.tilt = { obj: body, panel: p, w: d, h: d, max: 0.35 };
  return g;
}

/** A centred row of social icon buttons; returns the group. */
function SocialRow(owner, d, iconSize, gap) {
  const row = new THREE.Group();
  const total = SOCIALS.length * d + (SOCIALS.length - 1) * gap;
  SOCIALS.forEach((s, i) => {
    const b = IconButton(socialIcon(s.id, iconSize, COL.mint), { d, owner, onClick: openUrl(s.url) });
    b.position.x = -total / 2 + d / 2 + i * (d + gap);
    row.add(b);
  });
  return row;
}

// Card type sizes per layout (world units). `stage` is the height kept for the miniature.
const CARD_SZ = {
  phone: { pad: 0.5, num: 0.22, title: 0.52, body: 0.31, lh: 1.5, footer: 0.22, stage: 2.1 },
  tablet: { pad: 0.48, num: 0.2, title: 0.5, body: 0.29, lh: 1.5, footer: 0.21, stage: 2.3 },
  desktop: { pad: 0.42, num: 0.18, title: 0.48, body: 0.25, lh: 1.5, footer: 0.19, stage: 2.3 },
};

function cardHeight(c, w, s) {
  const lines = estLines(c.body, s.body, w - s.pad * 2);
  return s.pad + s.num + s.stage + s.title * 1.15 + 0.25 + lines * s.body * s.lh + (c.status || c.linkLabel ? 0.45 + s.footer : 0) + s.pad;
}

// A card reads top to bottom: its kind, the miniature on its stage, then the
// title, the description and a footer with the status and link.
function Card(o) {
  const { w, s } = o;
  const h = o.h ?? cardHeight(o, w, s);
  const g = new THREE.Group();
  const p = Panel(w, h);
  g.add(p);
  const L = -w / 2 + s.pad;
  const top = h / 2 - s.pad;
  const inner = w - s.pad * 2;
  // Layers sit at different depths above the glass, so tilting the card shows parallax.
  g.add(T(o.num, { font: F_MED, size: s.num, color: COL.mint, ls: 0.25, x: L, y: top, z: 0.14, fit: inner }));
  const model = (MINIS[o.icon] ?? MINIS.gears)();
  // A miniature with its pedestal spans about -0.6..0.5 units top to bottom.
  const ms = s.stage / 1.15;
  model.scale.setScalar(ms);
  model.position.set(0, top - s.num - s.stage * 0.5 + 0.12 * ms, 0.5);
  model.userData.owner = o.owner;
  icons.push(model);
  g.add(model);
  const yTitle = top - s.num - s.stage;
  g.add(T(o.title, { font: F_DISPLAY, size: s.title, x: L, y: yTitle, z: 0.2, fit: inner }));
  g.add(T(o.body, { size: s.body, color: COL.muted, lh: s.lh, maxWidth: inner, x: L, y: yTitle - s.title * 1.15 - 0.25, z: 0.08 }));
  if (o.status || o.linkLabel) {
    // Footer: status (violet), then the link label (mint) and an arrow, laid out
    // left to right once the text widths are known.
    const yF = -h / 2 + s.pad;
    const gap = s.footer * 1.8;
    const est = (str) => str.length * s.footer * 0.8;
    const ft = { font: F_MED, size: s.footer, ls: 0.15, y: yF, ay: 'bottom', z: 0.14 };
    let st = null;
    let lk = null;
    let arrow = null;
    const place = () => {
      if (!lk) return;
      const x = st ? L + textWidth(st, est(o.status)) + gap : L;
      lk.position.x = x;
      arrow.position.set(x + textWidth(lk, est(o.linkLabel)) + s.footer * 0.9, yF + lk.fontSize * 0.42, 0.14);
    };
    if (o.status) {
      st = T(o.status, { ...ft, color: COL.violet, x: L, onSync: place });
      g.add(st);
    }
    if (o.linkLabel) {
      arrow = linkArrow(s.footer * 0.85, COL.mint);
      lk = T(o.linkLabel, { ...ft, color: COL.mint, x: L, onSync: place,
        fit: inner - s.footer * 2 - (o.status ? est(o.status) + gap : 0) });
      g.add(lk, arrow);
    }
    place();
  }
  const e = addHit(p, o.owner, o.onClick, (v) => {
    p.material.uniforms.uHover.value = v;
    g.position.z = v * 0.3;
    g.scale.setScalar(1 + v * 0.015);
    model.userData.spin = 1 + v * 1.6;
  });
  e.tilt = { obj: g, panel: p, w, h, max: 0.17 };
  g.userData.h = h;
  return g;
}

/** Sizes of a wide card's parts: the miniature's stage on the left, the words on the right. */
function wideCardMetrics(c, w, s) {
  const stageW = s.stage * 1.25;
  const x = -w / 2 + s.pad + stageW + 0.3;
  const inner = w / 2 - s.pad - x;
  const textH = s.num + 0.3 + s.title * 1.15 + 0.2 + estLines(c.body, s.body, inner) * s.body * s.lh;
  return { stageW, x, inner, textH, h: s.pad * 2 + Math.max(s.stage, textH) };
}

// A card laid on its side: the miniature beside its number, title and
// description. Used where there is the width for it (it has no footer).
function WideCard(o) {
  const { w, s } = o;
  const k = wideCardMetrics(o, w, s);
  const h = o.h ?? k.h;
  const g = new THREE.Group();
  const p = Panel(w, h);
  g.add(p);
  const model = (MINIS[o.icon] ?? MINIS.gears)();
  const ms = s.stage / 1.15;
  model.scale.setScalar(ms);
  model.position.set(-w / 2 + s.pad + k.stageW / 2 + 0.15, 0.12 * ms, 0.5); // a little in from the edge, as it stands proud of the glass
  model.userData.owner = o.owner;
  icons.push(model);
  g.add(model);
  let y = k.textH / 2;
  g.add(T(o.num, { font: F_MED, size: s.num, color: COL.mint, ls: 0.25, x: k.x, y, z: 0.14, fit: k.inner }));
  y -= s.num + 0.3;
  g.add(T(o.title, { font: F_DISPLAY, size: s.title, x: k.x, y, z: 0.2, fit: k.inner }));
  y -= s.title * 1.15 + 0.2;
  g.add(T(o.body, { size: s.body, color: COL.muted, lh: s.lh, maxWidth: k.inner, x: k.x, y, z: 0.08 }));
  const e = addHit(p, o.owner, o.onClick, (v) => {
    p.material.uniforms.uHover.value = v;
    g.position.z = v * 0.3;
    g.scale.setScalar(1 + v * 0.015);
    model.userData.spin = 1 + v * 1.6;
  });
  e.tilt = { obj: g, panel: p, w, h, max: 0.1 };
  g.userData.h = h;
  return g;
}

function disposeTree(root) {
  root.traverse((o) => {
    if (o instanceof Text) { o.dispose(); return; }
    o.geometry?.dispose();
    if (o.material && o.material !== hitMaterial) o.material.dispose?.();
  });
}

// ---------------------------------------------------------------------------
// Layout modes. Content is authored in world units; the camera distance is
// chosen so 1 unit = S pixels, keeping text readable on every screen size.
// ---------------------------------------------------------------------------
const MODES = {
  phone: { cols: 1, cardW: 7.0, gap: 0.38, W: 7.0, colW: 7.0 },
  tablet: { cols: 2, cardW: 6.4, gap: 0.5, W: 13.3, colW: 10 },
  desktop: { cols: 3, cardW: 6.4, gap: 0.6, W: 20.4 },
};
const clamp = THREE.MathUtils.clamp;
let mode = null;
let SHORT = false; // short screen (phone in landscape)
let S = 50; // pixels per world unit at the content plane
let HUD_TOP = 84;
let HUD_BOTTOM = 56;

function desktopScale() { return Math.min((innerWidth - 260) / 21.5, (innerHeight - 84 - 56) / 10.8); }
function chooseMode() {
  if (innerWidth >= 1000 && innerHeight >= 560 && desktopScale() >= 42) return 'desktop';
  if (innerWidth >= 640) return 'tablet'; // includes phones in landscape
  return 'phone';
}
function scaleFor(m) {
  if (m === 'desktop') return desktopScale();
  if (m === 'tablet') {
    const byWidth = (innerWidth - 80) / MODES.tablet.W;
    // Landscape phones: also fit the home screen's height so it shows in full.
    const byHeight = innerHeight < 500 ? (innerHeight - 92) / 7.5 : Infinity;
    return clamp(Math.min(byWidth, byHeight), 38, 75);
  }
  return clamp((innerWidth - 36) / MODES.phone.W, 38, 72);
}

// ---------------------------------------------------------------------------
// Sections (3D world)
// ---------------------------------------------------------------------------
const POSES = {
  home: [0, 0, 0, 0],
  work: [28, 3, -26, -0.7],
  news: [-28, 6, -50, 0.7],
  services: [28, 9, -76, -0.7],
  contact: [0, 12, -104, 0],
};
const sections = {};
for (const name of SECTIONS) {
  const [x, y, z, yaw] = POSES[name];
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  g.userData.alpha = -1;
  scene.add(g);
  sections[name] = g;
}

// Space dust: motes fixed in the world, so a flight between sections has
// something to fly past. The space in front of each section, where its
// content is read, is kept clear.
{
  const N = LOW_POWER ? 600 : 1450;
  const pos = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const inverse = SECTIONS.map((name) => { sections[name].updateMatrixWorld(); return sections[name].matrixWorld.clone().invert(); });
  const p = new V3();
  const q = new V3();
  for (let i = 0; i < N;) {
    p.set((Math.random() - 0.5) * 100, -24 + Math.random() * 55, 26 - Math.random() * 152);
    if (inverse.some((m) => { q.copy(p).applyMatrix4(m); return q.z > -14 && q.z < 22 && Math.abs(q.x) < 15 && q.y < 9 && q.y > -70; })) continue;
    p.toArray(pos, i * 3);
    size[i++] = 0.6 + Math.random() * 1.4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const dust = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: renderer.getPixelRatio() } },
    vertexShader: `
      attribute float size; uniform float uPixelRatio; varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = -mv.z;
        vA = smoothstep(0.5, 3.0, d) * (1.0 - smoothstep(30.0, 60.0, d));
        gl_PointSize = clamp(size * uPixelRatio * 34.0 / max(d, 0.1), 1.0, 7.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(0.62, 0.95, 0.9, smoothstep(0.5, 0.0, d) * vA * 0.5);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  dust.frustumCulled = false;
  scene.add(dust);
}

let icons = [];
let crystal = null;

function makeCrystal() {
  const group = new THREE.Group();
  const coreMat = LOW_POWER
    ? new THREE.MeshStandardMaterial({ color: 0x7fd8ff, metalness: 0.2, roughness: 0.15, flatShading: true,
      emissive: 0x1a2a6a, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 })
    : new THREE.MeshPhysicalMaterial({ color: 0x9fe8ff, metalness: 0.1, roughness: 0.05, transmission: 0.6, thickness: 1,
      flatShading: true, emissive: 0x1a2a6a, emissiveIntensity: 0.5, transparent: true });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), coreMat);
  const w = edges(new THREE.OctahedronGeometry(1.63, 0), COL.mint);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.015, 8, 160),
    new THREE.MeshBasicMaterial({ color: COL.violet, transparent: true, opacity: 0.7 }));
  ring1.rotation.x = Math.PI / 2.3;
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.008, 8, 160),
    new THREE.MeshBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.5 }));
  ring2.rotation.x = Math.PI / 1.8;
  group.add(core, w, ring1, ring2);
  group.userData = { core, w, ring1, ring2, avoid: true, spin: 0, boost: 0 };
  return group;
}

// Visual config per card; the words come from the locale files (same order).
// Work cards are configured per project in projects.js.
const SERVICE_ICONS = ['devices', 'joystick', 'gears', 'compass'];
/** Translation for an optional key, or null when no locale defines it. */
const optional = (key) => { const v = tr(key); return v === key ? null : v; };
const projectCards = (cat) => cat.projects.map((p) => {
  const key = `work.projects.${p.id}`;
  const status = optional(`${key}.status`);
  const action = p.url ? openUrl(p.url)
    : p.email ? () => mail({ subject: tr(`${key}.mailSubject`), body: tr(`${key}.mailBody`) })
    : undefined;
  return {
    num: up(`work.kinds.${p.kind}`),
    title: tr(`${key}.title`),
    body: tr(`${key}.body`),
    status: status && status.toUpperCase(),
    linkLabel: action && p.link ? up(`work.links.${p.link}`) : null,
    icon: p.icon,
    onClick: action,
  };
});
const cardList = (key, icns) => tr(`${key}.items`).map((item, i) => ({
  num: String(i + 1).padStart(2, '0'),
  title: item.title,
  body: item.body,
  status: item.status ? item.status.toUpperCase() : null,
  icon: icns[i],
}));

/**
 * How to say the name, as a dictionary would print it, in small type under the
 * title. The phonetic letters are not in the site's fonts (which only carry
 * basic Latin), so the text renderer fetches a fallback font for them.
 */
function Phonetic(o) {
  return T(tr('home.phonetic'), { color: COL.muted, ls: 0.06, ...o });
}

// For this many days the home teaser calls the newest news item "New"; after that, just "News".
const NEW_FOR_DAYS = 60;

/**
 * Home teaser: the newest item in news.js as a slim pill that flies to the
 * News section. The pill is sized to its words once they have been measured.
 * o: { size, h, maxW, center (the pill is centred on its position instead of starting there), owner }
 */
function Teaser(o) {
  const n = NEWS[0];
  if (!n) return null;
  const fresh = Date.now() - Date.parse(n.date) < NEW_FOR_DAYS * 864e5;
  const tag = up(fresh ? 'news.new' : 'nav.news');
  const label = `${tag}  ·  ${tr(`news.items.${n.id}.title`)}`;
  const { size, h } = o;
  const pad = h * 0.6;
  const cv = size * 0.32; // half the chevron's height
  const tail = size * 0.7 + cv; // the gap before the chevron, and the chevron
  const maxText = o.maxW - pad * 2 - tail;
  const w0 = Math.min(o.maxW, label.length * size * 0.56 + pad * 2 + tail);
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const p = Panel(w0, h, { radius: h / 2, fill: 0.16 });
  const chev = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(-cv / 2, cv, 0), new V3(cv / 2, 0, 0), new V3(-cv / 2, -cv, 0)]),
    new THREE.LineBasicMaterial({ color: COL.mint, transparent: true, opacity: 1 }));
  let chevX = 0;
  const place = (t) => {
    const w = Math.min(maxText, textWidth(t, w0 - pad * 2 - tail)) + pad * 2 + tail;
    const left = o.center ? -w / 2 : 0;
    p.scale.x = w / w0;
    p.material.uniforms.uSize.value.x = w;
    p.position.x = left + w / 2;
    t.position.x = left + pad;
    chevX = left + w - pad - cv / 2;
    chev.position.set(chevX, 0, 0.05);
  };
  const t = T(label, { font: F_MED, size, ay: 'middle', z: 0.05, fit: maxText, onSync: place,
    colorRanges: { 0: COL.mint, [tag.length]: COL.text } });
  body.add(p, t, chev);
  place(t);
  addHit(p, o.owner, () => go(SECTIONS.indexOf('news')), (v) => {
    p.material.uniforms.uHover.value = v;
    body.position.z = v * 0.2;
    chev.position.x = chevX + v * size * 0.4;
  });
  return g;
}

function buildHome(g, m) {
  crystal = makeCrystal();
  g.add(crystal);
  if (m === 'desktop') {
    const L = -10.5;
    g.add(T(up('home.eyebrow'), { font: F_MED, size: 0.26, color: COL.mint, ls: 0.3, x: L, y: 3.7 }));
    g.add(T('NORDCIEL', { font: F_DISPLAY, size: 2.7, ls: 0.02, x: L, y: 3.3, glow: COL.cyan, glowA: 0.35 }));
    g.add(Phonetic({ size: 0.27, x: L + 0.12, y: 0.22 }));
    g.add(T(tr('home.tagline'), { font: F_MED, size: 0.62, color: COL.mint, x: L, y: -0.4, glow: COL.mint, glowA: 0.25, fit: 13.2 }));
    g.add(T(tr('home.motto'), { font: F_MED, size: 0.38, x: L, y: -1.42, fit: 9 }));
    g.add(T(tr('home.lead'), { size: 0.3, color: COL.muted, lh: 1.55, maxWidth: 9, x: L, y: -2.08 }));
    const b1 = Button(up('home.ctaWork'), { w: 4.2, owner: 'home', primary: true, onClick: () => go(1) });
    b1.position.set(L + 2.1, -3.9, 0);
    const b2 = Button(EMAIL_LABEL(), { w: 5.4, owner: 'home', onClick: mail });
    b2.position.set(L + 4.5 + 2.7, -3.9, 0);
    g.add(b1, b2);
    const teaser = Teaser({ size: 0.21, h: 0.62, maxW: 10, owner: 'home' });
    if (teaser) {
      teaser.position.set(L, -4.98, 0);
      g.add(teaser);
    }
    crystal.position.set(6.0, 0, 0); // clear of the waypoint rail on narrower windows
    g.userData.bounds = { top: 4.1, bottom: teaser ? -5.45 : -4.5, cx: -0.6 };
    return;
  }
  if (m === 'tablet' && SHORT) {
    // Landscape phone: text column on the left, crystal on the right.
    const L = -MODES.tablet.W / 2;
    const CW = 7.6;
    let y = 0;
    g.add(T(up('home.eyebrow'), { font: F_MED, size: 0.24, color: COL.mint, ls: 0.3, x: L, y, fit: CW }));
    y -= 0.24 + 0.25;
    g.add(T('NORDCIEL', { font: F_DISPLAY, size: 1.5, x: L, y, glow: COL.cyan, glowA: 0.35, fit: CW }));
    y -= 1.5 * 1.05;
    g.add(Phonetic({ size: 0.22, x: L + 0.06, y, fit: CW }));
    y -= 0.22 + 0.22;
    g.add(T(tr('home.tagline'), { font: F_MED, size: 0.46, color: COL.mint, maxWidth: CW, lh: 1.2, x: L, y }));
    y -= estLines(tr('home.tagline'), 0.46, CW, 0.56) * 0.46 * 1.2 + 0.25;
    g.add(T(tr('home.motto'), { font: F_MED, size: 0.33, x: L, y, fit: CW }));
    y -= 0.33 + 0.2;
    g.add(T(tr('home.lead'), { size: 0.29, color: COL.muted, lh: 1.5, maxWidth: CW, x: L, y }));
    y -= estLines(tr('home.lead'), 0.29, CW) * 0.29 * 1.5 + 0.4;
    const b1 = Button(up('home.ctaWork'), { w: 3.6, h: 0.9, size: 0.22, owner: 'home', primary: true, onClick: () => go(1) });
    b1.position.set(L + 1.8, y - 0.45, 0);
    const b2 = Button(EMAIL_LABEL(), { w: 4.4, h: 0.9, size: 0.22, owner: 'home', onClick: mail });
    b2.position.set(L + 3.6 + 0.3 + 2.2, y - 0.45, 0);
    g.add(b1, b2);
    y -= 0.9;
    const teaser = Teaser({ size: 0.2, h: 0.58, maxW: CW, owner: 'home' });
    if (teaser) {
      y -= 0.26;
      teaser.position.set(L, y - 0.29, 0);
      g.add(teaser);
      y -= 0.58;
    }
    crystal.scale.setScalar(0.55);
    crystal.position.set(4.4, y / 2, -0.5);
    g.userData.bounds = { top: 0, bottom: y, cx: 0 };
    return;
  }
  // Phone / tablet: a centred column. The words are laid out top-down first;
  // the crystal above them then takes the height that is left (within limits),
  // so the whole home screen fits whenever the screen allows it.
  const CW = MODES[m].colW;
  const tab = m === 'tablet';
  const c = { ax: 'center', align: 'center' };
  const column = [];
  let y = 0;
  const eb = tab ? 0.26 : 0.24;
  column.push(T(up('home.eyebrow'), { ...c, font: F_MED, size: eb, color: COL.mint, ls: 0.3, y, fit: CW }));
  y -= eb + 0.32;
  const ts = tab ? 1.9 : 1.35;
  column.push(T('NORDCIEL', { ...c, font: F_DISPLAY, size: ts, y, glow: COL.cyan, glowA: 0.35, fit: CW }));
  y -= ts * 1.05 + 0.05;
  const ps = tab ? 0.3 : 0.27;
  column.push(Phonetic({ ...c, size: ps, y, fit: CW }));
  y -= ps + 0.35;
  const tg = tab ? 0.6 : 0.5;
  column.push(T(tr('home.tagline'), { ...c, font: F_MED, size: tg, color: COL.mint, maxWidth: CW, lh: 1.2, y }));
  y -= estLines(tr('home.tagline'), tg, CW, 0.56) * tg * 1.2 + 0.35;
  const ms = tab ? 0.42 : 0.38;
  column.push(T(tr('home.motto'), { ...c, font: F_MED, size: ms, y, fit: CW }));
  y -= ms + 0.3;
  const ls = tab ? 0.34 : 0.32;
  const lw = CW * 0.96;
  column.push(T(tr('home.lead'), { ...c, size: ls, color: COL.muted, lh: 1.55, maxWidth: lw, y }));
  y -= estLines(tr('home.lead'), ls, lw) * ls * 1.55 + 0.6;
  const bh = 1.05;
  const bw = tab ? 6.4 : CW;
  const b1 = Button(up('home.ctaWork'), { w: bw, h: bh, size: 0.27, owner: 'home', primary: true, onClick: () => go(1) });
  b1.position.set(0, y - bh / 2, 0);
  y -= bh + 0.3;
  const b2 = Button(EMAIL_LABEL(), { w: bw, h: bh, size: 0.27, owner: 'home', onClick: mail });
  b2.position.set(0, y - bh / 2, 0);
  y -= bh;
  column.push(b1, b2);
  const th = tab ? 0.74 : 0.7;
  const teaser = Teaser({ size: tab ? 0.25 : 0.23, h: th, maxW: CW, center: true, owner: 'home' });
  if (teaser) {
    y -= 0.3;
    teaser.position.set(0, y - th / 2, 0);
    y -= th;
    column.push(teaser);
  }
  const room = (innerHeight - HUD_TOP - HUD_BOTTOM) / S + y - 0.3;
  const cs = clamp(room / 6.6, 0.26, tab ? 0.62 : 0.46);
  crystal.scale.setScalar(cs);
  crystal.position.set(0, -3.3 * cs, -0.5);
  const shift = -6.6 * cs - 0.2;
  for (const o of column) {
    o.position.y += shift;
    g.add(o);
  }
  g.userData.bounds = { top: 0, bottom: y + shift, cx: 0 };
}

function buildCardsSection(g, name, num, icns, m) {
  const label = tr(`${name}.title`);
  const list = cardList(name, icns);
  const M = MODES[m];
  const s = CARD_SZ[m];
  if (m === 'desktop') {
    g.add(T(`${num} / ${label.toUpperCase()}`, { font: F_MED, size: 0.22, color: COL.mint, ls: 0.3, x: -10.2, y: 4.9 }));
    g.add(T(label, { font: F_DISPLAY, size: 1.3, x: -10.2, y: 4.5, glow: COL.cyan, glowA: 0.3 }));
    // Two columns of wide cards, so four of them fit on one screen. A last odd one is centred.
    const w = (20.4 - M.gap) / 2;
    const h = Math.max(...list.map((c) => wideCardMetrics(c, w, s).h));
    const step = w + M.gap;
    let y = 2.75;
    for (let r = 0; r < list.length; r += 2) {
      const row = list.slice(r, r + 2);
      const x0 = -((row.length - 1) * step) / 2;
      row.forEach((c, k) => {
        const holder = new THREE.Group();
        const cx = x0 + k * step;
        holder.position.set(cx, y - h / 2, 0);
        holder.rotation.y = -(cx / step) * 0.08; // curved gently around the viewer
        holder.add(WideCard({ ...c, owner: name, w, h, s }));
        g.add(holder);
      });
      y -= h + M.gap;
    }
    g.userData.bounds = { top: 5.2, bottom: y + M.gap, cx: 0 };
    return;
  }
  const L = -M.W / 2;
  const tab = m === 'tablet';
  g.add(T(`${num} / ${label.toUpperCase()}`, { font: F_MED, size: 0.24, color: COL.mint, ls: 0.3, x: L, y: 0 }));
  const hs = tab ? 1.2 : 1.05;
  g.add(T(label, { font: F_DISPLAY, size: hs, x: L, y: -0.42, glow: COL.cyan, glowA: 0.3, fit: M.W }));
  let y = -0.42 - hs * 1.15 - 0.4;
  for (let r = 0; r < list.length; r += M.cols) {
    const row = list.slice(r, r + M.cols);
    const h = Math.max(...row.map((c) => cardHeight(c, M.cardW, s)));
    row.forEach((c, k) => {
      const holder = new THREE.Group();
      const x = row.length < M.cols ? 0 : L + M.cardW / 2 + k * (M.cardW + M.gap);
      holder.position.set(x, y - h / 2, 0);
      holder.add(Card({ ...c, owner: name, w: M.cardW, h, s }));
      g.add(holder);
    });
    y -= h + M.gap;
  }
  g.userData.bounds = { top: 0, bottom: y + M.gap, cx: 0 };
}

/** Category label with a hairline running to the right edge of the content. */
function CategoryHeader(label, x0, x1, size) {
  const g = new THREE.Group();
  const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.014),
    new THREE.MeshBasicMaterial({ color: COL.mint, transparent: true, opacity: 0.35, depthWrite: false }));
  const place = (w) => {
    const a = x0 + w + size * 1.6;
    line.scale.x = Math.max(0.01, x1 - a);
    line.position.set((a + x1) / 2, -size * 0.55, 0.02);
  };
  place(label.length * size * 0.9);
  g.add(T(label, { font: F_MED, size, color: COL.mint, ls: 0.3, x: x0, y: 0, onSync: (t) => place(textWidth(t, 3)) }));
  g.add(line);
  return g;
}

// Which part of the Work section is shown: 'all', or one category id from projects.js.
let workFilter = 'all';
function setWorkFilter(id) {
  if (id === workFilter) return;
  workFilter = id;
  buildSection('work', mode);
  scrollTarget = 0;
  if (!reduceMotion) choreograph('work', 'refresh', performance.now());
}

/**
 * Work: filter chips, then one block per category (projects.js), each a header
 * and rows of cards. Rows with fewer cards than columns are centred. Showing
 * everything is taller than most screens, so the section scrolls; one category
 * usually fits.
 */
function buildWork(g, m) {
  const label = tr('work.title');
  const M = MODES[m];
  const s = CARD_SZ[m];
  const desk = m === 'desktop';
  const L = desk ? -10.2 : -M.W / 2;
  const R = desk ? 10.2 : M.W / 2;
  const allCats = CATEGORIES.map((c) => ({ id: c.id, cards: projectCards(c) })).filter((c) => c.cards.length);
  if (!allCats.some((c) => c.id === workFilter)) workFilter = 'all';
  const cats = workFilter === 'all' ? allCats : allCats.filter((c) => c.id === workFilter);
  // Title and chips stay put when the filter changes; only the cards are dealt again.
  const fixed = (o) => { o.userData.fixed = true; g.add(o); };
  let y;
  if (desk) {
    fixed(T(`${secNum('work')} / ${label.toUpperCase()}`, { font: F_MED, size: 0.22, color: COL.mint, ls: 0.3, x: L, y: 4.9 }));
    fixed(T(label, { font: F_DISPLAY, size: 1.3, x: L, y: 4.5, glow: COL.cyan, glowA: 0.3 }));
    y = 2.75;
  } else {
    fixed(T(`${secNum('work')} / ${label.toUpperCase()}`, { font: F_MED, size: 0.24, color: COL.mint, ls: 0.3, x: L, y: 0 }));
    const hs = m === 'tablet' ? 1.2 : 1.05;
    fixed(T(label, { font: F_DISPLAY, size: hs, x: L, y: -0.42, glow: COL.cyan, glowA: 0.3, fit: M.W }));
    y = -0.42 - hs * 1.15 - 0.35;
  }

  // Filter chips, each with its number of projects: beside the title on wide
  // screens, under it otherwise.
  const chips = [['all', up('work.filters.all'), allCats.reduce((n, c) => n + c.cards.length, 0)],
    ...allCats.map((c) => [c.id, up(`work.categories.${c.id}`), c.cards.length])];
  const ch = desk ? 0.72 : 0.9;
  const cs = desk ? 0.2 : 0.22;
  const cgap = desk ? 0.2 : 0.22;
  const natural = chips.map(([, text, n]) => (text.length + String(n).length + 2) * cs * 0.82 + ch * 1.1);
  const fitK = Math.min(1, (R - L - cgap * (chips.length - 1)) / natural.reduce((a, b) => a + b, 0));
  const widths = natural.map((w) => w * fitK);
  let x = desk ? R - widths.reduce((a, b) => a + b, 0) - cgap * (chips.length - 1) : L;
  chips.forEach(([id, text, n], i) => {
    const b = Button(`${text}  ${n}`, { w: widths[i], h: ch, size: cs, owner: 'work', primary: id === workFilter, onClick: () => setWorkFilter(id) });
    b.position.set(x + widths[i] / 2, desk ? 3.72 : y - ch / 2, 0);
    fixed(b);
    x += widths[i] + cgap;
  });
  if (!desk) y -= ch + 0.55;

  // One card height for the whole section (whatever the filter) keeps the grid tidy.
  const h = Math.max(...allCats.flatMap((c) => c.cards).map((c) => cardHeight(c, M.cardW, s)));
  const hs = 0.24;
  const step = M.cardW + M.gap;
  cats.forEach((cat, ci) => {
    if (cats.length > 1) {
      if (ci > 0) y -= desk ? 0.55 : 0.5;
      const head = CategoryHeader(up(`work.categories.${cat.id}`), L, R, hs);
      head.position.y = y;
      g.add(head);
      y -= hs + 0.45;
    }
    for (let r = 0; r < cat.cards.length; r += M.cols) {
      const row = cat.cards.slice(r, r + M.cols);
      // Rows are centred (a full row spans exactly the content width).
      const x0 = -((row.length - 1) * step) / 2;
      row.forEach((c, k) => {
        const holder = new THREE.Group();
        const cx = x0 + k * step;
        holder.position.set(cx, y - h / 2, 0);
        // On desktop the cards curve gently around the viewer.
        if (desk) holder.rotation.y = -(cx / step) * 0.08;
        holder.add(Card({ ...c, owner: 'work', w: M.cardW, h, s }));
        g.add(holder);
      });
      y -= h + M.gap;
    }
  });
  g.userData.bounds = { top: desk ? 5.2 : 0, bottom: y + M.gap, cx: 0 };
}

/** Sizes of a news card's parts. The line counts are estimates, made before the fonts load. */
function newsMetrics(c, w, s, row) {
  const inner = w - s.pad * 2;
  const imgW = row ? Math.min(8.8, inner * 0.46) : inner;
  const imgH = (imgW * 9) / 16;
  const gap = row ? 0.6 : 0.5;
  const textW = row ? inner - imgW - gap : inner;
  const titleH = estLines(c.title, s.title, textW, 0.6) * s.title * 1.15;
  const lines = c.body.reduce((n, p) => n + estLines(p, s.body, textW), 0) + c.body.length - 1;
  const textH = s.num + 0.3 + titleH + 0.25 + lines * s.body * s.lh + (c.linkLabel ? 0.45 + s.footer : 0);
  return { imgW, imgH, gap, textW, titleH, h: s.pad * 2 + (row ? Math.max(imgH, textH) : imgH + gap + textH) };
}

// A news item: its picture, then the date, the headline, the story and a link.
// `row` puts the picture beside the words (wide screens) instead of above them.
function NewsCard(o) {
  const { w, s, row } = o;
  const k = newsMetrics(o, w, s, row);
  const h = k.h;
  const g = new THREE.Group();
  const p = Panel(w, h);
  g.add(p);
  const L = -w / 2 + s.pad;
  const top = h / 2 - s.pad;
  // Drawn after the glass and before the words, whichever way the card is tilted.
  const pic = Picture(o.image, k.imgW, k.imgH);
  // Beside the words it is centred on them, but stays near the top when they run much longer than it.
  const drop = row ? Math.min((h - s.pad * 2 - k.imgH) / 2, 0.6) : 0;
  pic.position.set(L + k.imgW / 2, top - drop - k.imgH / 2, 0.16);
  pic.renderOrder = 1;
  g.add(pic);
  const x = row ? L + k.imgW + k.gap : L;
  const words = (str, opts) => {
    const t = T(str, { x, ...opts });
    t.renderOrder = 2;
    g.add(t);
    return t;
  };
  let y = row ? top : top - k.imgH - k.gap;
  words(o.date, { font: F_MED, size: s.num, color: COL.mint, ls: 0.25, y, z: 0.14, fit: k.textW });
  y -= s.num + 0.3;
  const story = words(o.body.join('\n\n'), { size: s.body, color: COL.muted, lh: s.lh, maxWidth: k.textW, y: y - k.titleH - 0.25, z: 0.08 });
  // The story starts under the headline, however many lines the headline really takes.
  const yTitle = y;
  words(o.title, { font: F_DISPLAY, size: s.title, lh: 1.15, maxWidth: k.textW, y, z: 0.2, onSync: (t) => {
    const b = t.textRenderInfo?.blockBounds;
    if (b) story.position.y = yTitle - (b[3] - b[1]) - 0.25;
  } });
  if (o.linkLabel) {
    const yF = -h / 2 + s.pad;
    const arrow = linkArrow(s.footer * 0.85, COL.mint);
    arrow.renderOrder = 2;
    let lk = null;
    const place = () => {
      if (lk) arrow.position.set(x + textWidth(lk, o.linkLabel.length * s.footer * 0.8) + s.footer * 0.9, yF + lk.fontSize * 0.42, 0.14);
    };
    lk = words(o.linkLabel, { font: F_MED, size: s.footer, ls: 0.15, color: COL.mint, y: yF, ay: 'bottom', z: 0.14, fit: k.textW - s.footer * 2, onSync: place });
    g.add(arrow);
    place();
  }
  const e = addHit(p, o.owner, o.onClick, (v) => {
    p.material.uniforms.uHover.value = v;
    pic.material.uniforms.uHover.value = v;
    g.position.z = v * 0.3;
    g.scale.setScalar(1 + v * 0.01);
  });
  // A wide card leans less, or its ends would swing a long way.
  e.tilt = { obj: g, panel: p, w, h, max: row ? 0.045 : 0.1 };
  g.userData.h = h;
  return g;
}

/**
 * News: one card per item in news.js, newest first, each the full width of the
 * content. More than a screenful scrolls, so the latest is what you land on.
 */
function buildNews(g, m) {
  const label = tr('news.title');
  const M = MODES[m];
  const s = CARD_SZ[m];
  const desk = m === 'desktop';
  const W = desk ? 20.4 : M.W;
  const L = -W / 2;
  let y;
  if (desk) {
    g.add(T(`${secNum('news')} / ${label.toUpperCase()}`, { font: F_MED, size: 0.22, color: COL.mint, ls: 0.3, x: L, y: 4.9 }));
    g.add(T(label, { font: F_DISPLAY, size: 1.3, x: L, y: 4.5, glow: COL.cyan, glowA: 0.3 }));
    y = 2.75;
  } else {
    g.add(T(`${secNum('news')} / ${label.toUpperCase()}`, { font: F_MED, size: 0.24, color: COL.mint, ls: 0.3, x: L, y: 0 }));
    const hs = m === 'tablet' ? 1.2 : 1.05;
    g.add(T(label, { font: F_DISPLAY, size: hs, x: L, y: -0.42, glow: COL.cyan, glowA: 0.3, fit: W }));
    y = -0.42 - hs * 1.15 - 0.4;
  }
  for (const n of NEWS) {
    const key = `news.items.${n.id}`;
    const card = NewsCard({
      w: W, s, owner: 'news',
      // Beside the words where there is the width for it (and on short screens, where a picture above would fill the screen).
      row: desk || SHORT,
      date: formatDate(n.date).toUpperCase(),
      title: tr(`${key}.title`),
      body: [].concat(tr(`${key}.body`)),
      image: n.image,
      linkLabel: n.url && n.link ? up(`work.links.${n.link}`) : null,
      onClick: n.url ? openUrl(n.url) : undefined,
    });
    const holder = new THREE.Group();
    holder.position.set(0, y - card.userData.h / 2, 0);
    holder.add(card);
    g.add(holder);
    y -= card.userData.h + M.gap;
  }
  g.userData.bounds = { top: desk ? 5.2 : 0, bottom: y + M.gap, cx: 0 };
}

function buildContact(g, m) {
  const c = { ax: 'center', align: 'center' };
  if (m === 'desktop') {
    g.add(T(`${secNum('contact')} / ${up('contact.label')}`, { ...c, font: F_MED, size: 0.22, color: COL.mint, ls: 0.3, y: 3.2 }));
    g.add(T(tr('contact.title'), { ...c, font: F_DISPLAY, size: 1.5, y: 2.7, glow: COL.cyan, glowA: 0.35, fit: 16 }));
    g.add(T(tr('contact.lead'), { ...c, size: 0.34, color: COL.muted, y: 0.4, fit: 16 }));
    const b = Button(EMAIL_LABEL(), { w: 8, h: 1.3, size: 0.4, owner: 'contact', primary: true, onClick: mail });
    b.position.set(0, -1.4, 0);
    const socials = SocialRow('contact', 0.85, 0.36, 0.35);
    socials.position.set(0, -2.85, 0);
    const cr = Button(up('footer.careers'), { w: 4.6, h: 0.7, size: 0.16, owner: 'contact', onClick: goCareers });
    cr.position.set(-2.45, -3.85, 0);
    const p = Button(up('footer.privacy'), { w: 4.6, h: 0.7, size: 0.16, owner: 'contact', onClick: goPrivacy });
    p.position.set(2.45, -3.85, 0);
    g.add(b, socials, cr, p);
    g.userData.bounds = { top: 3.5, bottom: -4.25, cx: 0 };
    return;
  }
  const tab = m === 'tablet';
  const CW = MODES[m].colW;
  let y = 0;
  g.add(T(`${secNum('contact')} / ${up('contact.label')}`, { ...c, font: F_MED, size: 0.24, color: COL.mint, ls: 0.3, y }));
  y -= 0.24 + 0.35;
  const ts = tab ? 1.3 : 0.95;
  g.add(T(tr('contact.title'), { ...c, font: F_DISPLAY, size: ts, maxWidth: CW, lh: 1.1, y, glow: COL.cyan, glowA: 0.35 }));
  y -= estLines(tr('contact.title'), ts, CW, 0.6) * ts * 1.1 + 0.4;
  const ls = tab ? 0.34 : 0.32;
  g.add(T(tr('contact.lead'), { ...c, size: ls, maxWidth: CW * 0.92, color: COL.muted, lh: 1.5, y }));
  y -= estLines(tr('contact.lead'), ls, CW * 0.92) * ls * 1.5 + 0.6;
  const bw = tab ? 8 : CW;
  const b = Button(EMAIL_LABEL(), { w: bw, h: 1.15, size: tab ? 0.34 : 0.3, owner: 'contact', primary: true, onClick: mail });
  b.position.set(0, y - 0.575, 0);
  y -= 1.15 + 0.35;
  const sh = 0.85;
  const sd = 1.0;
  const socials = SocialRow('contact', sd, 0.42, 0.4);
  socials.position.set(0, y - sd / 2, 0);
  y -= sd + 0.35;
  // Careers and privacy: side by side on tablets, stacked on phones.
  const lw = tab ? (CW - 0.3) / 2 : CW;
  const cB = Button(up('footer.careers'), { w: lw, h: sh, size: 0.2, owner: 'contact', onClick: goCareers });
  const pB = Button(up('footer.privacy'), { w: lw, h: sh, size: 0.2, owner: 'contact', onClick: goPrivacy });
  cB.position.set(tab ? -(lw + 0.3) / 2 : 0, y - sh / 2, 0);
  if (!tab) y -= sh + 0.25;
  pB.position.set(tab ? (lw + 0.3) / 2 : 0, y - sh / 2, 0);
  y -= sh;
  g.add(b, socials, cB, pB);
  g.userData.bounds = { top: 0, bottom: y, cx: 0 };
}

const BUILDERS = {
  home: buildHome,
  work: buildWork,
  news: buildNews,
  services: (g, m) => buildCardsSection(g, 'services', secNum('services'), SERVICE_ICONS, m),
  contact: buildContact,
};

/** (Re)build one section's 3D content for a layout mode. */
function buildSection(name, m) {
  for (let i = hits.length - 1; i >= 0; i--) if (hits[i].owner === name) hits.splice(i, 1);
  icons = icons.filter((ic) => ic.userData.owner !== name);
  const g = sections[name];
  disposeTree(g);
  g.clear();
  g.userData.alpha = -1;
  BUILDERS[name](g, m);
  captureRest(g);
  g.updateMatrixWorld(true);
}

function buildSections(m) {
  for (const name of SECTIONS) buildSection(name, m);
}

// ---------------------------------------------------------------------------
// Section choreography: the section you arrive at assembles out of the depth
// (top to bottom, tilted back, each panel swept by a scan line); the one you
// leave peels off towards the camera. Each top-level element gets an offset
// from its rest transform that is tweened.
// ---------------------------------------------------------------------------
const ZERO_OFF = { x: 0, y: 0, z: 0, rx: 0, ry: 0, s: 1 };
const OFF_KEYS = Object.keys(ZERO_OFF);
const easeOutExpo = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
const easeInCubic = (k) => k * k * k;

function captureRest(g) {
  g.children.forEach((c) => {
    c.userData.rest = { p: c.position.clone(), r: c.rotation.clone(), s: c.scale.clone() };
    c.userData.off = { ...ZERO_OFF };
    c.userData.anim = null;
    const panels = [];
    c.traverse((o) => { if (o.material?.uniforms?.uScan) panels.push(o.material.uniforms.uScan); });
    c.userData.scans = panels;
  });
  g.userData.animating = false;
}

function applyOff(c, o) {
  const r = c.userData.rest;
  c.position.set(r.p.x + o.x, r.p.y + o.y, r.p.z + o.z);
  c.rotation.set(r.r.x + o.rx, r.r.y + o.ry, r.r.z);
  c.scale.copy(r.s).multiplyScalar(o.s);
}

/** Top-to-bottom (then left-to-right) order, with the side each element sits on. */
function orderedKids(g) {
  const cx = g.userData.bounds?.cx ?? 0;
  return g.children.filter((c) => c.userData.rest)
    .map((c) => ({ c, y: Math.round(c.userData.rest.p.y * 2) / 2, x: c.userData.rest.p.x }))
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .map(({ c, x }) => ({ c, side: Math.abs(x - cx) < 0.6 ? 0 : Math.sign(x - cx) }));
}

function choreograph(name, kind, startAt) {
  const g = sections[name];
  const hidden = g.userData.alpha < 0.05;
  let kids = orderedKids(g);
  if (kind === 'refresh') kids = kids.filter(({ c }) => !c.userData.fixed);
  kids.forEach(({ c, side }, i) => {
    const cur = c.userData.off;
    if (kind === 'enter') {
      // Arriving: assemble from depth. Clicks wait until this has mostly settled.
      c.userData.anim = {
        from: hidden ? { x: side * 1.6, y: -1.1, z: -6 - i * 0.4, rx: -0.6, ry: -side * 0.5, s: 0.86 } : { ...cur },
        to: { ...ZERO_OFF }, t0: startAt + Math.min(i * 45, 360), dur: 850, ease: easeOutExpo, scan: true, block: true,
      };
    } else if (kind === 'refresh') {
      // Same place, new content (a filter changed): a short deal-in from just behind.
      c.userData.anim = {
        from: { x: 0, y: -0.5, z: -1.6, rx: -0.3, ry: 0, s: 0.94 },
        to: { ...ZERO_OFF }, t0: startAt + Math.min(i * 35, 250), dur: 650, ease: easeOutExpo, scan: true,
      };
    } else {
      c.userData.anim = {
        from: { ...cur },
        to: { x: side * 1.4, y: 0.9, z: 3 + i * 0.3, rx: 0.4, ry: side * 0.45, s: 1.06 },
        t0: startAt + Math.min(i * 30, 240), dur: 600, ease: easeInCubic, scan: false,
      };
    }
  });
  g.userData.animating = kind === 'enter';
  if (kind === 'enter' && name === 'home' && crystal) crystal.userData.boost = 1;
}

function settle(name) {
  const g = sections[name];
  g.children.forEach((c) => {
    if (!c.userData.rest) return;
    c.userData.anim = null;
    c.userData.off = { ...ZERO_OFF };
    applyOff(c, ZERO_OFF);
    c.userData.scans.forEach((u) => { u.value = 0; });
  });
  g.userData.animating = false;
}

function updateChoreography(now) {
  for (const name of SECTIONS) {
    const g = sections[name];
    let busy = false;
    for (const c of g.children) {
      const a = c.userData.anim;
      if (!a) continue;
      const k = clamp((now - a.t0) / a.dur, 0, 1);
      const e = a.ease(k);
      const o = c.userData.off;
      for (const key of OFF_KEYS) o[key] = a.from[key] + (a.to[key] - a.from[key]) * e;
      applyOff(c, o);
      if (a.scan) c.userData.scans.forEach((u) => { u.value = k > 0 && k < 1 ? clamp(k * 1.35, 0, 1) : 0; });
      if (k >= 1) c.userData.anim = null;
      else if (a.block && k < 0.6) busy = true;
    }
    g.userData.animating = busy;
  }
}

// ---------------------------------------------------------------------------
// HUD (menu, progress, footer): attached to the camera and authored in CSS
// pixels, so it stays crisp and the same physical size on every screen.
// ---------------------------------------------------------------------------
const HUD_Z = 5;
const hud = new THREE.Group();
hud.position.z = -HUD_Z;
camera.add(hud);
let hudEls = null;
let menuOpen = false;
const fov2 = () => Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2));
const hudUnitsPerPx = () => (2 * HUD_Z * fov2()) / innerHeight;

function textWidth(t, fallback) {
  const b = t.textRenderInfo?.blockBounds;
  return b ? b[2] - b[0] : fallback;
}

// Waypoint rail (wide screens): vertical spacing of its nodes, in pixels.
const RAIL_STEP = 40;
const railY = (p) => ((SECTIONS.length - 1) / 2 - p) * RAIL_STEP;
let railPos = 0; // where the marker is, in sections (1.5 = halfway from the 2nd to the 3rd)

const HUD_SZ = {
  desktop: { m: 32, brand: 19, star: 17, menu: 12.5, lang: 11, foot: 10.5, hint: 11, top: 84, bottom: 56 },
  tablet: { m: 28, brand: 17, star: 15, toggle: 14, item: 21, lang: 14, foot: 11, hint: 11, top: 72, bottom: 78 },
  phone: { m: 18, brand: 16, star: 14, toggle: 13.5, item: 20, lang: 14, foot: 10.5, hint: 11, top: 64, bottom: 78 },
};

function buildHud(m) {
  for (let i = hits.length - 1; i >= 0; i--) if (hits[i].owner === 'hud') hits.splice(i, 1);
  disposeTree(hud);
  hud.clear();
  menuOpen = false;
  const Z = HUD_SZ[m];
  const compact = m !== 'desktop';
  const relayout = () => layoutHud();
  const E = { m, compact, Z };
  const hudMat = (c, opacity = 1) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity });

  E.star = new THREE.Mesh(starShape(Z.star / 2), hudMat(COL.mint));
  E.star.renderOrder = 1000;
  E.brand = T('NORDCIEL', { font: F_DISPLAY, size: Z.brand, ls: 0.18, ay: 'middle', hud: true, onSync: relayout });
  E.brandHit = HitPlane();
  addHit(E.brandHit, 'hud', () => go(0), (v) => { E.star.rotation.z = v * Math.PI / 2; });
  hud.add(E.star, E.brand, E.brandHit);

  const otherLang = Object.keys(LANGUAGES).find((l) => l !== getLang());
  const menuVisible = () => !compact || menuOpen;

  // Language pill: shows the *other* language
  E.lang = T(otherLang.toUpperCase(), { font: F_MED, size: Z.lang, ls: 0.15, ax: 'center', ay: 'middle', hud: true, color: COL.text });
  E.langPill = Panel(Z.lang * 4.2, Z.lang * 2.4, { hud: true, unit: 100, radius: Z.lang * 1.2, fill: 0.15 });
  E.langHit = HitPlane();
  addHit(E.langHit, 'hud', () => setLang(otherLang), (v) => {
    E.langPill.material.uniforms.uHover.value = v;
    E.lang.color = v > 0.5 ? COL.mint : COL.text;
  }, menuVisible);
  hud.add(E.langPill, E.lang, E.langHit);

  const LABELS = navLabels();
  E.labels = LABELS;
  E.items = LABELS.map((label, i) => {
    const t = T(label, { font: F_MED, size: compact ? Z.item : Z.menu, ls: 0.2, ax: 'right', ay: 'middle', hud: true,
      color: COL.muted, onSync: relayout });
    const hit = HitPlane();
    const e = addHit(hit, 'hud', () => go(i), (v) => {
      t.color = new THREE.Color(COL.muted).lerp(new THREE.Color(i === current ? COL.mint : COL.text), Math.max(v, i === current ? 1 : 0));
    }, menuVisible);
    e.forceApply = true;
    hud.add(t, hit);
    return { t, hit };
  });

  E.bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), hudMat(COL.mint));
  E.bar.renderOrder = 1001;
  hud.add(E.bar);

  if (compact) {
    // Hamburger: three bars that fold into an X while the menu is open.
    E.burger = new THREE.Group();
    E.burgerBars = [0, 1, 2].map(() => {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hudMat(COL.text));
      bar.renderOrder = 1001;
      E.burger.add(bar);
      return bar;
    });
    E.toggleHit = HitPlane();
    addHit(E.toggleHit, 'hud', () => setMenu(!menuOpen), (v) => {
      E.burgerBars.forEach((bar) => bar.material.color.set(v > 0.5 ? COL.mint : COL.text));
    });
    E.menuPanel = null; // sized in layoutHud
    // Extra rows in the open menu: social icons + careers, then privacy
    E.mSocials = SOCIALS.map((s) => {
      const icon = socialIcon(s.id, 16, COL.text, true);
      const hit = HitPlane();
      addHit(hit, 'hud', openUrl(s.url), (v) => tint(icon, v > 0.5 ? COL.mint : COL.text), () => menuOpen);
      hud.add(icon, hit);
      return { icon, hit };
    });
    E.mPrivacy = T(up('footer.privacy'), { font: F_MED, size: 11, ls: 0.15, ax: 'right', ay: 'middle', hud: true, color: COL.muted, onSync: relayout });
    E.mPrivacyHit = HitPlane();
    addHit(E.mPrivacyHit, 'hud', goPrivacy, (v) => { E.mPrivacy.color = v > 0.5 ? COL.mint : COL.muted; }, () => menuOpen);
    E.mCareers = T(up('footer.careers'), { font: F_MED, size: 11, ls: 0.15, ax: 'right', ay: 'middle', hud: true, color: COL.muted, onSync: relayout });
    E.mCareersHit = HitPlane();
    addHit(E.mCareersHit, 'hud', goCareers, (v) => { E.mCareers.color = v > 0.5 ? COL.mint : COL.muted; }, () => menuOpen);
    hud.add(E.mPrivacy, E.mPrivacyHit, E.mCareers, E.mCareersHit, E.burger, E.toggleHit);
  } else {
    // Waypoint rail: a node per section (click to fly there) and a marker that
    // travels along it with the camera. The name of the section you are in, or
    // are pointing at, shows beside its number.
    const flat = (w, h, c, opacity, order) => {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), hudMat(c, opacity));
      q.renderOrder = order;
      hud.add(q);
      return q;
    };
    E.rail = flat(1.5, RAIL_STEP * (SECTIONS.length - 1), COL.muted, 0.3, 1000);
    E.nodes = SECTIONS.map((_, i) => {
      const node = flat(6, 6, COL.muted, 1, 1001);
      node.rotation.z = Math.PI / 4;
      const rt = { font: F_MED, size: 10.5, ax: 'right', ay: 'middle', hud: true };
      const num = T(String(i + 1).padStart(2, '0'), { ...rt, ls: 0.1, color: COL.muted });
      const name = T(LABELS[i], { ...rt, ls: 0.2, color: COL.text });
      name.fillOpacity = 0;
      const hit = HitPlane();
      const entry = addHit(hit, 'hud', () => go(i));
      hud.add(num, name, hit);
      return { node, num, name, entry, hit };
    });
    E.marker = flat(11, 11, COL.mint, 1, 1002);
    E.marker.rotation.z = Math.PI / 4;
    E.keys = T(up('nav.keys', { n: SECTIONS.length }), { font: F_MED, size: 9, ls: 0.2, ax: 'right', ay: 'middle', hud: true, color: COL.muted });
    E.keys.fillOpacity = 0.75;
    hud.add(E.keys);
  }

  // Footer
  const short = m === 'phone';
  const shortCopy = short || innerWidth < 900;
  E.copy = T(up(shortCopy ? 'footer.copyrightShort' : 'footer.copyright', { year: YEAR }).replace(' · ', '  ·  '),
    { font: F_MED, size: Z.foot, ls: 0.15, ay: 'middle', hud: true, color: COL.muted });
  hud.add(E.copy);
  E.socials = SOCIALS.map((s) => {
    const icon = socialIcon(s.id, Z.foot * 1.45, COL.muted, true);
    const hit = HitPlane();
    addHit(hit, 'hud', openUrl(s.url), (v) => tint(icon, v > 0.5 ? COL.mint : COL.muted));
    hud.add(icon, hit);
    return { icon, hit };
  });
  if (!short) {
    E.privacy = T(up('footer.privacy'), { font: F_MED, size: Z.foot, ls: 0.15, ax: 'right', ay: 'middle', hud: true, color: COL.muted, onSync: relayout });
    E.privacyHit = HitPlane();
    addHit(E.privacyHit, 'hud', goPrivacy, (v) => { E.privacy.color = v > 0.5 ? COL.mint : COL.muted; });
    E.careers = T(up('footer.careers'), { font: F_MED, size: Z.foot, ls: 0.15, ax: 'right', ay: 'middle', hud: true, color: COL.muted, onSync: relayout });
    E.careersHit = HitPlane();
    addHit(E.careersHit, 'hud', goCareers, (v) => { E.careers.color = v > 0.5 ? COL.mint : COL.muted; }, () => E.careersOn);
    hud.add(E.privacy, E.privacyHit, E.careers, E.careersHit);
  }
  // Bottom prompt: says what comes next (more of this section, the next section,
  // or back to the start) and does it when clicked or tapped.
  E.nextLabels = { more: up('nav.more'), top: up('nav.top'), next: LABELS.map((l) => `${up('nav.next')} · ${l}`) };
  // Room the widest prompt needs (the footer's links keep clear of it).
  E.nextW = Math.max(...[E.nextLabels.more, E.nextLabels.top, ...E.nextLabels.next].map((l) => l.length)) * Z.hint * 0.95 + 40;
  E.next = T(E.nextLabels.next[1], { font: F_MED, size: Z.hint, ls: 0.3, ax: 'center', ay: 'middle', hud: true, color: COL.text });
  E.next.fillOpacity = 0;
  const cv = Z.hint * 0.5;
  E.nextArrow = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(-cv, cv / 2, 0), new V3(0, -cv / 2, 0), new V3(cv, cv / 2, 0)]),
    new THREE.LineBasicMaterial({ color: COL.mint, transparent: true, opacity: 0, depthTest: false }));
  E.nextArrow.renderOrder = 1001;
  E.nextHit = HitPlane();
  addHit(E.nextHit, 'hud', onNext, (v) => { E.next.color = v > 0.5 ? COL.mint : COL.text; }, () => E.nextOn);
  hud.add(E.next, E.nextArrow, E.nextHit);

  E.dim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: COL.dark, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false }));
  E.dim.renderOrder = 998.5;
  hud.add(E.dim);
  E.fadeTop = fadeBand(true);
  E.fadeBottom = fadeBand(false);
  hud.add(E.fadeTop, E.fadeBottom);

  hudEls = E;
  layoutHud();
}

function setMenu(open) {
  menuOpen = open;
  layoutHud();
}

// Soft dark fades behind the header and footer so scrolled content slides under them.
function fadeBand(fromTop) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { uTop: { value: fromTop ? 1 : 0 } },
    vertexShader: panelVS,
    fragmentShader: `uniform float uTop; varying vec2 vUv;
      void main() { float k = uTop > 0.5 ? vUv.y : 1.0 - vUv.y; gl_FragColor = vec4(0.02, 0.03, 0.086, smoothstep(0.0, 0.45, k) * 0.96); }`,
    transparent: true, depthTest: false, depthWrite: false,
  }));
  m.renderOrder = 998;
  return m;
}

const placeHit = (hit, cx, cy, w, h) => { hit.scale.set(w, h, 1); hit.position.set(cx, cy, 0); };

function layoutHud() {
  const E = hudEls;
  if (!E) return;
  hud.scale.setScalar(hudUnitsPerPx());
  const { Z } = E;
  const hw = innerWidth;
  const hh = innerHeight;
  const m = Z.m;
  const top = hh / 2 - HUD_TOP / 2;
  const left = -hw / 2 + m;
  const right = hw / 2 - m;
  const bottom = -hh / 2 + Math.min(E.compact ? 22 : 26, HUD_BOTTOM / 2);

  // Brand
  E.star.position.set(left + Z.star / 2, top, 0);
  E.brand.position.set(left + Z.star + 10, top, 0);
  const bw = textWidth(E.brand, Z.brand * 6);
  placeHit(E.brandHit, left + (bw + Z.star + 10) / 2, top, bw + Z.star + 30, 44);

  const LABELS = E.labels;
  if (!E.compact) {
    const pillW = Z.lang * 4.2;
    E.langPill.position.set(right - pillW / 2, top, 0);
    E.lang.position.set(right - pillW / 2, top, 0);
    placeHit(E.langHit, right - pillW / 2, top, pillW + 10, 40);
    let x = right - pillW - 36;
    for (let i = E.items.length - 1; i >= 0; i--) {
      const { t, hit } = E.items[i];
      const w = textWidth(t, LABELS[i].length * Z.menu * 0.8);
      t.position.set(x, top, 0);
      placeHit(hit, x - w / 2, top, w + 24, 44);
      t.userData.w = w;
      x -= w + 36;
    }
    const rx = right - 4;
    E.rail.position.set(rx, 0, 0);
    E.nodes.forEach(({ node, num, name, hit }, i) => {
      const y = railY(i);
      node.position.set(rx, y, 0);
      num.position.set(rx - 14, y, 0);
      name.position.set(rx - 40, y, 0);
      placeHit(hit, rx - 26, y, 84, RAIL_STEP);
    });
    E.keys.position.set(right + 2, railY(SECTIONS.length - 1) - 36, 0);
  } else {
    const bw = Z.toggle * 1.6;
    const bt = Math.max(2, Z.toggle * 0.15);
    const gap = Z.toggle * 0.45;
    E.burger.position.set(right - bw / 2, top, 0);
    E.burgerBars.forEach((bar, i) => {
      bar.scale.set(menuOpen ? bw * 1.05 : bw, bt, 1);
      if (menuOpen) {
        bar.position.set(0, 0, 0);
        bar.rotation.z = i === 0 ? Math.PI / 4 : -Math.PI / 4;
        bar.visible = i !== 1;
      } else {
        bar.position.set(0, (1 - i) * gap, 0);
        bar.rotation.z = 0;
        bar.visible = true;
      }
    });
    placeHit(E.toggleHit, right - bw / 2, top, bw + 32, 48);

    // Drop-down menu panel under the toggle
    const pw = Math.min(hw - m * 2, 320);
    const rows = E.items.length;
    const row = Math.min(Z.item * 2.5, (hh - 160) / (rows + 2));
    const ph = 24 + row * rows + 104;
    const pTop = top - 28;
    const pRight = right;
    if (!E.menuPanel || E.menuPanel.userData.w !== pw || E.menuPanel.userData.h !== ph) {
      if (E.menuPanel) { hud.remove(E.menuPanel); E.menuPanel.geometry.dispose(); E.menuPanel.material.dispose(); }
      E.menuPanel = Panel(pw, ph, { hud: true, unit: 100, radius: 18, fill: 0.97 });
      E.menuPanel.userData.w = pw;
      E.menuPanel.userData.h = ph;
      hud.add(E.menuPanel);
    }
    E.menuPanel.visible = menuOpen;
    E.menuPanel.position.set(pRight - pw / 2, pTop - ph / 2, -0.01);
    E.items.forEach(({ t, hit }, i) => {
      const y = pTop - 24 - row * (i + 0.5);
      t.position.set(pRight - 26, y, 0);
      t.visible = hit.visible = menuOpen;
      placeHit(hit, pRight - pw / 2, y, pw, row);
      t.userData.w = textWidth(t, LABELS[i].length * Z.item * 0.8);
    });
    const yb = pTop - 24 - row * rows - 26;
    const pillW = Z.lang * 4.2;
    const pl = pRight - pw + 26 + pillW / 2;
    E.langPill.position.set(pl, yb, 0);
    E.lang.position.set(pl, yb, 0);
    placeHit(E.langHit, pl, yb, pillW + 16, 44);
    const yp = yb - 44;
    E.mPrivacy.position.set(pRight - 26, yp, 0);
    const mpw = textWidth(E.mPrivacy, 160);
    placeHit(E.mPrivacyHit, pRight - 26 - mpw / 2, yp, mpw + 20, 40);
    // Careers sits above it, at the right of the language and social row.
    E.mCareers.position.set(pRight - 26, yb, 0);
    const mcw = textWidth(E.mCareers, 70);
    placeHit(E.mCareersHit, pRight - 26 - mcw / 2, yb, mcw + 20, 40);
    E.mSocials.forEach(({ icon, hit }, i) => {
      const sx = pl + pillW / 2 + 30 + i * 40;
      icon.position.set(sx, yb, 0);
      placeHit(hit, sx, yb, 40, 44);
      icon.visible = hit.visible = menuOpen;
    });
    [E.langPill, E.lang, E.langHit, E.mPrivacy, E.mPrivacyHit, E.mCareers, E.mCareersHit].forEach((o) => { o.visible = menuOpen; });
  }

  E.dim.scale.set(hw, hh, 1);
  E.dim.position.set(0, 0, -0.015);
  E.dim.visible = E.compact && menuOpen;

  // Header/footer fades
  E.fadeTop.scale.set(hw, HUD_TOP * 1.15, 1);
  E.fadeTop.position.set(0, hh / 2 - HUD_TOP * 0.575, -0.02);
  E.fadeBottom.scale.set(hw, HUD_BOTTOM * 1.1, 1);
  E.fadeBottom.position.set(0, -hh / 2 + HUD_BOTTOM * 0.55, -0.02);

  // Footer
  E.copy.position.set(left, bottom, 0);
  const isz = Z.foot * 1.45;
  let x = right;
  if (E.privacy) {
    const pw = textWidth(E.privacy, 140);
    E.privacy.position.set(x, bottom, 0);
    placeHit(E.privacyHit, x - pw / 2, bottom, pw + 16, 36);
    x -= pw + 28;
    // Careers, where the line has room for it beside what else is on it: the
    // prompt in the middle, or the copyright when the prompt has its own line.
    // (It is also in the Contact section and, on narrow screens, in the menu.)
    const cw = textWidth(E.careers, 70);
    const blockLeft = x - cw - 28 - E.socials.length * (isz + 18);
    const keepClear = !E.compact || SHORT ? E.nextW / 2 : left + textWidth(E.copy, 190) + 24;
    E.careersOn = blockLeft > keepClear;
    E.careers.visible = E.careersHit.visible = E.careersOn;
    if (E.careersOn) {
      E.careers.position.set(x, bottom, 0);
      placeHit(E.careersHit, x - cw / 2, bottom, cw + 16, 36);
      x -= cw + 28;
    }
  }
  // Social icons, right to left, in reverse so they read in SOCIALS order.
  [...E.socials].reverse().forEach(({ icon, hit }) => {
    icon.position.set(x - isz / 2, bottom, 0);
    placeHit(hit, x - isz / 2, bottom, isz + 16, 44);
    x -= isz + 18;
  });
  // On narrow screens the prompt sits on its own line above the footer.
  E.nextY = bottom + (E.compact && !SHORT ? 26 : 0);
  updateHudActive();
}

function updateHudActive() {
  const E = hudEls;
  if (!E || current < 0) return;
  E.items.forEach(({ t }, i) => { t.color = i === current ? COL.mint : COL.muted; });
  const a = E.items[current].t;
  const w = a.userData.w ?? 50;
  E.barTarget = E.compact
    ? { x: a.position.x + 12, y: a.position.y, w: 6 }
    : { x: a.position.x - w / 2, y: a.position.y - 15, w };
  E.bar.visible = !E.compact || menuOpen;
}

// ---------------------------------------------------------------------------
// Camera: each section has a pose; sections taller than the screen scroll.
// ---------------------------------------------------------------------------
let current = 0;
let transition = null;
const base = { p: new V3(), q: new THREE.Quaternion() };
let scroll = 0;
let scrollTarget = 0;
let scrollVel = 0;

const camDist = () => innerHeight / (2 * fov2() * S);

function sectionMetrics(i) {
  const b = sections[SECTIONS[i]].userData.bounds;
  const H = b.top - b.bottom;
  const vis = innerHeight / S;
  const topU = HUD_TOP / S;
  const botU = HUD_BOTTOM / S;
  const usable = vis - topU - botU;
  if (H <= usable) return { max: 0, cy0: (b.top + b.bottom) / 2 + (topU - botU) / 2, cx: b.cx ?? 0 };
  return { max: H - usable, cy0: b.top + topU - vis / 2, cx: b.cx ?? 0 };
}

function poseFor(i, s = 0) {
  const g = sections[SECTIONS[i]];
  const mt = sectionMetrics(i);
  const p = g.localToWorld(new V3(mt.cx, mt.cy0 - s, camDist()));
  return { p, q: g.quaternion.clone() };
}

function go(i, opts = {}) {
  if (i < 0 || i >= SECTIONS.length) return;
  if (i === current && !transition && !opts.instant) { setMenu(false); return; }
  const prev = current;
  current = i;
  if (!opts.keepScroll) {
    scroll = scrollTarget = opts.end ? sectionMetrics(i).max : 0;
  }
  scrollVel = 0;
  const to = poseFor(i, scroll);
  if (opts.instant) {
    base.p.copy(to.p); base.q.copy(to.q); transition = null;
    railPos = i;
    settle(SECTIONS[i]);
  } else {
    const now = performance.now();
    const from = { p: base.p.clone(), q: base.q.clone() };
    // Cubic Bezier flight: climb out towards the target, swing wide, then glide
    // in along the destination's line of sight.
    const D = from.p.distanceTo(to.p);
    // Short hops are quick; flying the length of the site takes a little longer.
    const dur = reduceMotion ? 300 : prev < 0 ? 2200 : clamp(900 + D * 9, 1100, 1700);
    const UP = new V3(0, 1, 0);
    const c1 = from.p.clone().lerp(to.p, 0.25).addScaledVector(UP, D * 0.22)
      .addScaledVector(new V3(0, 0, 1).applyQuaternion(from.q), D * 0.08);
    const c2 = to.p.clone().addScaledVector(new V3(0, 0, 1).applyQuaternion(to.q), D * 0.45).addScaledVector(UP, D * 0.1);
    transition = { from, to, c1, c2, t0: now, dur, rail0: prev < 0 ? i : railPos };
    if (reduceMotion) {
      settle(SECTIONS[i]);
    } else {
      if (prev >= 0 && prev !== i) choreograph(SECTIONS[prev], 'exit', now);
      choreograph(SECTIONS[i], 'enter', now + dur * 0.35);
    }
  }
  if (hudEls?.compact && menuOpen) setMenu(false); else updateHudActive();
  // Each section visited is a step in the browser's history, so Back returns to it.
  if (!opts.fromHistory) {
    const url = i ? `#${SECTIONS[i]}` : location.pathname + location.search;
    if (prev >= 0 && prev !== i) history.pushState(null, '', url); else history.replaceState(null, '', url);
  }
}

window.addEventListener('popstate', () => {
  if (!booted || document.body.classList.contains('fallback')) return;
  const i = Math.max(0, SECTIONS.indexOf(location.hash.slice(1)));
  if (i !== current) go(i, { fromHistory: true });
});

/** What the bottom prompt offers right now. */
function nextState() {
  const max = sectionMetrics(current).max;
  if (max > 0.05 && scrollTarget < max - 0.05) return 'more';
  return current < SECTIONS.length - 1 ? 'next' : 'top';
}
function onNext() {
  if (current < 0) return;
  const st = nextState();
  if (st === 'more') {
    // About a screenful further down.
    scrollTarget = Math.min(sectionMetrics(current).max, scrollTarget + ((innerHeight - HUD_TOP - HUD_BOTTOM) * 0.8) / S);
    scrollVel = 0;
  } else if (st === 'next') go(current + 1);
  else go(0);
}

const ease = (k) => (k < 0.5 ? 8 * k * k * k * k : 1 - Math.pow(-2 * k + 2, 4) / 2); // in-out quart

const _m4 = new THREE.Matrix4();
const _bp = new V3();
const _bt = new V3();
const _look = new THREE.Quaternion();
function bezier(out, a, b, c, d, t) {
  const u = 1 - t;
  return out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t)
    .addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
}
function bezierTangent(out, a, b, c, d, t) {
  const u = 1 - t;
  return out.set(0, 0, 0).addScaledVector(a, -3 * u * u).addScaledVector(b, 3 * u * u - 6 * u * t)
    .addScaledVector(c, 6 * u * t - 3 * t * t).addScaledVector(d, 3 * t * t);
}

// ---------------------------------------------------------------------------
// Input: mouse hover/click, touch drag-to-scroll + swipe between sections,
// wheel, keyboard and the accessible HTML links.
// ---------------------------------------------------------------------------
const pointer = new THREE.Vector2(9, 9);
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
const raycaster = new THREE.Raycaster();
let hovered = null;
let down = null;
let drag = null;
const SWIPE_PX = 70;

function activeHits() {
  return hits.filter((e) => (e.owner === 'hud' || (e.owner === SECTIONS[current] && !transition
    && !sections[SECTIONS[current]].userData.animating && !(menuOpen && hudEls?.compact)))
    && (!e.enabled || e.enabled()));
}
const pickPoint = new V3();
function pick(ndc) {
  raycaster.setFromCamera(ndc, camera);
  const list = activeHits();
  const res = raycaster.intersectObjects(list.map((e) => e.mesh), false);
  if (!res.length) return null;
  const hit = res.find((r) => list.find((e) => e.mesh === r.object)?.owner === 'hud') || res[0];
  pickPoint.copy(hit.point);
  return list.find((e) => e.mesh === hit.object) || null;
}
const toNdc = (e) => new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
const rubber = (raw, max) => (raw < 0 ? raw * 0.35 : raw > max ? max + (raw - max) * 0.35 : raw);

canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, type: e.pointerType };
  if (e.pointerType !== 'mouse') {
    drag = { y0: e.clientY, s0: scrollTarget, lastY: e.clientY, lastT: performance.now(), v: 0, moved: false };
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    pointer.copy(toNdc(e));
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / innerHeight) * 2 - 1;
    return;
  }
  if (!drag || transition) return;
  const dy = e.clientY - drag.y0;
  if (Math.abs(dy) > 8) drag.moved = true;
  if (!drag.moved) return;
  const max = sectionMetrics(current).max;
  scrollTarget = rubber(drag.s0 - dy / S, max);
  scroll = scrollTarget;
  const now = performance.now();
  const dt = (now - drag.lastT) / 1000;
  if (dt > 0) drag.v = 0.7 * drag.v + 0.3 * (-(e.clientY - drag.lastY) / S / dt);
  drag.lastY = e.clientY;
  drag.lastT = now;
});
canvas.addEventListener('pointerleave', () => pointer.set(9, 9));
canvas.addEventListener('pointercancel', () => { drag = null; down = null; });
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x;
  const dy = e.clientY - down.y;
  const isTouch = down.type !== 'mouse';
  down = null;
  if (isTouch && drag?.moved) {
    const max = sectionMetrics(current).max;
    const raw = drag.s0 - dy / S;
    const drag0 = drag.s0;
    const v = drag.v;
    drag = null;
    if (transition) return;
    // Change section only when the swipe *started* at that edge, like native
    // scroll views: one swipe reaches the end, the next one moves on.
    const startTop = drag0 <= 0.01;
    const startEnd = drag0 >= max - 0.01;
    if (startTop && raw < 0 && -raw * S > SWIPE_PX) go(current - 1, { end: true });
    else if (startEnd && raw > max && (raw - max) * S > SWIPE_PX) go(current + 1);
    else scrollVel = clamp(v, -60, 60);
    return;
  }
  drag = null;
  if (Math.hypot(dx, dy) < 12) {
    const hit = pick(toNdc(e));
    if (hit?.onClick) hit.onClick();
    else if (menuOpen) setMenu(false);
  }
  if (isTouch) pointer.set(9, 9);
});

let wheelAcc = 0;
let wheelLock = 0;
let lastWheelScroll = 0;
window.addEventListener('wheel', (e) => {
  if (document.body.classList.contains('fallback')) return;
  e.preventDefault();
  const now = performance.now();
  if (transition || now < wheelLock) return;
  const dir = Math.sign(e.deltaY);
  const max = sectionMetrics(current).max;
  if (max > 0 && dir !== 0) {
    const atEdge = dir > 0 ? scrollTarget >= max - 0.01 : scrollTarget <= 0.01;
    if (!atEdge) {
      scrollTarget = clamp(scrollTarget + e.deltaY / S, 0, max);
      scrollVel = 0;
      lastWheelScroll = now;
      wheelAcc = 0;
      return;
    }
    if (now - lastWheelScroll < 450) return; // pause at the edge before leaving the section
  }
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 40) {
    go(current + Math.sign(wheelAcc), { end: wheelAcc < 0 });
    wheelAcc = 0;
    wheelLock = now + 500;
  }
}, { passive: false });

function scrollOrGo(dir) {
  const max = sectionMetrics(current).max;
  const atEdge = dir > 0 ? scrollTarget >= max - 0.01 : scrollTarget <= 0.01;
  if (max > 0 && !atEdge) scrollTarget = clamp(scrollTarget + (dir * 120) / S, 0, max);
  else go(current + dir, { end: dir < 0 });
}
window.addEventListener('keydown', (e) => {
  if (document.body.classList.contains('fallback') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); scrollOrGo(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); scrollOrGo(-1); }
  else if (['PageDown', ' '].includes(e.key)) { e.preventDefault(); go(current + 1); }
  else if (e.key === 'PageUp') { e.preventDefault(); go(current - 1); }
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(SECTIONS.length - 1);
  else if (e.key === 'ArrowRight') go(current + 1);
  else if (e.key === 'ArrowLeft') go(current - 1);
  else if (/^[1-9]$/.test(e.key) && Number(e.key) <= SECTIONS.length) go(Number(e.key) - 1);
  else if (e.key === 'Escape') setMenu(false);
});

// Accessible HTML nav links drive the 3D camera too
document.querySelectorAll('[data-go]').forEach((a) => {
  a.addEventListener('click', (e) => {
    if (document.body.classList.contains('fallback')) return;
    e.preventDefault();
    go(Number(a.dataset.go));
  });
  a.addEventListener('focus', () => { if (!document.body.classList.contains('fallback')) go(Number(a.dataset.go)); });
});

// ---------------------------------------------------------------------------
// Resize / layout
// ---------------------------------------------------------------------------
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const m = chooseMode();
  S = scaleFor(m);
  // Short screens (phones in landscape) get slimmer header/footer bands.
  const short = innerHeight < 500;
  HUD_TOP = short ? 52 : HUD_SZ[m].top;
  HUD_BOTTOM = short ? 40 : HUD_SZ[m].bottom;
  if (m !== mode || short !== SHORT) {
    mode = m;
    SHORT = short;
    buildSections(m);
    buildHud(m);
  } else {
    layoutHud();
  }
  if (booted && !transition && current >= 0) {
    scroll = scrollTarget = clamp(scrollTarget, 0, sectionMetrics(current).max);
    go(current, { instant: true, keepScroll: true });
  }
}

// Switching language rebuilds the 3D text in place; the camera stays where it is.
onLangChange(() => {
  buildSections(mode);
  buildHud(mode);
  if (!transition && current >= 0) {
    scroll = scrollTarget = clamp(scrollTarget, 0, sectionMetrics(current).max);
    go(current, { instant: true, keepScroll: true });
  }
});

let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 120); });
resize();

// Start pose: far back, waiting for fonts
const startIdx = Math.max(0, SECTIONS.indexOf(location.hash.slice(1)));
{
  const p = poseFor(0);
  base.p.copy(p.p).add(new V3(0, 5, 30));
  base.q.copy(p.q);
}

function markReady() {
  if (booted) return;
  booted = true;
  window.__ncReady = true;
  document.body.classList.remove('boot', 'fallback');
  current = -1;
  go(startIdx);
}

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const _fwd = new V3();
const _local = new V3();
let flightSpeed = 0; // 0..1, peaks mid-flight
let bank = 0;
let prevYaw = null;
let pitch = 0;
let prevScroll = 0;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  uTime.value += reduceMotion ? dt * 0.15 : dt;
  const t = uTime.value;

  flightSpeed = 0;
  if (transition) {
    let k = (performance.now() - transition.t0) / transition.dur;
    if (k >= 1) k = 1;
    const e = ease(k);
    const { from, to, c1, c2 } = transition;
    railPos = transition.rail0 + (current - transition.rail0) * e;
    base.q.slerpQuaternions(from.q, to.q, e);
    if (reduceMotion) {
      base.p.lerpVectors(from.p, to.p, e);
    } else {
      bezier(base.p, from.p, c1, c2, to.p, e);
      // Look ahead: mid-flight the camera turns towards where it is heading.
      bezierTangent(_bt, from.p, c1, c2, to.p, e);
      if (_bt.lengthSq() > 1e-6) {
        _bt.normalize();
        _fwd.set(0, 0, -1).applyQuaternion(base.q);
        const w = 0.55 * Math.pow(Math.sin(Math.PI * k), 2) * clamp(_bt.dot(_fwd), 0, 1);
        _m4.lookAt(base.p, _bp.copy(base.p).add(_bt), camera.up);
        _look.setFromRotationMatrix(_m4);
        base.q.slerp(_look, w);
      }
      flightSpeed = Math.pow(Math.sin(Math.PI * k), 2);
    }
    if (k === 1) transition = null;
  } else if (current >= 0) {
    // In-section scrolling with momentum and a soft spring at the edges
    const max = sectionMetrics(current).max;
    if (!drag?.moved) {
      if (Math.abs(scrollVel) > 0.01) {
        scrollTarget += scrollVel * dt;
        scrollVel *= Math.pow(0.03, dt);
      }
      const c = clamp(scrollTarget, 0, max);
      if (c !== scrollTarget) { scrollTarget += (c - scrollTarget) * 0.2; scrollVel *= 0.5; }
    }
    scroll += (scrollTarget - scroll) * (drag?.moved ? 1 : 0.2);
    const p = poseFor(current, scroll);
    base.p.copy(p.p);
    base.q.copy(p.q);
    // Scrolling through a long section moves the rail marker part of the way to the next node.
    const along = Math.min(SECTIONS.length - 1, current + (max > 0 ? clamp(scroll / max, 0, 1) * 0.4 : 0));
    railPos += (along - railPos) * 0.2;
  }

  // Parallax (mouse only), banking into turns, pitch with scroll speed, idle drift
  if (!reduceMotion) {
    mouse.x += (mouse.tx - mouse.x) * 0.05;
    mouse.y += (mouse.ty - mouse.y) * 0.05;
    _fwd.set(0, 0, -1).applyQuaternion(base.q);
    const yaw = Math.atan2(_fwd.x, -_fwd.z);
    if (prevYaw !== null && dt > 0) {
      let dy = yaw - prevYaw;
      if (dy > Math.PI) dy -= Math.PI * 2;
      if (dy < -Math.PI) dy += Math.PI * 2;
      const target = clamp((dy / dt) * 0.35, -0.32, 0.32);
      bank += (target - bank) * Math.min(1, dt * 3);
    }
    prevYaw = yaw;
    const scrollSpeed = dt > 0 ? (scroll - prevScroll) / dt : 0;
    const pitchTarget = transition ? 0 : clamp(-scrollSpeed * 0.01, -0.07, 0.07);
    pitch += (pitchTarget - pitch) * Math.min(1, dt * 6);
  }
  prevScroll = scroll;
  const right = new V3(1, 0, 0).applyQuaternion(base.q);
  const upV = new V3(0, 1, 0).applyQuaternion(base.q);
  // Orbit parallax: the camera swings around the content's centre (it moves
  // sideways and turns back to face it), so the layout stays put while layers at
  // different depths shift against each other.
  const idle = reduceMotion ? 0 : 1 - flightSpeed;
  const D = camDist();
  const ox = mouse.x * 1.1 + Math.sin(t * 0.31) * 0.25 * idle;
  const oy = -mouse.y * 0.7 + Math.cos(t * 0.23) * 0.15 * idle;
  camera.position.copy(base.p).addScaledVector(right, ox).addScaledVector(upV, oy);
  tmpE.set(-Math.atan(oy / D) + pitch, Math.atan(ox / D) - mouse.x * 0.012, bank);
  camera.quaternion.copy(base.q).multiply(tmpQ.setFromEuler(tmpE));

  // Widen the field of view a little mid-flight for a sense of speed.
  const fov = BASE_FOV + 14 * flightSpeed;
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  // Keep the HUD the same size on screen whatever the current FOV is.
  hud.scale.setScalar(hudUnitsPerPx() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / fov2());

  updateChoreography(performance.now());

  bg.position.copy(base.p);
  stars.rotation.y = t * 0.01;
  updateConstellations(t);
  keyLight.position.copy(base.p).add(new V3(6, 4, -6));
  fillLight.position.copy(base.p).add(new V3(-5, -3, -8));

  // Section visibility by distance to their camera pose
  SECTIONS.forEach((name, i) => {
    const g = sections[name];
    const d = base.p.distanceTo(poseFor(i, i === current ? scroll : 0).p);
    const a = 1 - smooth(d, 3, 26);
    if (Math.abs(a - g.userData.alpha) > 0.003) {
      g.userData.alpha = a;
      setOpacity(g, a);
    }
  });

  if (crystal) {
    const C = crystal.userData;
    // A burst of spin when the home section assembles, easing back to idle.
    C.spin += dt * C.boost * 9;
    C.boost *= Math.pow(0.25, dt);
    C.core.rotation.y = t * 0.4 + C.spin;
    C.core.rotation.x = Math.sin(t * 0.3) * 0.3;
    C.w.rotation.copy(C.core.rotation);
    C.ring1.rotation.z = t * 0.2 - C.spin * 0.6;
    C.ring2.rotation.z = -t * 0.12 + C.spin * 0.4;
    C.ring1.rotation.y = Math.sin(t * 0.5) * 0.15;
    const bob = Math.sin(t * 1.2) * 0.08;
    for (const o of [C.core, C.w, C.ring1, C.ring2]) o.position.y = bob;
  }
  // Miniatures animate only where they can be seen, and not at all for reduced motion.
  if (!reduceMotion) {
    for (const ic of icons) if (sections[ic.userData.owner].userData.alpha > 0.01) ic.userData.tick(dt);
  }

  // Hover (mouse)
  const h = pointer.x < 2 ? pick(pointer) : null;
  if (h !== hovered) {
    if (hovered) hovered.t = 0;
    hovered = h;
    if (hovered) hovered.t = 1;
    canvas.style.cursor = hovered?.onClick ? 'pointer' : 'default';
    setCursorHover(!!hovered?.onClick);
  }
  for (const e of hits) {
    const prev = e.h;
    e.h += (e.t - e.h) * 0.15;
    if (Math.abs(e.h - prev) > 0.0005 || e.forceApply) e.apply?.(e.h);
    // Holographic tilt towards the cursor, with a glare at the pointer.
    const tl = e.tilt;
    if (!tl) continue;
    let rx = 0;
    let ry = 0;
    if (e === hovered && !reduceMotion) {
      tl.panel.worldToLocal(_local.copy(pickPoint));
      const u = clamp(_local.x / (tl.w / 2), -1, 1);
      const v = clamp(_local.y / (tl.h / 2), -1, 1);
      ry = u * tl.max;
      rx = -v * tl.max * 0.8;
      tl.panel.material.uniforms.uGlare.value.set(u * 0.5 + 0.5, v * 0.5 + 0.5);
    }
    const k = Math.min(1, dt * 9);
    if (Math.abs(tl.obj.rotation.x - rx) + Math.abs(tl.obj.rotation.y - ry) > 1e-4) {
      tl.obj.rotation.x += (rx - tl.obj.rotation.x) * k;
      tl.obj.rotation.y += (ry - tl.obj.rotation.y) * k;
    }
  }

  if (hudEls) {
    const E = hudEls;
    if (E.barTarget) {
      E.bar.position.x += (E.barTarget.x - E.bar.position.x) * 0.15;
      E.bar.position.y += (E.barTarget.y - E.bar.position.y) * 0.15;
      E.bar.scale.x += (E.barTarget.w - E.bar.scale.x) * 0.15;
    }
    E.star.rotation.z += dt * 0.3;
    if (E.nodes) {
      E.marker.position.set(E.rail.position.x, railY(railPos), 0);
      for (let i = 0; i < E.nodes.length; i++) {
        const { node, num, name, entry } = E.nodes[i];
        const active = i === current;
        const lit = active || entry.h > 0.5;
        name.fillOpacity += ((active ? 1 : entry.h) - name.fillOpacity) * 0.2;
        num.color = active ? COL.mint : lit ? COL.text : COL.muted;
        node.material.color.set(lit ? COL.mint : COL.muted);
      }
    }
    // Bottom prompt: hidden while flying, otherwise says and does the next step.
    const on = current >= 0 && !transition && !menuOpen;
    if (on) {
      const st = nextState();
      const label = st === 'next' ? E.nextLabels.next[current + 1] : E.nextLabels[st];
      if (E.next.text !== label) E.next.text = label;
      E.nextDir = st === 'top' ? -1 : 1;
    }
    E.nextOn = on;
    E.next.fillOpacity += ((on ? 0.85 : 0) - E.next.fillOpacity) * 0.12;
    E.nextArrow.material.opacity = E.next.fillOpacity;
    const dir = E.nextDir ?? 1;
    const nw = textWidth(E.next, 120);
    E.next.position.set(-10, E.nextY, 0);
    // The chevron points the way and nudges in that direction.
    E.nextArrow.scale.y = dir;
    E.nextArrow.position.set(nw / 2 + 8, E.nextY - (reduceMotion ? 0 : dir * (1 + Math.sin(t * 3) * 2)), 0);
    placeHit(E.nextHit, 0, E.nextY, nw + 64, 40);
  }

  renderer.render(scene, camera);
}

function setOpacity(root, a) {
  root.traverse((o) => {
    if (o instanceof Text) {
      const u = o.userData;
      if (u.bf === undefined) { u.bf = o.fillOpacity ?? 1; u.bo = o.outlineOpacity ?? 0; }
      o.fillOpacity = u.bf * a;
      o.outlineOpacity = u.bo * a;
      o.visible = a > 0.01;
      return;
    }
    const m = o.material;
    if (!m || m === hitMaterial) return;
    if (m.uniforms?.uOpacity) m.uniforms.uOpacity.value = a;
    else {
      if (m.userData.bo === undefined) m.userData.bo = m.opacity;
      m.opacity = m.userData.bo * a;
    }
    o.visible = a > 0.01;
  });
}

frame();
