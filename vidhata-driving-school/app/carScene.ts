import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// ---------------------------------------------------------------------------
// A procedural Maruti Suzuki WagonR (no model file) driving down a street.
// Units are metres. The car faces +X, left side is -Z, right side is +Z.

export type StageState = {
  speed: number; // km/h
  lights: boolean;
  indicator: boolean;
  horn: boolean;
  braking: boolean;
  accelerating: boolean;
  stalled: boolean;
};

export type StageOptions = { color?: string };

const S = 3.655 / 241; // metres per profile unit
const px = (x: number) => x * S;
const py = (y: number) => (120 - y) * S; // profile y grows downwards, the ground is y=120
const HMAX = py(0);
const LOOP = 180;

// Side profile of the roof line (profile units): x, y
const TOP_PTS: [number, number][] = [
  [0, 72], [2, 58], [6, 38], [12, 20], [20, 9], [25, 3], [32, 0.8], [72, 0], [140, 3], [146, 4],
  [150, 9], [198, 40], [226, 48], [236, 50.5], [240, 56], [241, 64],
];
const ARCH_X = [44, 206];
const ARCH_R = 25;
const W0 = 0.74;
const E_UP = 3.2; // roof-side rounding
const E_LO = 8; // squarer lower body so the wheels sit under it
const RING = 56;

function lerpPts(pts: [number, number][], x: number) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}
const topY = (x: number) => lerpPts(TOP_PTS, x);
const bottomY = (_x: number) => 100;
function halfW(x: number) {
  const f = (dx: number, r: number) => (dx < r ? Math.sqrt(Math.max(0, 1 - (1 - dx / r) ** 2)) : 1);
  return W0 * (0.8 + 0.2 * Math.min(f(241 - x, 26), f(x, 8)));
}
const tumble = (yp: number) => (yp > 0 ? 0.2 * yp * yp : 0.05 * yp * yp);
function section(x: number) {
  const yT = py(topY(x));
  const yB = py(bottomY(x));
  return { yc: (yT + yB) / 2, b: (yT - yB) / 2, W: halfW(x) };
}
/** Half width (z) of the body at profile point (x, y). */
function flankZ(x: number, yp: number) {
  const { yc, b, W } = section(x);
  const yy = Math.max(-1, Math.min(1, (py(yp) - yc) / b));
  const e = yy >= 0 ? E_UP : E_LO;
  return W * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(yy), e)), 1 / e) * (1 - tumble(yy));
}
/** Height of the upper body surface at distance |z| from the centre line, station x. */
function topSurfaceY(x: number, zAbs: number) {
  const { yc, b, W } = section(x);
  zAbs = Math.min(zAbs, W * 0.86); // stay on the curved top, never fall to the flank
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 28; i++) {
    const m = (lo + hi) / 2;
    const yy = Math.pow(Math.max(0, 1 - Math.pow(m, E_UP)), 1 / E_UP);
    if (W * m * (1 - tumble(yy)) < zAbs) lo = m;
    else hi = m;
  }
  const m = (lo + hi) / 2;
  return yc + b * Math.pow(Math.max(0, 1 - Math.pow(m, E_UP)), 1 / E_UP);
}
/** A thin strip hugging the roof/hatch/nose surface (used for lamps). */
function ribbon(x0: number, x1: number, zc: number, hw: number, mat: THREE.Material, off = 0.012, n = 16) {
  const P = (x: number, z: number) => new THREE.Vector3(px(x), topSurfaceY(x, Math.abs(z)), z);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    for (const z of [zc - hw, zc + hw]) {
      const tx = P(x + 0.4, z).sub(P(x - 0.4, z));
      const tz = P(x, z + 0.01).sub(P(x, z - 0.01));
      const nrm = new THREE.Vector3().crossVectors(tz, tx).normalize();
      if (nrm.y < 0) nrm.negate();
      const p = P(x, z).addScaledVector(nrm, off);
      pos.push(p.x, p.y, p.z);
    }
    if (i < n) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.material = mat;
  return m;
}

function buildBodyGeometry() {
  const NS = 260;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const ringPt = (phi: number) => {
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const e = s >= 0 ? E_UP : E_LO;
    return [Math.sign(c) * Math.abs(c) ** (2 / e), Math.sign(s) * Math.abs(s) ** (2 / e)];
  };
  const xs: number[] = [];
  for (let i = 0; i < NS; i++) xs.push(241 * (0.5 - 0.5 * Math.cos((Math.PI * i) / (NS - 1))));
  xs.forEach((x) => {
    const { yc, b, W } = section(x);
    for (let j = 0; j < RING; j++) {
      const [xx, yy] = ringPt((2 * Math.PI * j) / RING);
      const y = yc + b * yy;
      pos.push(px(x), y, W * xx * (1 - tumble(yy)));
      uv.push(x / 241, y / HMAX);
    }
  });
  for (let i = 0; i < NS - 1; i++) {
    for (let j = 0; j < RING; j++) {
      const a = i * RING + j;
      const bb = i * RING + ((j + 1) % RING);
      const c = (i + 1) * RING + j;
      const d = (i + 1) * RING + ((j + 1) % RING);
      idx.push(a, bb, c, bb, d, c);
    }
  }
  // flat end caps (own vertices so they keep crisp normals)
  const cap = (i: number, flip: boolean) => {
    const base = pos.length / 3;
    let cx = 0, cy = 0;
    for (let j = 0; j < RING; j++) {
      const k = (i * RING + j) * 3;
      pos.push(pos[k], pos[k + 1], pos[k + 2]);
      uv.push(uv[(i * RING + j) * 2], uv[(i * RING + j) * 2 + 1]);
      cx = pos[k];
      cy += pos[k + 1] / RING;
    }
    pos.push(cx, cy, 0);
    uv.push(uv[(i * RING) * 2], cy / HMAX);
    const c = base + RING;
    for (let j = 0; j < RING; j++) {
      const a = base + j;
      const bb = base + ((j + 1) % RING);
      if (flip) idx.push(a, bb, c);
      else idx.push(bb, a, c);
    }
  };
  cap(0, false);
  cap(NS - 1, true);
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; // outward-facing triangles
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

type Pal = { paint: string; g1: string; g2: string; frame: string; plastic: string; handle: string; line: string; streak: string | null; arch: string };

/** Side-view "paint job": windows, pillars, door cuts, handles, arch trims. Drawn in profile units. */
function rearGlass(): [number, number][] {
  // sample the tail curve between y=14 and y=42, widen it sideways
  const xAt = (y: number) => {
    for (let i = 1; i < TOP_PTS.length; i++) {
      const [x0, y0] = TOP_PTS[i - 1];
      const [x1, y1] = TOP_PTS[i];
      if (y <= y0 && y >= y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
    return 20;
  };
  const ys = [14, 20, 26, 32, 38, 43];
  return [...ys.map((y) => [xAt(y) + 3.2, y] as [number, number]), ...ys.reverse().map((y) => [xAt(y) - 3.2, y] as [number, number])];
}

function drawBody(w: number, h: number, pal: Pal) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  const sx = w / 241;
  const sy = h / 120;
  const P = (x: number, y: number): [number, number] => [x * sx, y * sy];
  const poly = (pts: [number, number][]) => {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(...P(x, y)) : c.moveTo(...P(x, y))));
    c.closePath();
  };
  c.fillStyle = pal.paint;
  c.fillRect(0, 0, w, h);
  // lower plastic cladding (sill + bumpers)
  c.fillStyle = pal.plastic;
  c.fillRect(0, 93 * sy, w, h);
  // shoulder crease
  c.strokeStyle = pal.line;
  c.lineWidth = 1.2 * sx;
  c.beginPath();
  c.moveTo(...P(8, 58));
  c.quadraticCurveTo(...P(120, 51), ...P(232, 60));
  c.stroke();
  // pillars: black block behind the glass
  const glass: [number, number][][] = [
    [[24, 12], [52, 12], [52, 39], [13, 39]],
    [[56, 12], [108, 12], [108, 39], [56, 39]],
    [[114, 12], [148, 12], [186, 39], [114, 39]],
    [[145, 4], [152, 3], [201, 37], [196, 44]], // windshield strip (seen from the side/front)
    rearGlass(), // rear window strip following the tail curve
  ];
  c.fillStyle = pal.frame;
  c.strokeStyle = pal.frame;
  c.lineJoin = "round";
  c.lineWidth = 3.6 * sx;
  c.fillRect(...P(52, 10), 4 * sx, 30 * sy);
  c.fillRect(...P(108, 10), 6 * sx, 30 * sy);
  for (const g of glass) {
    poly(g);
    c.stroke();
    const grad = c.createLinearGradient(...P(g[0][0], g[0][1]), ...P(g[2][0], g[2][1]));
    grad.addColorStop(0, pal.g1);
    grad.addColorStop(1, pal.g2);
    c.fillStyle = grad;
    poly(g);
    c.fill();
  }
  if (pal.streak) {
    c.fillStyle = pal.streak;
    poly([[120, 12], [132, 12], [118, 39], [114, 39]]);
    c.fill();
    poly([[62, 12], [74, 12], [60, 39], [56, 39]]);
    c.fill();
  }
  // door cuts
  c.strokeStyle = pal.line;
  c.lineWidth = 0.7 * sx;
  for (const [a, b] of [[[110, 12], [113, 92]], [[42, 40], [37, 94]], [[187, 40], [190, 92]]] as [number, number][][]) {
    c.beginPath();
    c.moveTo(...P(a[0], a[1]));
    c.lineTo(...P(b[0], b[1]));
    c.stroke();
  }
  // handles
  c.fillStyle = pal.handle;
  for (const x of [52, 122]) {
    c.beginPath();
    c.roundRect(...P(x, 54.5), 12 * sx, 3.4 * sy, 1.5 * sx);
    c.fill();
  }
  // wheel arches: dark well + plastic trim ring
  for (const xw of ARCH_X) {
    c.fillStyle = pal.arch;
    c.beginPath();
    c.arc(...P(xw, 98), ARCH_R * sx, Math.PI, 2 * Math.PI, false);
    c.lineTo(...P(xw - ARCH_R, 110));
    c.fill();
    c.strokeStyle = pal.plastic;
    c.lineWidth = 3.2 * sx;
    c.beginPath();
    c.arc(...P(xw, 98), (ARCH_R + 1.6) * sx, Math.PI, 2 * Math.PI, false);
    c.stroke();
  }
  return cv;
}

function bodyTextures(color: string) {
  const W = 1536;
  const H = 768;
  const gray = (v: number) => `rgb(${v},${v},${v})`;
  const albedo = drawBody(W, H, { paint: color, g1: "#1d2c44", g2: "#080d16", frame: "#05070b", plastic: "#14161b", handle: "#c7ccd4", line: "rgba(0,0,0,0.5)", streak: "rgba(255,255,255,0.13)", arch: "#030304" });
  const rough = drawBody(W, H, { paint: gray(70), g1: gray(10), g2: gray(10), frame: gray(150), plastic: gray(200), handle: gray(60), line: gray(120), streak: null, arch: gray(255) });
  const metal = drawBody(W, H, { paint: gray(90), g1: gray(170), g2: gray(170), frame: gray(0), plastic: gray(0), handle: gray(255), line: gray(40), streak: null, arch: gray(0) });
  const clear = drawBody(W, H, { paint: gray(255), g1: gray(255), g2: gray(255), frame: gray(255), plastic: gray(0), handle: gray(0), line: gray(200), streak: null, arch: gray(0) });
  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, roughnessMap: new THREE.CanvasTexture(rough), metalnessMap: new THREE.CanvasTexture(metal), clearcoatMap: new THREE.CanvasTexture(clear) };
}

export function buildCar(color = "#2f8de4") {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  const inner = new THREE.Group();
  const cx = px(120);
  const cy = py(60);
  pivot.position.set(cx, cy, 0);
  inner.position.set(-cx, -cy, 0);
  pivot.add(inner);
  root.add(pivot);
  root.position.x = -cx;

  const tex = bodyTextures(color);
  const paint = new THREE.MeshPhysicalMaterial({
    map: tex.map,
    roughnessMap: tex.roughnessMap,
    metalnessMap: tex.metalnessMap,
    clearcoatMap: tex.clearcoatMap,
    roughness: 1,
    metalness: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });
  const flat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.06 });
  const black = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.55 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd4d8de, roughness: 0.18, metalness: 1 });

  const body = new THREE.Mesh(buildBodyGeometry(), paint);
  body.castShadow = true;
  inner.add(body);

  const both = (make: (sgn: number) => THREE.Object3D) => {
    for (const sgn of [1, -1]) inner.add(make(sgn));
  };

  // Mirrors
  both((sgn) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.15), flat);
    m.position.set(0, 0, sgn * 0.1);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.08), black);
    g.add(m, arm);
    g.position.set(px(180), py(42), sgn * (flankZ(180, 42) + 0.04));
    return g;
  });

  // Lamps are thin strips that follow the nose / tail curve
  const lampMat = new THREE.MeshPhysicalMaterial({ color: 0xc9d6e6, roughness: 0.05, metalness: 0.1, clearcoat: 1, emissive: 0xffe9a0, emissiveIntensity: 0.05, side: THREE.DoubleSide });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff7cc, emissive: 0xffe066, emissiveIntensity: 0.3, side: THREE.DoubleSide });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8b1111, roughness: 0.2, emissive: 0xff1111, emissiveIntensity: 0.15, side: THREE.DoubleSide });
  const amberFront = new THREE.MeshStandardMaterial({ color: 0xb45309, emissive: 0xffa000, emissiveIntensity: 0, side: THREE.DoubleSide });
  const amberRear = new THREE.MeshStandardMaterial({ color: 0xb45309, emissive: 0xffa000, emissiveIntensity: 0, side: THREE.DoubleSide });
  for (const sgn of [1, -1]) {
    inner.add(ribbon(233.5, 241, sgn * 0.47, 0.11, lampMat, 0.01));
    inner.add(ribbon(236, 240.6, sgn * 0.44, 0.045, bulbMat, 0.016, 8));
    inner.add(ribbon(3, 14, sgn * 0.47, 0.1, tailMat, 0.012));
    inner.add(ribbon(0.2, 2.2, sgn * 0.47, 0.1, amberRear, 0.012, 4));
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.14), amberFront);
    ind.position.set(px(241) + 0.004, py(67), sgn * 0.52);
    inner.add(ind);
  }
  // Grille, badge, lower air intake, fog lamps (on the flat nose)
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.42), black);
  grille.position.set(px(241) + 0.004, py(73), 0);
  inner.add(grille);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.016, 0.44), chrome);
  bar.position.set(px(241) + 0.01, py(68.5), 0);
  inner.add(bar);
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.016, 20), chrome);
  badge.rotation.z = Math.PI / 2;
  badge.position.set(px(241) + 0.016, py(73), 0);
  inner.add(badge);
  const intake = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.62), black);
  intake.position.set(px(241) + 0.004, py(89), 0);
  inner.add(intake);
  for (const sgn of [1, -1]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 18), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.1, metalness: 0.6 }));
    f.rotation.z = Math.PI / 2;
    f.position.set(px(241) + 0.008, py(90), sgn * 0.46);
    inner.add(f);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.4), new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.6 }));
  plate.position.set(-0.01, py(86), 0);
  inner.add(plate);

  // Wheels
  const tireGeo = new THREE.LatheGeometry(
    [[0.2, 0.13], [0.27, 0.13], [0.305, 0.11], [0.322, 0.06], [0.325, 0], [0.322, -0.06], [0.305, -0.11], [0.27, -0.13], [0.2, -0.13]].map(([r, z]) => new THREE.Vector2(r, z)),
    40,
  );
  tireGeo.rotateX(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x131313, roughness: 0.95 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5, metalness: 0.6 });
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0xd7dbe2, roughness: 0.25, metalness: 0.9 });
  const makeWheel = () => {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    g.add(tire);
    for (const z of [0.128, -0.128]) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.012, 40), discMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = z;
      g.add(disc);
      for (let i = 0; i < 5; i++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.055, 0.014), spokeMat);
        const a = (i / 5) * Math.PI * 2;
        sp.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, z * 1.03);
        sp.rotation.z = a;
        g.add(sp);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20), spokeMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.z = z * 1.05;
      g.add(hub);
    }
    return g;
  };
  const wheels: THREE.Group[] = [];
  for (const xw of ARCH_X) {
    for (const sgn of [1, -1]) {
      const w = makeWheel();
      w.position.set(px(xw), py(98), sgn * 0.66);
      root.add(w);
      wheels.push(w);
    }
  }

  // Beams + horn rings
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beamGeo = new THREE.CylinderGeometry(0.9, 0.1, 5, 24, 1, true);
  beamGeo.rotateZ(-Math.PI / 2);
  beamGeo.translate(2.5, 0, 0);
  const beams: THREE.Mesh[] = [];
  for (const sgn of [1, -1]) {
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.set(px(241) + 0.05, py(60), sgn * 0.45);
    b.rotation.z = -0.06;
    b.visible = false;
    inner.add(b);
    beams.push(b);
  }
  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.02, 8, 40), new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0 }));
    m.rotation.y = Math.PI / 2;
    m.position.set(px(241) + 0.35, py(40), 0);
    m.visible = false;
    inner.add(m);
    rings.push(m);
  }
  return { root, pivot, cy, wheels, lampMat, bulbMat, tailMat, amberFront, amberRear, beams, rings };
}

export function buildWorld() {
  const world = new THREE.Group();
  const moving = new THREE.Group();
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: 0xb7d7a8, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.002;
  grass.receiveShadow = true;
  world.add(grass);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(500, 9), new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.004;
  road.receiveShadow = true;
  world.add(road);
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
  for (const sgn of [1, -1]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(500, 0.14), edgeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(0, 0.006, sgn * 4.1);
    world.add(edge);
    const walk = new THREE.Mesh(new THREE.BoxGeometry(500, 0.12, 2), new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 1 }));
    walk.position.set(0, 0.06, sgn * 5.6);
    world.add(walk);
  }
  const dashGeo = new THREE.BoxGeometry(2.2, 0.01, 0.16);
  for (let i = 0; i < LOOP / 6; i++) {
    const d = new THREE.Mesh(dashGeo, edgeMat);
    d.position.set(i * 6 - LOOP / 2, 0.01, 0);
    moving.add(d);
  }
  const palette = [0xe5e7eb, 0xd6d3d1, 0xbfdbfe, 0xfde68a, 0xfecaca, 0xc7d2fe];
  const buildings = 22;
  for (const sgn of [1, -1]) {
    for (let i = 0; i < buildings; i++) {
      const w = 3 + rnd() * 3;
      const d = 3 + rnd() * 3;
      const h = 4 + rnd() * 10;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: palette[Math.floor(rnd() * palette.length)], roughness: 0.9 }));
      b.position.set(i * (LOOP / buildings) - LOOP / 2, h / 2, sgn * (10 + d / 2 + rnd() * 1.5));
      moving.add(b);
    }
  }
  const trunkGeo = new THREE.CylinderGeometry(0.1, 0.13, 1.4, 8);
  const leafGeo = new THREE.ConeGeometry(0.9, 2.4, 10);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4d9a57, roughness: 1 });
  const trees = 16;
  for (const sgn of [1, -1]) {
    for (let i = 0; i < trees; i++) {
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.7;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.y = 2.5;
      t.add(trunk, leaf);
      t.position.set(i * (LOOP / trees) - LOOP / 2 + 3, 0, sgn * 7.2);
      moving.add(t);
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 5, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b7280 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const poles = 8;
  for (const sgn of [1, -1]) {
    for (let i = 0; i < poles; i++) {
      const p = new THREE.Group();
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 2.5;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 1.2), poleMat);
      arm.position.set(0, 5, -sgn * 0.55);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), bulbMat);
      bulb.position.set(0, 4.95, -sgn * 1.1);
      p.add(pole, arm, bulb);
      p.position.set(i * (LOOP / poles) - LOOP / 2 + 9, 0, sgn * 6.2);
      moving.add(p);
    }
  }
  world.add(moving);
  return { world, moving };
}

export function createStage(mount: HTMLElement, getState: () => StageState, opts: StageOptions = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true }); // throws if WebGL is missing
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe0f2fe);
  scene.fog = new THREE.Fog(0xe0f2fe, 28, 90);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa7b5, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(6, 10, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  scene.add(sun);

  const { world, moving } = buildWorld();
  scene.add(world);
  const car = buildCar(opts.color);
  scene.add(car.root);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  car.root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if (m && m.map) {
      m.map.anisotropy = aniso;
      if (m.roughnessMap) m.roughnessMap.anisotropy = aniso;
    }
  });

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  camera.position.set(5.6, 1.9, 5.9);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.85, 0);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.5;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.autoRotateSpeed = 1.2;
  renderer.domElement.style.touchAction = "pan-y";
  let dragging = false;
  controls.addEventListener("start", () => (dragging = true));
  controls.addEventListener("end", () => (dragging = false));

  const resize = () => {
    const w = mount.clientWidth || 1;
    const h = mount.clientHeight || 1;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.fov = aspect < 1.4 ? Math.min(70, (34 * 1.4) / aspect) : 34;
    camera.updateProjectionMatrix();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(mount);

  let raf = 0;
  let last = performance.now();
  let t = 0;
  let wheelSpin = 0;
  let pitch = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;
    const L = getState();
    const kmh = L.speed;
    const v = kmh / 3.6;
    for (const c of moving.children) {
      c.position.x -= v * dt;
      if (c.position.x < -LOOP / 2) c.position.x += LOOP;
    }
    wheelSpin -= (v * dt) / 0.325;
    for (const w of car.wheels) w.rotation.z = wheelSpin;
    const pTarget = L.braking && kmh > 1 ? -0.035 : L.accelerating && kmh < 100 ? 0.018 : 0;
    pitch += (pTarget - pitch) * Math.min(1, dt * 6);
    car.pivot.rotation.z = pitch;
    const idle = L.stalled ? 0 : Math.sin(t * 52) * 0.0012;
    car.pivot.position.y = car.cy + idle + Math.sin(t * 38) * Math.min(kmh, 60) * 0.00025;

    car.lampMat.emissiveIntensity = L.lights ? 0.9 : 0.05;
    car.bulbMat.emissiveIntensity = L.lights ? 2.4 : 0.3;
    for (const b of car.beams) b.visible = L.lights;
    car.tailMat.emissiveIntensity = L.braking ? 3 : L.lights ? 0.8 : 0.15;
    const blinkOn = L.indicator && Math.floor(t * 2.8) % 2 === 0;
    car.amberFront.emissiveIntensity = blinkOn ? 3 : 0;
    car.amberRear.emissiveIntensity = blinkOn ? 3 : 0;
    car.rings.forEach((m, i) => {
      m.visible = L.horn;
      if (!L.horn) return;
      const ph = (t * 1.2 + i / 3) % 1;
      m.scale.setScalar(0.6 + ph * 2.6);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.9;
    });
    controls.autoRotate = kmh < 1 && !dragging;
    controls.update();
    renderer.render(scene, camera);
  };
  const start = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()), { threshold: 0.05 });
  io.observe(mount);

  return {
    camera,
    controls,
    renderOnce: () => renderer.render(scene, camera),
    dispose() {
      stop();
      io.disconnect();
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    },
  };
}
