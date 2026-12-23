// Rendu three.js. Les vues 2D et 3D montrent exactement la même partie.
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PLATE, BOWLS, REST, GONE, bowlY, rnd } from './sim.js';
import { SCALES } from './config.js';
import { iceSize } from './kitchen.js';

const small = Math.min(innerWidth, innerHeight) < 500;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX = Math.ceil(Math.max(...SCALES.map((s) => s.dots)) * 1.25); // avec les intrus
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FOV = 26, PUFFS = 260;

const lathe = (points, segments = 96) => new T.LatheGeometry(points.map((q) => new T.Vector2(q[0], q[1])), segments);
const smooth = (points, n = 70) => new T.SplineCurve(points.map((q) => new T.Vector2(q[0], q[1]))).getPoints(n).map((q) => [Math.max(0, q.x), q.y]);
const glaze = (color, options = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12, side: T.DoubleSide, ...options });
const metal = (color) => new T.MeshStandardMaterial({ color, metalness: 1, roughness: 0.22 });

// Chaque grain est une instance : position + graine aléatoire (rotation, taille, teinte).
const GRAIN_VERTEX = `attribute vec4 iP;varying vec3 vC;uniform float uG;
float bit(float w,float b){return mod(floor(floor(w)/b),2.);}
mat3 gR(vec4 p){p.w=fract(p.w);float a=p.w*63.+(p.x+p.z)*1.1/uG,b=p.w*41.+p.y*1.7/uG;float c=cos(a),s=sin(a),d=cos(b),e=sin(b);return mat3(c,0.,-s,0.,1.,0.,s,0.,c)*mat3(1.,0.,0.,0.,d,e,0.,-e,d);}
`;

export class View {
  constructor(canvas) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const R = this.renderer;
    R.shadowMap.enabled = true;
    R.shadowMap.type = T.PCFShadowMap;
    R.toneMapping = T.NeutralToneMapping;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.scene = new T.Scene();
    this.scene.background = new T.Color('#e9a92f');
    const pmrem = new T.PMREMGenerator(R);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    this.camera = new T.PerspectiveCamera(FOV, 1, 1, 400);
    this.sun = new T.DirectionalLight('#fff1d6', 2.9);
    this.sun.position.set(-17, 27, -13);
    this.sun.target.position.set(0, 1, 4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(small ? 1536 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -19, right: 19, top: 20, bottom: -20, near: 1, far: 70 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun, this.sun.target, new T.HemisphereLight('#fff6e6', '#c9731f', 0.55));

    this.pairs = []; // matériaux 3D et 2D de chaque objet
    this.flat = false;
    this.flatness = 0; // transition de caméra
    this.shake = 0;
    this.zoom = 1; // 0 : au ras des grains, 1 : vue de jeu
    this.margins = { top: 90, bottom: 220 };
    this.uniforms = { uFlat: { value: 0 }, uG: { value: 1 } };
    this.decor = new T.Group();
    this.scene.add(this.decor);
    this.seed = new Float32Array(MAX).map(() => Math.random());
    this.buildGrains();
    this.buildTools();
    this.buildPuffs();
    this.ray = new T.Raycaster();
    this.resize();
  }

  // Un objet avec son matériau 3D et sa couleur unie pour la 2D.
  mesh(geometry, material, flat, parent = this.decor, options = {}) {
    const m = new T.Mesh(geometry, material);
    m.castShadow = options.cast ?? true;
    m.receiveShadow = true;
    const plain = new T.MeshBasicMaterial({ color: flat, side: material.side, transparent: material.transparent, opacity: options.flatOpacity ?? material.opacity, depthWrite: material.depthWrite });
    this.pairs.push({ m, solid: material, plain });
    if (this.flat) m.material = plain;
    parent.add(m);
    return m;
  }

  // --- décor d'une échelle
  setScale(scale) {
    const old = new Set(this.decor.children);
    this.pairs = this.pairs.filter((p) => {
      if (!old.has(p.m)) return true;
      p.m.geometry.dispose(); p.solid.map?.dispose(); p.solid.dispose(); p.plain.dispose();
      return false;
    });
    this.decor.clear();
    const { cloth, stripe, plate, plateFlat } = scale.theme, g = scale.grain;
    this.uniforms.uG.value = g;
    this.scene.background.set(cloth);

    const table = this.mesh(new T.PlaneGeometry(240, 240), new T.MeshStandardMaterial({ map: this.clothTexture(cloth, stripe, 36 / g, scale.theme.tiles), roughness: 0.95 }), cloth, this.decor, { cast: false });
    table.rotation.x = -Math.PI / 2;

    const profile = [];
    for (let r = 0; r <= 9; r += 0.25) profile.push([r, (r > 7.6 ? 0.42 * ((r - 7.6) / 1.4) ** 2 : 0) - 0.03]);
    this.mesh(lathe([...profile, [9.14, 0.42], [9.16, 0.3], [9.02, 0.12], [7.4, -0.5], [5.4, -0.75], [5.2, -4.3], [4.7, -4.3], [0, -4.3]], 128), glaze(plate), plateFlat).position.set(PLATE.x, PLATE.y, PLATE.z);
    const line = this.mesh(new T.TorusGeometry(8.35, 0.05, 8, 128), glaze('#e8f4e6'), '#dcebe4', this.decor, { cast: false });
    line.position.set(PLATE.x, PLATE.y + 0.13, PLATE.z);
    line.rotation.x = Math.PI / 2;
    line.scale.z = 0.5;

    const bowl = [];
    for (let r = 0; r <= 4.1; r += 0.2) bowl.push([r, bowlY(r) - 0.04]);
    const outer = [[4.14, 3.06], [4.24, 3.08], [4.3, 2.98], [4.1, 2.3], [3.3, 1], [2.3, 0.3], [2.2, 0], [0, 0]];
    BOWLS.forEach((b, i) => this.mesh(lathe([...bowl, ...outer]), glaze(i ? '#d8402f' : '#f7ecd8'), i ? '#e2574a' : '#fff3dd').position.set(b.x, 0, b.z));

    this.props(scale);
  }

  // Les objets gardent leur taille réelle : plus les grains sont gros, plus le décor paraît immense.
  props(scale) {
    if (scale.id === 'cuisine') { this.kitchen(scale); return; }
    const s = 0.74 * scale.grain, put = (m, x, z, y = 0, k = s) => { m.position.set(x, y, z); m.scale.setScalar(k); };
    const back = -13 - (scale.grain - 1) * 3.4;
    put(this.mesh(lathe(smooth([[0, 0], [2.1, 0], [2.35, 0.4], [2.2, 2.4], [1.75, 5], [1.6, 5.6]])), glaze('#fdf6ea'), '#ffffff'), -5.8, back);
    put(this.mesh(lathe(smooth([[1.72, 5.5], [1.76, 6.1], [1.6, 6.9], [1, 7.5], [0, 7.7]])), metal('#d9dde0'), '#c8ced2'), -5.8, back);
    const mill = [[0, 0], [2.1, 0], [2.15, 0.6], [1.5, 1.6], [1.25, 3.6], [1.75, 5.4], [1.85, 6.2], [1.2, 6.9], [1.3, 7.3], [1.75, 8.2], [1.5, 9.2], [0.6, 9.8], [0, 9.85]];
    put(this.mesh(lathe(smooth(mill, 110)), glaze('#5b2a17', { roughness: 0.4 }), '#5b2a17'), scale.id === 'table' ? 6.6 : 4.6, back - 0.4);
    if (scale.id !== 'table') return;
    put(this.mesh(new T.SphereGeometry(0.32, 24, 16), metal('#e2b64d'), '#e2b64d'), 6.6, back - 0.4, 7.5, 1);
    // Coquetier et œuf : c'est pour lui que l'on trie.
    put(this.mesh(lathe(smooth([[0, 0], [1.5, 0], [1.3, 0.3], [0.5, 1], [0.6, 1.6], [1.5, 2.6], [1.7, 3.6]])), glaze('#2f5fb0'), '#6a8fd0'), 0.9, back + 0.4, 0, 0.9);
    const egg = this.mesh(new T.SphereGeometry(1.55, 40, 28), glaze('#f3d3ae', { roughness: 0.55, clearcoat: 0.15 }), '#f8e0c2');
    egg.position.set(0.9, 3.5, back + 0.4);
    egg.scale.set(0.9, 1.2, 0.9);
  }

  // La caméra a reculé : la salière et le moulin sont petits à côté des casseroles.
  kitchen(scale) {
    const back = -13.6, add = (points, material, flat, x, z, k = 1, y = 0) => {
      const m = this.mesh(lathe(points), material, flat);
      m.position.set(x, y, z);
      m.scale.setScalar(k);
      return m;
    };
    const copper = metal('#d98a5b');
    copper.side = T.DoubleSide;
    add([[0, 0], [2.7, 0], [2.95, 0.25], [3, 3.6], [3.15, 3.7], [2.9, 3.6], [2.8, 0.4], [0, 0.35]], copper, '#d9935f', 1.4, back);
    const handle = this.mesh(new T.CapsuleGeometry(0.24, 4.2, 6, 16), glaze('#2b2b33'), '#34343d');
    handle.position.set(5.9, 3.2, back + 0.5);
    handle.rotation.set(0, -0.12, Math.PI / 2 - 0.1);
    for (let k = 0; k < 4; k++) add([[0, 0], [1.3, 0], [2.4, 0.42], [2.5, 0.5], [2.3, 0.5], [1.2, 0.16], [0, 0.16]], glaze(k % 2 ? '#f3c93f' : '#fdf6ea'), k % 2 ? '#f3c93f' : '#ffffff', -8.2, back + 0.6, 0.95, k * 0.34);
    const s = 0.74 * scale.props;
    add(smooth([[0, 0], [2.1, 0], [2.35, 0.4], [2.2, 2.4], [1.75, 5], [1.6, 5.6]]), glaze('#fdf6ea'), '#ffffff', -4.3, back + 1.2, s);
    add(smooth([[1.72, 5.5], [1.76, 6.1], [1.6, 6.9], [1, 7.5], [0, 7.7]]), metal('#d9dde0'), '#c8ced2', -4.3, back + 1.2, s);
    add(smooth([[0, 0], [2.1, 0], [2.15, 0.6], [1.5, 1.6], [1.25, 3.6], [1.75, 5.4], [1.85, 6.2], [1.2, 6.9], [1.3, 7.3], [1.75, 8.2], [1.5, 9.2], [0.6, 9.8], [0, 9.85]], 110), glaze('#5b2a17'), '#5b2a17', -2.6, back + 0.4, s);
  }

  clothTexture(color, stripe, repeat, tiles = false) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 256, 256);
    g.fillStyle = stripe;
    if (tiles) { // carrelage : joints clairs
      g.globalAlpha = 0.8;
      for (const p of [0, 128]) { g.fillRect(p, 0, 5, 256); g.fillRect(0, p, 256, 5); }
      g.globalAlpha = 0.16; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
    } else {
      g.globalAlpha = 0.34;
      g.fillRect(0, 0, 128, 256); g.fillRect(0, 0, 256, 128);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 256; i += 2) {
      g.fillStyle = `rgba(60,30,0,${rnd(0.02, 0.07)})`; g.fillRect(i, 0, 1, 256);
      g.fillStyle = `rgba(255,248,230,${rnd(0.02, 0.08)})`; g.fillRect(0, i, 256, 1);
    }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  // --- grains
  buildGrains() {
    const flake = new T.IcosahedronGeometry(0.105, 0), p = flake.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i++) { // éclats irréguliers, sommets partagés déplacés ensemble
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
      if (!seen.has(key)) seen.set(key, [rnd(0.7, 1.3), rnd(0.6, 1.2), rnd(0.7, 1.35)]);
      const k = seen.get(key);
      p.setXYZ(i, p.getX(i) * k[0], p.getY(i) * k[1], p.getZ(i) * k[2]);
    }
    flake.computeVertexNormals();
    const pepper = 'vC=sd<.8?mix(vec3(.018,.012,.01),vec3(.07,.038,.022),sd*1.2):mix(vec3(.1,.055,.03),vec3(.26,.16,.09),(sd-.8)*5.);';
    const salt = 'vC=mix(vec3(.86,.88,.9),vec3(1.),sd);';
    this.grains = [
      this.grainMesh(flake, pepper, '#8a8078', 30, 'vec3(.62,.66,.72)', '.12'),
      this.grainMesh(new T.BoxGeometry(0.165, 0.165, 0.165), salt, '#ffffff', 90, 'vec3(.72,.73,.76)', 'vec3(.33,.32,.31)'),
      this.grainMesh(new T.SphereGeometry(0.13, 8, 6).scale(1, 0.85, 2.3), 'vC=mix(vec3(.80,.56,.22),vec3(.95,.74,.36),sd);', '#fff2cc', 40, 'vec3(.8,.78,.72)', '.2'),
      // Sucre : presque du sel, à peine plus crème. Limaille : presque du poivre, mais grise et brillante.
      this.grainMesh(new T.BoxGeometry(0.15, 0.17, 0.2), 'vC=mix(vec3(.93,.80,.62),vec3(1.,.90,.74),sd);', '#ffffff', 140, 'vec3(.72,.73,.76)', 'vec3(.33,.31,.27)'),
      this.grainMesh(new T.OctahedronGeometry(0.11, 0).scale(0.75, 0.6, 1.7), 'vC=mix(vec3(.10,.13,.17),vec3(.24,.29,.35),sd);', '#dfefff', 110, 'vec3(.9,.95,1.05)', '.18'),
    ];
  }

  grainMesh(base, color, specular, shininess, light, ambient) {
    const g = new T.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('normal', base.attributes.normal);
    const data = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    data.setUsage(T.DynamicDrawUsage);
    g.setAttribute('iP', data);
    const size = 'position*uG*(.82+.42*fract(fract(iP.w)*57.7))*(1.+.95*bit(iP.w,4.)+.75*bit(iP.w,8.))';
    // Grains gras : ambrés. Grains humides : sombres et bleutés.
    const stain = 'if(bit(iP.w,1.)>.5)vC=vC*vec3(1.,.66,.12)+vec3(.13,.07,0.);if(bit(iP.w,2.)>.5)vC=vC*vec3(.36,.56,.8)+vec3(0.,.02,.06);if(bit(iP.w,8.)>.5)vC=mix(vec3(.42,.13,.01),vec3(.75,.30,.03),sd);';
    const m = new T.MeshPhongMaterial({ specular, shininess });
    m.customProgramCacheKey = () => color;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = GRAIN_VERTEX + s.vertexShader
        .replace('#include <beginnormal_vertex>', 'mat3 gm=gR(iP);vec3 objectNormal=gm*normal;')
        .replace('#include <begin_vertex>', `float sd=fract(fract(iP.w)*917.3);vec3 transformed=gm*${size}+iP.xyz;${color}${stain}`);
      s.fragmentShader = 'varying vec3 vC;uniform float uFlat;\n' + s.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb*=vC;')
        .replace('#include <opaque_fragment>', `outgoingLight=outgoingLight*${light}+vC*${ambient};\n#include <opaque_fragment>`)
        .replace('#include <dithering_fragment>', 'if(uFlat>.5)gl_FragColor=linearToOutputTexel(vec4(vC,1.));');
    };
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = GRAIN_VERTEX + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=gR(iP)*${size}+iP.xyz;`);
    };
    const mesh = new T.Mesh(g, m);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return { mesh, g, data };
  }

  uploadGrains(sim) {
    const out = this.grains.map((g) => g.data.array), n = [0, 0, 0, 0, 0], { s, t, f, x, y, z, c, l } = sim;
    for (let i = 0; i < sim.N; i++) {
      if (s[i] === GONE) continue;
      if (s[i] === REST && sim.n[c[i]] - l[i] > 4) continue; // enfoui, donc invisible
      const o = out[t[i]], k = n[t[i]]++ * 4;
      o[k] = x[i]; o[k + 1] = y[i]; o[k + 2] = z[i]; o[k + 3] = f[i] + this.seed[i] * 0.999;
    }
    this.grains.forEach((q, type) => {
      q.g.instanceCount = n[type];
      q.data.clearUpdateRanges();
      q.data.addUpdateRange(0, n[type] * 4);
      q.data.needsUpdate = true;
    });
  }

  // --- outils visibles
  buildTools() {
    const group = () => { const g = new T.Group(); g.visible = false; this.scene.add(g); return g; };
    this.handViews = [false, true].map((ghost) => {
      const balloon = group(), color = ghost ? '#8a5bd6' : '#ff3d6e';
      const body = this.mesh(new T.SphereGeometry(1.25, 48, 32), glaze(color, { roughness: 0.12, clearcoat: 1 }), color, balloon);
      body.scale.y = 1.14;
      const knot = this.mesh(new T.ConeGeometry(0.22, 0.3, 16), glaze(color), color, balloon);
      knot.position.y = 1.5;
      knot.rotation.x = Math.PI;
      const string = new T.CatmullRomCurve3([[0, 1.6, 0], [0.2, 2.4, 0.1], [-0.15, 3.2, -0.1], [0.1, 4.2, 0]].map((v) => new T.Vector3(...v)));
      this.mesh(new T.TubeGeometry(string, 24, 0.035, 6), new T.MeshStandardMaterial({ color: '#fff' }), '#ffffff', balloon);

      // Tamis : un cerceau et une grille. Le rayon vaut 1, puis on met à l'échelle.
      const sieve = group();
      const hoop = this.mesh(new T.CylinderGeometry(1.06, 1, 0.42, 64, 1, true), new T.MeshStandardMaterial({ color: ghost ? '#a98be0' : '#c98a4b', roughness: 0.6, side: T.DoubleSide }), ghost ? '#a98be0' : '#d9a066', sieve);
      hoop.position.y = 0.16;
      const wires = [];
      for (let k = -9; k <= 9; k++) { const a = k / 9.5, b = Math.sqrt(1 - a * a); wires.push(a, 0, -b, a, 0, b, -b, 0, a, b, 0, a); }
      const net = new T.BufferGeometry();
      net.setAttribute('position', new T.Float32BufferAttribute(wires, 3));
      sieve.add(new T.LineSegments(net, new T.LineBasicMaterial({ color: '#fff6e0', transparent: true, opacity: 0.75 })));

      const spoon = group();
      const cup = [];
      for (let r = 0; r <= 1.001; r += 0.1) cup.push([r, -0.32 + 0.4 * r ** 2.4]);
      const metalMat = ghost ? glaze('#a98be0') : new T.MeshStandardMaterial({ color: '#dfe4e8', metalness: 0.9, roughness: 0.22, side: T.DoubleSide });
      this.mesh(lathe([...cup, [1.05, 0.1], [1, 0.02], [0.6, -0.3], [0, -0.42]], 64), metalMat, ghost ? '#a98be0' : '#d3dbe2', spoon);
      const handle = this.mesh(new T.CapsuleGeometry(0.11, 2.6, 6, 16), metalMat, ghost ? '#a98be0' : '#d3dbe2', spoon);
      handle.position.set(1.7, 0.75, -1.7);
      handle.rotation.set(-Math.PI / 2 + 0.35, 0, -Math.PI / 4, 'YXZ');
      handle.lookAt(3.4, 1.6, -3.4);
      handle.rotateX(Math.PI / 2);

      const tip = group();
      [[0.62, ghost ? '#8a5bd6' : '#3b1d05', 1], [0.5, '#fff', 1]].forEach(([r, c, opacity], i) => {
        const d = new T.Mesh(new T.CircleGeometry(r, 40), new T.MeshBasicMaterial({ color: c, transparent: true, opacity, depthTest: false, toneMapped: false }));
        d.renderOrder = 20 + i;
        tip.add(d);
      });

      const magnet = group();
      const arc = this.mesh(new T.TorusGeometry(0.85, 0.32, 16, 40, Math.PI), glaze(ghost ? '#a98be0' : '#e0322b'), ghost ? '#a98be0' : '#e0322b', magnet);
      arc.position.y = 0.75;
      for (const side of [-0.85, 0.85]) {
        this.mesh(new T.CylinderGeometry(0.32, 0.32, 0.5, 20), glaze(ghost ? '#a98be0' : '#e0322b'), ghost ? '#a98be0' : '#e0322b', magnet).position.set(side, 0.5, 0);
        this.mesh(new T.CylinderGeometry(0.33, 0.33, 0.42, 20), metal('#e8ecef'), '#eef1f3', magnet).position.set(side, 0.05, 0);
      }

      const ice = group();
      const cube = this.mesh(new T.IcosahedronGeometry(1, 1), new T.MeshPhysicalMaterial({ color: ghost ? '#cdb8f2' : '#bfe9ff', transparent: true, opacity: 0.62, roughness: 0.06, clearcoat: 1, flatShading: true, envMapIntensity: 2.4 }), ghost ? '#cdb8f2' : '#bfe9ff', ice, { flatOpacity: 0.8 });

      // Loupe : un verre cerclé, un rayon et une tache de lumière.
      const lens = group(), glow = (opacity) => new T.MeshBasicMaterial({ color: ghost ? '#d9c4ff' : '#fff1a8', transparent: true, opacity, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false });
      const spot = new T.Mesh(new T.CircleGeometry(1, 48), glow(0.75));
      spot.rotation.x = -Math.PI / 2;
      spot.material.depthTest = false;
      spot.renderOrder = 11;
      const beam = new T.Mesh(new T.CylinderGeometry(1.5, 1, 4.2, 40, 1, true), glow(0.2));
      beam.position.y = 2.1;
      const rim = this.mesh(new T.TorusGeometry(1.55, 0.14, 14, 56), metal('#e2b64d'), '#e2b64d', lens);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 4.2;
      const grip = this.mesh(new T.CapsuleGeometry(0.17, 1.9, 6, 14), glaze('#5b2a17'), '#5b2a17', lens);
      grip.rotation.set(0, Math.PI / 4, Math.PI / 2, 'YXZ');
      grip.position.set(2.1, 4.2, -2.1);
      lens.add(spot, beam);
      return { balloon, sieve, spoon, tip, magnet, ice, cube, lens, last: new T.Vector3(), hoop };
    });

    this.squadViews = Array.from({ length: 5 }, (_, k) => {
      const g = group(), color = ['#ff9f1c', '#2ec4b6', '#ff3d6e', '#8a5bd6', '#3a86ff'][k];
      const m = this.mesh(new T.SphereGeometry(1.25, 32, 24), glaze(color, { roughness: 0.12, clearcoat: 1 }), color, g);
      m.scale.y = 1.14;
      return g;
    });
    this.pathView = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: '#ffffff', dashSize: 0.5, gapSize: 0.4, transparent: true, opacity: 0.85, depthTest: false }));
    this.pathView.frustumCulled = false;
    this.pathView.renderOrder = 13;
    this.scene.add(this.pathView);
    const wet = () => new T.MeshPhysicalMaterial({ color: '#7fdcff', transparent: true, opacity: 0.4, roughness: 0.03, clearcoat: 1, envMapIntensity: 3, depthWrite: false });
    this.puddleViews = Array.from({ length: 6 }, () => {
      const m = this.mesh(new T.SphereGeometry(1, 72, 24, 0, Math.PI * 2, 0, Math.PI / 2), wet(), '#8fe0ff', this.scene, { cast: false, flatOpacity: 0.5 });
      m.visible = false;
      return m;
    });
    // Rigole : un ruban d'au plus 100 points.
    const ribbon = new T.BufferGeometry(), index = [];
    ribbon.setAttribute('position', new T.BufferAttribute(new Float32Array(100 * 6), 3));
    ribbon.setAttribute('normal', new T.BufferAttribute(new Float32Array(100 * 6).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    for (let k = 0; k < 99; k++) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
    ribbon.setIndex(index);
    const water = new T.MeshBasicMaterial({ color: '#4fc3ee', transparent: true, opacity: 0.75, side: T.DoubleSide, depthWrite: false });
    this.channelView = this.mesh(ribbon, water, '#6fd2f7', this.scene, { cast: false, flatOpacity: 0.75 });
    this.channelView.frustumCulled = false;
    this.channelView.visible = false;
    this.dropView = new T.InstancedMesh(new T.SphereGeometry(0.2, 10, 8), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }), 24);
    this.dropView.frustumCulled = false;
    this.scene.add(this.dropView);

    // Blocs de sel humide, avec leur fissure lumineuse.
    this.blockViews = Array.from({ length: 5 }, () => {
      const g = group(), rock = new T.DodecahedronGeometry(1.2, 1), p = rock.attributes.position, seen = new Map();
      for (let i = 0; i < p.count; i++) {
        const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
        if (!seen.has(key)) seen.set(key, rnd(0.86, 1.1));
        const k = seen.get(key);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      rock.computeVertexNormals();
      this.mesh(rock, new T.MeshPhysicalMaterial({ color: '#e6edf2', roughness: 0.55, clearcoat: 0.3, flatShading: true }), '#e3ebf1', g).position.y = 0.75;
      const cracks = [];
      for (let b = 0; b < 5; b++) {
        let a = (b / 5) * 6.283 + rnd(0.6), r = 0.05;
        for (let k = 0; k < 3; k++) {
          const a2 = a + rnd(-0.5, 0.5), r2 = r + 0.16;
          cracks.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a2) * r2, 0, Math.sin(a2) * r2);
          a = a2; r = r2;
        }
      }
      const cg = new T.BufferGeometry();
      cg.setAttribute('position', new T.Float32BufferAttribute(cracks, 3));
      const crack = new T.LineSegments(cg, new T.LineBasicMaterial({ color: '#1d4a66', depthTest: false, transparent: true }));
      const spot = new T.Mesh(new T.CircleGeometry(0.42, 32), new T.MeshBasicMaterial({ color: '#49b8e8', transparent: true, opacity: 0.4, depthTest: false }));
      spot.rotation.x = -Math.PI / 2;
      spot.renderOrder = 9; crack.renderOrder = 10;
      g.add(spot, crack);
      return { g, crack, spot };
    });

    this.goldView = group();
    const nugget = this.mesh(new T.BoxGeometry(0.62, 0.62, 0.62), new T.MeshStandardMaterial({ color: '#ffc21f', metalness: 0.85, roughness: 0.2, emissive: '#c97a00', emissiveIntensity: 0.6 }), '#ffc21f', this.goldView);
    this.goldNugget = nugget;
    this.goldHalo = new T.Mesh(new T.RingGeometry(0.75, 0.95, 48), new T.MeshBasicMaterial({ color: '#fff3b0', transparent: true, depthTest: false, side: T.DoubleSide }));
    this.goldHalo.renderOrder = 15;
    this.goldView.add(this.goldHalo);

    // Ondes : tapotement et savon.
    this.rings = Array.from({ length: 6 }, () => {
      const m = new T.Mesh(new T.RingGeometry(0.93, 1, 64), new T.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false, side: T.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 12;
      m.userData = { age: 1, r: 1 };
      this.scene.add(m);
      return m;
    });
  }

  ring(x, z, r, color = '#ffffff') {
    const m = this.rings.find((q) => !q.visible) || this.rings[0];
    m.position.set(x, PLATE.y + 0.8, z);
    m.material.color.set(color);
    m.userData = { age: 0, r };
    m.visible = true;
  }

  buildPuffs() {
    this.puffs = [];
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(PUFFS * 3), 3));
    g.setAttribute('a', new T.BufferAttribute(new Float32Array(PUFFS), 1));
    this.puffMaterial = new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { s: { value: 1 } },
      vertexShader: 'attribute float a;varying float v;uniform float s;void main(){v=a;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=s*(2.6-1.7*a)/-m.z;}',
      fragmentShader: 'varying float v;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(1.,.98,.94,v*.2*smoothstep(1.,.1,d));}',
    });
    this.puffPoints = new T.Points(g, this.puffMaterial);
    this.puffPoints.frustumCulled = false;
    this.scene.add(this.puffPoints);
  }

  puff(x, y, z, vx, vy, vz) { if (this.puffs.length < PUFFS) this.puffs.push([x, y, z, vx, vy, vz, 1]); }

  burst(x, z, n, speed) {
    for (let k = 0; k < n; k++) { const a = rnd(6.283), v = rnd(speed * 0.2, speed); this.puff(x, 5.5, z, Math.cos(a) * v, rnd(1, 8), Math.sin(a) * v); }
  }

  updatePuffs(dt) {
    for (let i = this.puffs.length; i--;) {
      const p = this.puffs[i], drag = Math.pow(0.94, dt * 60);
      p[0] += p[3] * dt; p[1] += p[4] * dt; p[2] += p[5] * dt;
      p[3] *= drag; p[4] *= drag; p[5] *= drag;
      if ((p[6] -= dt * 1.3) <= 0) this.puffs.splice(i, 1);
    }
    const { position, a } = this.puffPoints.geometry.attributes;
    for (let i = 0; i < PUFFS; i++) {
      const p = this.puffs[i];
      a.array[i] = p ? p[6] : 0;
      position.setXYZ(i, p ? p[0] : 0, p ? p[1] : -99, p ? p[2] : 0);
    }
    position.needsUpdate = a.needsUpdate = true;
  }

  updateTools(world) {
    const t = world.time, st0 = world.stats;
    this.handViews.forEach((v, k) => {
      const h = k ? world.ghost : world.player, live = !k || !!world.echo, b = h.balloon, p = h.pan, st = world.stats;
      v.balloon.visible = live && b.visible;
      if (v.balloon.visible) {
        v.balloon.position.set(b.x, b.y, b.z);
        v.balloon.rotation.set(clamp(h.vz * 0.02, -0.5, 0.5), 0, clamp(-h.vx * 0.02, -0.5, 0.5));
        v.balloon.scale.setScalar(st.balloon.size * (1 + 0.02 * Math.sin(t * 3)));
      }
      v.sieve.visible = live && p.visible && p.kind === 'sieve';
      v.spoon.visible = live && p.visible && p.kind === 'spoon';
      for (const [m, r] of [[v.sieve, st.sieve.r], [v.spoon, st.spoon.r]]) if (m.visible) { m.position.set(p.x, p.y, p.z); m.scale.setScalar(r); }
      v.hoop.material.color.set(p.charged > 0 ? '#7fd0ff' : k ? '#a98be0' : this.flat ? '#d9a066' : '#c98a4b');

      v.magnet.visible = live && h.magnet.visible;
      if (v.magnet.visible) { v.magnet.position.set(h.magnet.x, h.magnet.y, h.magnet.z); v.magnet.scale.setScalar(st.magnet.r / 2); v.magnet.rotation.z = clamp(-h.vx * 0.015, -0.4, 0.4); }
      const ice = h.ice;
      v.ice.visible = live && ice.visible;
      if (v.ice.visible) {
        const size = iceSize(world, ice), dx = ice.x - v.last.x, dz = ice.z - v.last.z, d = Math.hypot(dx, dz);
        if (d > 1e-4 && d < 4) v.cube.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(dz / d, 0, -dx / d), d / size));
        v.last.set(ice.x, 0, ice.z);
        v.ice.position.set(ice.x, ice.y, ice.z);
        v.ice.scale.setScalar(size);
      }
      v.lens.visible = live && h.on && h.tool === 'lens';
      if (v.lens.visible) { v.lens.position.set(h.x, PLATE.y + 0.7, h.z); v.lens.scale.set(st.lens, 1, st.lens); }
      v.tip.visible = k ? live && h.on && !['balloon', 'sieve', 'spoon', 'magnet', 'ice', 'lens'].includes(h.tool) : !!this.demoTip;
      const at = k ? h : this.demoTip;
      if (v.tip.visible) { v.tip.position.set(at.x, PLATE.y + 0.6, at.z); v.tip.quaternion.copy(this.camera.quaternion); }
    });

    const squad = world.squad;
    this.pathView.visible = !!squad && squad.pts.length > 1;
    if (this.pathView.visible) {
      if (this.pathView.userData.pts !== squad.pts || this.pathView.userData.n !== squad.pts.length) {
        this.pathView.geometry.dispose();
        this.pathView.geometry = new T.BufferGeometry().setFromPoints(squad.pts.map(([x, z]) => new T.Vector3(x, PLATE.y + 0.9, z)));
        this.pathView.computeLineDistances();
        this.pathView.userData = { pts: squad.pts, n: squad.pts.length };
      }
      this.pathView.material.opacity = 0.7 * Math.min(1, squad.life / 3);
    }
    this.squadViews.forEach((v, i) => {
      const b = squad?.balls[i];
      v.visible = !!b;
      if (b) { v.position.set(b.x, b.y, b.z); v.scale.setScalar(st0.squad.size); }
    });

    this.puddleViews.forEach((m, i) => {
      const p = world.puddles[i];
      m.visible = !!p;
      if (p) m.material.color.set(p.sugar > 40 ? '#f0c98a' : this.flat ? '#8fe0ff' : '#7fdcff');
      if (p) { m.position.set(p.x, PLATE.y + 0.02, p.z); m.scale.set(p.r * (1 + 0.012 * Math.sin(t * 7)), 0.5 + p.r * 0.16, p.r * (1 + 0.012 * Math.cos(t * 6))); }
    });

    const ch = world.channel;
    this.channelView.visible = !!ch && ch.pts.length > 1;
    let drops = 0;
    if (this.channelView.visible) {
      const pos = this.channelView.geometry.attributes.position, pts = ch.pts.slice(0, 100), width = 0.42 * Math.min(1, ch.life / 2);
      const height = (x, z) => Math.max(world.sim.topAt(x, z), Math.hypot(x - PLATE.x, z - PLATE.z) < PLATE.r ? PLATE.y : 2.6) + 0.25;
      let smoothY = height(...pts[0]);
      pts.forEach(([x, z], k) => {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        smoothY += (height(x, z) - smoothY) * 0.4;
        pos.setXYZ(k * 2, x - (dz / l) * width, smoothY, z + (dx / l) * width);
        pos.setXYZ(k * 2 + 1, x + (dz / l) * width, smoothY, z - (dx / l) * width);
      });
      pos.needsUpdate = true;
      this.channelView.geometry.setDrawRange(0, (pts.length - 1) * 6);
      if (ch.flow.length) {
        const m = new T.Matrix4();
        for (let k = 0; k < 24; k++) {
          const j = Math.floor((k / 24) * pts.length + t * 27) % pts.length;
          m.setPosition(pts[j][0], pos.getY(j * 2) + 0.1, pts[j][1]);
          this.dropView.setMatrixAt(drops++, m);
        }
        this.dropView.instanceMatrix.needsUpdate = true;
      }
    }
    this.dropView.count = drops;

    this.blockViews.forEach((v, i) => {
      const b = world.blocks[i];
      v.g.visible = !!b;
      if (!b) return;
      const j = b.hit * 0.12;
      v.g.position.set(b.x + rnd(-j, j), PLATE.y, b.z + rnd(-j, j));
      v.g.rotation.y = 0;
      v.crack.position.set(b.crackX - b.x, 1.75, b.crackZ - b.z);
      v.crack.scale.setScalar(0.8 + (1 - b.hp / b.max) * 1.3);
      v.spot.position.copy(v.crack.position);
      v.spot.material.opacity = 0.25 + 0.2 * Math.sin(t * 5);
    });

    const g = world.gold;
    this.goldView.visible = !!g;
    if (g) {
      const k = Math.min(1, g.life, (6 - g.life) * 3);
      this.goldView.position.set(g.x, world.sim.topAt(g.x, g.z) + 0.8 + 0.2 * Math.sin(t * 4), g.z);
      this.goldView.scale.setScalar(Math.max(0.01, k));
      this.goldNugget.rotation.set(t * 1.3, t * 2, 0);
      this.goldHalo.quaternion.copy(this.camera.quaternion);
      this.goldHalo.scale.setScalar(1 + ((t * 0.9) % 1) * 0.9);
      this.goldHalo.material.opacity = 1 - ((t * 0.9) % 1);
    }
  }

  // --- caméra
  // Recul de caméra au début d'une échelle.
  startZoom() { this.zoom = calm ? 1 : 0; }
  setMargins(top, bottom) { this.margins = { top, bottom }; }

  updateCamera(dt) {
    const W = innerWidth, H = innerHeight, { top, bottom } = this.margins, cam = this.camera;
    this.flatness += ((this.flat ? 1 : 0) - this.flatness) * Math.min(1, dt * 5);
    const f = this.flatness, el = ((57 + 31.5 * f) * Math.PI) / 180, tan = Math.tan((FOV * Math.PI) / 360);
    // La table doit tenir dans la largeur, et dans la hauteur laissée libre par l'interface.
    const free = Math.max(0.35, (H - top - bottom) / H), byWidth = 10.1 / ((tan * W) / H), byHeight = (13 + 1.6 * f) / (tan * free);
    const dist = Math.max(byWidth, byHeight);
    const target = new T.Vector3(0, 1.5, 2.6 + 0.4 * f);
    const eye = new T.Vector3(0, target.y + Math.sin(el) * dist, target.z + Math.cos(el) * dist);
    if (this.zoom < 1) {
      this.zoom = Math.min(1, this.zoom + dt / 2.8);
      const e = clamp((this.zoom - 0.18) / 0.82, 0, 1), k = e * e * e * (e * (e * 6 - 15) + 10);
      eye.lerpVectors(new T.Vector3(4.2, 8.2, 6.2), eye, k ** 2.2);
      target.lerpVectors(new T.Vector3(1.2, 5.2, 1.1), target, Math.min(1, k * 1.2));
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      const s = this.shake ** 2 * 1.6;
      eye.x += rnd(-s, s); eye.y += rnd(-s, s);
    }
    cam.aspect = W / H;
    cam.setViewOffset(W, H, 0, ((bottom - top) / 2) * Math.min(1, this.zoom), W, H);
    cam.position.copy(eye);
    cam.lookAt(target);
    cam.updateMatrixWorld();
  }

  // Convertit un point de l'écran en position sur la table.
  locate(clientX, clientY) {
    this.ray.setFromCamera(new T.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const hit = (y) => { const k = (y - o.y) / d.y; return [o.x + d.x * k, o.z + d.z * k]; };
    const first = hit(PLATE.y + 0.5), k = clamp((first[1] - 6.5) / 3, 0, 1); // les bols sont plus bas que l'assiette
    const [x, z] = hit(PLATE.y + 0.5 - 2.3 * k);
    return [clamp(x, -11, 11), clamp(z, -11, 16.5)];
  }

  // Position à l'écran d'un point de la scène.
  project(x, y, z) {
    const v = new T.Vector3(x, y, z).project(this.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }

  resize() {
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.puffMaterial.uniforms.s.value = innerHeight * this.dpr * 2.2;
  }

  setFlat(flat) {
    this.flat = flat;
    this.uniforms.uFlat.value = flat ? 1 : 0;
    for (const p of this.pairs) p.m.material = flat ? p.plain : p.solid;
    this.renderer.shadowMap.enabled = !flat;
    this.sun.castShadow = !flat;
  }

  // Baisse la qualité quand l'image ralentit. Renvoie false s'il ne reste rien à baisser.
  lowerQuality() {
    if (this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.25); this.resize(); return true; }
    const s = this.sun.shadow;
    if (s.mapSize.x > 1024) { s.mapSize.setScalar(1024); s.map?.dispose(); s.map = null; return true; }
    return false;
  }

  update(world, dt) {
    this.updateCamera(dt);
    this.updatePuffs(dt);
    for (const m of this.rings) {
      if (!m.visible) continue;
      const u = (m.userData.age += dt * 2.6);
      m.scale.setScalar(m.userData.r * (0.25 + 0.75 * Math.sqrt(Math.min(1, u))));
      m.material.opacity = Math.max(0, 0.8 * (1 - u));
      if (u >= 1) m.visible = false;
    }
    this.updateTools(world);
    this.uploadGrains(world.sim);
  }

  draw() { this.renderer.render(this.scene, this.camera); }
}
export { calm };
