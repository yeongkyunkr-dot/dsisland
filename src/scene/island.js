import * as THREE from 'three';
import { fbm, noise3, rng } from './noise.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Layout (x right, z toward the viewer). Shared by input and game code.
export const LAYOUT = {
  radius: 5.6,
  flowerbed: { x: -2.4, z: 1.7, r: 1.25 },
  pond: { x: 2.3, z: 1.2, r: 1.3 },
  bushes: [
    { x: -3.9, z: -1.1 },
    { x: -2.0, z: -3.3 },
    { x: 2.3, z: -3.25 },
    { x: 4.1, z: -0.9 },
  ],
  tree: { x: 0.15, z: -3.7 },
};

const TAU = Math.PI * 2;
const C = (hex) => new THREE.Color(hex);

export function rimRadius(theta) {
  return LAYOUT.radius * (1 + 0.075 * fbm(Math.cos(theta) * 1.3 + 3, Math.sin(theta) * 1.3 + 7, 0, 3));
}

function smooth(e0, e1, x) { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }

// Ground height of the top surface
export function heightAt(x, z) {
  let y = 0.14 * fbm(x * 0.35 + 11, z * 0.35 + 5, 0, 3);
  // gentle dome toward the middle
  const d = Math.hypot(x, z) / LAYOUT.radius;
  y += 0.18 * (1 - d * d);
  // pond hollow
  const p = LAYOUT.pond;
  const dp = Math.hypot(x - p.x, z - p.z);
  y -= 0.42 * (1 - smooth(p.r * 0.7, p.r + 0.35, dp));
  // flower bed: slightly raised soil
  const f = LAYOUT.flowerbed;
  const df = Math.hypot(x - f.x, z - f.z);
  y += 0.06 * (1 - smooth(f.r * 0.85, f.r + 0.1, df));
  // round off the rim
  const th = Math.atan2(z, x);
  const rr = Math.hypot(x, z) / rimRadius(th);
  y -= 0.35 * smooth(0.9, 1.0, rr);
  return y;
}

function grassColor(x, z, out) {
  const n = fbm(x * 0.6 + 2, z * 0.6 - 3, 0, 3);
  const n2 = noise3(x * 2.3, z * 2.3, 4);
  out.copy(C('#4a7330')).lerp(C('#6f9244'), 0.5 + 0.5 * n).lerp(C('#3b5f27'), Math.max(0, n2) * 0.45).lerp(C('#8a9a4e'), Math.max(0, -n2) * 0.18);
  const p = LAYOUT.pond, f = LAYOUT.flowerbed;
  const dp = Math.hypot(x - p.x, z - p.z);
  if (dp < p.r + 0.45) out.lerp(C('#6b5a40'), 1 - smooth(p.r - 0.1, p.r + 0.45, dp)); // muddy bank
  const df = Math.hypot(x - f.x, z - f.z);
  if (df < f.r + 0.12) out.lerp(C('#5b3f2a'), 1 - smooth(f.r - 0.15, f.r + 0.12, df)); // soil bed
  return out;
}

function buildTop() {
  const seg = 128, rings = 40;
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  pos.push(0, heightAt(0, 0), 0); grassColor(0, 0, c); col.push(c.r, c.g, c.b);
  for (let i = 1; i <= rings; i++) {
    const t = i / rings;
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * TAU;
      const r = rimRadius(th) * t;
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      pos.push(x, heightAt(x, z), z);
      grassColor(x, z, c); col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
  for (let i = 1; i < rings; i++) {
    const a0 = 1 + (i - 1) * seg, a1 = 1 + i * seg;
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      idx.push(a0 + j, a0 + j1, a1 + j, a0 + j1, a1 + j1, a1 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  m.receiveShadow = true;
  return m;
}

// Soil and rock underside, narrowing to a point like a lifted clump of earth
function buildUnderside() {
  const seg = 128, rows = 30, depth = 5.2;
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  const soil = C('#5a3d29'), soil2 = C('#7a5536'), rock = C('#8a8174'), rock2 = C('#6c655c'), grass = C('#4c7a33');
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * TAU;
      const rim = rimRadius(th);
      const bulge = 1 + 0.06 * Math.sin(t * Math.PI);
      let r = rim * Math.pow(1 - t, 1.25) * bulge;
      const ex = Math.cos(th), ez = Math.sin(th);
      let y = heightAt(ex * rim * 0.999, ez * rim * 0.999) - t * depth;
      const n = fbm(ex * 2 + 5, ez * 2 + 1, t * 4, 4);
      r *= 1 + 0.16 * n * Math.min(1, t * 6);
      y += 0.25 * noise3(ex * 3, t * 6, ez * 3) * Math.min(1, t * 5);
      pos.push(ex * r, y, ez * r);
      // strata: grass lip, dark topsoil, lighter soil, rock bands
      const band = Math.sin(y * 3.4 + n * 2.2);
      if (t < 0.035) c.copy(grass);
      else if (t < 0.12) c.copy(soil).lerp(soil2, 0.3 + 0.3 * n);
      else c.copy(soil2).lerp(rock, smooth(0.1, 0.5, t)).lerp(rock2, 0.5 + 0.5 * band > 0.75 ? 0.6 : 0.1);
      c.multiplyScalar(0.92 + 0.16 * noise3(ex * 8, y * 8, ez * 8));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false }));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function buildRocksAndRoots(group) {
  const rand = rng(7);
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#8d877d', roughness: 0.92 });
  const stoneGeo = new THREE.DodecahedronGeometry(1, 1);
  for (let i = 0; i < 16; i++) {
    const th = rand() * TAU, t = 0.15 + rand() * 0.55;
    const rim = rimRadius(th);
    const r = rim * Math.pow(1 - t, 1.25) * 1.02;
    const s = 0.18 + rand() * 0.35;
    const m = new THREE.Mesh(stoneGeo, stoneMat);
    m.position.set(Math.cos(th) * r, -t * 5.2 + 0.1, Math.sin(th) * r);
    m.scale.set(s * (1 + rand() * 0.6), s * 0.7, s);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    m.castShadow = true;
    group.add(m);
  }
  // dangling roots
  const rootMat = new THREE.MeshStandardMaterial({ color: '#6b4a30', roughness: 0.95 });
  for (let i = 0; i < 12; i++) {
    const th = rand() * TAU, t = 0.2 + rand() * 0.5;
    const r = rimRadius(th) * Math.pow(1 - t, 1.25) * 0.97;
    const x = Math.cos(th) * r, z = Math.sin(th) * r, y = -t * 5.2;
    const len = 0.8 + rand() * 1.6;
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const u = k / 5;
      pts.push(new THREE.Vector3(
        x * (1 + 0.04 * u) + Math.sin(u * 4 + i) * 0.12,
        y - u * len,
        z * (1 + 0.04 * u) + Math.cos(u * 3 + i) * 0.12,
      ));
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.035 * (1 - 0.2 * rand()), 5);
    const m = new THREE.Mesh(tube, rootMat);
    m.castShadow = true;
    group.add(m);
  }
}

// Thousands of grass blades swaying in the wind
function buildGrass(count) {
  const blade = new THREE.PlaneGeometry(0.06, 0.3, 1, 4);
  blade.translate(0, 0.15, 0);
  const p = blade.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.3;
    p.setX(i, p.getX(i) * (1 - y * 0.85));
    p.setZ(i, p.getZ(i) + y * y * 0.05);
  }
  blade.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
  const uniforms = { uTime: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vH = uv.y;
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uTime * 1.6 + wp.x * 0.9 + wp.z * 0.7) * 0.5 + sin(uTime * 2.7 + wp.x * 2.1) * 0.25;
        transformed.x += sway * 0.06 * uv.y * uv.y;
        transformed.z += sway * 0.03 * uv.y * uv.y;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.45, 1.15, vH);');
  };

  const mesh = new THREE.InstancedMesh(blade, mat, count);
  const rand = rng(3);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const c = new THREE.Color();
  const { pond, flowerbed } = LAYOUT;
  let n = 0, guard = 0;
  while (n < count && guard++ < count * 6) {
    const th = rand() * TAU, rr = Math.sqrt(rand());
    const r = rimRadius(th) * 0.985 * rr;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r + 0.15) continue;
    if (Math.hypot(x - flowerbed.x, z - flowerbed.z) < flowerbed.r - 0.1) continue;
    e.set((rand() - 0.5) * 0.35, rand() * TAU, (rand() - 0.5) * 0.35);
    q.setFromEuler(e);
    const k = 0.55 + rand() * 0.85;
    s.set(k, k * (0.8 + rand() * 0.6), k);
    v.set(x, heightAt(x, z) - 0.01, z);
    m4.compose(v, q, s);
    mesh.setMatrixAt(n, m4);
    grassColor(x, z, c);
    c.offsetHSL((rand() - 0.5) * 0.03, 0.05, (rand() - 0.5) * 0.08);
    mesh.setColorAt(n, c);
    n++;
  }
  mesh.count = n;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  return { mesh, uniforms };
}

function noiseNormalTexture(size, freq, strength) {
  const data = new Uint8Array(size * size * 4);
  const h = (q, r) => fbm(q, r, 0, 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * freq, v = (y / size) * freq, e = freq / size;
      const nx = -(h(u + e, v) - h(u - e, v)) * strength, ny = -(h(u, v + e) - h(u, v - e)) * strength;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = (nx / l * 0.5 + 0.5) * 255; data[i + 1] = (ny / l * 0.5 + 0.5) * 255; data[i + 2] = (1 / l * 0.5 + 0.5) * 255; data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

function waterNormalTexture() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * 6, v = y / size * 6;
      const h = (q, r) => fbm(q, r, 0, 3);
      const dx = h(u + 0.02, v) - h(u - 0.02, v);
      const dy = h(u, v + 0.02) - h(u, v - 0.02);
      const nx = -dx * 6, ny = -dy * 6, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      data[i] = (nx / l * 0.5 + 0.5) * 255;
      data[i + 1] = (ny / l * 0.5 + 0.5) * 255;
      data[i + 2] = (nz / l * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

function buildPond(group) {
  const { x, z, r } = LAYOUT.pond;
  const normalMap = waterNormalTexture();
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(r * 1.08, 64),
    new THREE.MeshPhysicalMaterial({
      color: '#2a6a72', roughness: 0.03, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.05,
      normalMap, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.93,
      envMapIntensity: 1.3,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(x, -0.2, z);
  water.receiveShadow = true;
  group.add(water);
  // pond bed (seen through the slightly transparent water)
  const bed = new THREE.Mesh(new THREE.CircleGeometry(r * 1.05, 48), new THREE.MeshStandardMaterial({ color: '#3d5a46', roughness: 1 }));
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(x, -0.34, z);
  group.add(bed);
  // pebbles around the bank
  const rand = rng(11);
  const peb = new THREE.SphereGeometry(1, 12, 8);
  const pebMats = ['#a8a196', '#8f877b', '#bdb5a8'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + rand() * 0.2;
    const rr = r * (1.0 + rand() * 0.15);
    const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
    const m = new THREE.Mesh(peb, pebMats[i % 3]);
    const s = 0.08 + rand() * 0.1;
    m.scale.set(s * 1.3, s * 0.6, s);
    m.position.set(px, heightAt(px, pz) - 0.02, pz);
    m.rotation.y = rand() * 3;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }
  // lily pads
  const padMat = new THREE.MeshStandardMaterial({ color: '#4f8a3a', roughness: 0.55, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.18 + rand() * 0.08, 24, 0.3, TAU - 0.5), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = rand() * TAU;
    const a = rand() * TAU, rr = rand() * r * 0.7;
    pad.position.set(x + Math.cos(a) * rr, -0.185, z + Math.sin(a) * rr);
    pad.receiveShadow = true;
    group.add(pad);
  }
  return { water, normalMap };
}

function lumpyBlob(radius, detail, seed, squash = 0.85) {
  let g = new THREE.IcosahedronGeometry(radius, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const k = 1 + 0.22 * fbm(n.x * 2.5 + seed, n.y * 2.5, n.z * 2.5, 3) + 0.06 * noise3(n.x * 9, n.y * 9 + seed, n.z * 9);
    v.multiplyScalar(k);
    v.y *= squash;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

let leafNormal = null;
function foliageMat(color) {
  if (!leafNormal) { leafNormal = noiseNormalTexture(128, 14, 3.5); }
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, normalMap: leafNormal, normalScale: new THREE.Vector2(0.9, 0.9) });
}

// Leaf cards scattered over a foliage blob so it reads as real leaves, not a ball
function addLeaves(parent, blobs, count, seed, palette) {
  const leaf = new THREE.PlaneGeometry(0.13, 0.08);
  leaf.translate(0.05, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(leaf, mat, count);
  const rand = rng(seed);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), n = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1), s = new THREE.Vector3(), c = new THREE.Color(), tw = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const b = blobs[Math.floor(rand() * blobs.length)];
    n.set(rand() * 2 - 1, rand() * 1.6 - 0.5, rand() * 2 - 1).normalize();
    p.copy(n).multiplyScalar(b.r * (0.92 + rand() * 0.18)).add(b.pos);
    q.setFromUnitVectors(up, n);
    tw.setFromAxisAngle(n, rand() * Math.PI * 2);
    q.premultiply(tw);
    const k = 0.7 + rand() * 0.8;
    s.set(k, k, k);
    m4.compose(p, q, s);
    mesh.setMatrixAt(i, m4);
    c.set(palette[Math.floor(rand() * palette.length)]).offsetHSL(0, 0, (rand() - 0.5) * 0.08);
    mesh.setColorAt(i, c);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function buildBush(px, pz, seed) {
  const group = new THREE.Group();
  const rand = rng(seed);
  const mat = foliageMat('#33592a');
  const mat2 = foliageMat('#3f6a2e');
  const lumps = 7;
  const blobs = [];
  for (let i = 0; i < lumps; i++) {
    const a = (i / lumps) * TAU + rand();
    const rr = i === 0 ? 0 : 0.35 + rand() * 0.25;
    const s = i === 0 ? 0.62 : 0.38 + rand() * 0.2;
    const m = new THREE.Mesh(lumpyBlob(s, 3, seed + i), i % 2 ? mat : mat2);
    m.position.set(Math.cos(a) * rr, s * 0.75 + (i === 0 ? 0.15 : 0), Math.sin(a) * rr);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    blobs.push({ pos: m.position.clone(), r: s });
  }
  addLeaves(group, blobs, 520, seed + 5, ['#3e6e2b', '#4f7f34', '#5c8c3a', '#36602a', '#6a9440']);
  // a few red berries for life
  const berryMat = new THREE.MeshStandardMaterial({ color: '#c8323a', roughness: 0.3 });
  const berry = new THREE.SphereGeometry(0.045, 10, 8);
  for (let i = 0; i < 6; i++) {
    const a = rand() * TAU;
    const b = new THREE.Mesh(berry, berryMat);
    b.position.set(Math.cos(a) * 0.62, 0.45 + rand() * 0.5, Math.sin(a) * 0.62);
    group.add(b);
  }
  group.position.set(px, heightAt(px, pz) - 0.05, pz);
  return group;
}

function buildTree(px, pz) {
  const group = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ color: '#6e4b33', roughness: 0.95 });
  const trunkG = new THREE.CylinderGeometry(0.16, 0.28, 2.0, 12, 6);
  const tp = trunkG.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i);
    tp.setX(i, tp.getX(i) + Math.sin(y * 1.7) * 0.06);
  }
  trunkG.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkG, bark);
  trunk.position.y = 1.0;
  trunk.castShadow = true;
  group.add(trunk);
  const leaf = [foliageMat('#3a6529'), foliageMat('#46722f')];
  const rand = rng(21);
  const blobs = [];
  const crown = [[0, 2.55, 0, 1.0], [-0.65, 2.2, 0.1, 0.72], [0.7, 2.25, -0.05, 0.7], [0.1, 2.15, 0.6, 0.66], [-0.1, 3.05, -0.2, 0.65]];
  crown.forEach(([x, y, z, s], i) => {
    const m = new THREE.Mesh(lumpyBlob(s, 3, 40 + i, 0.9), leaf[i % 2]);
    m.position.set(x, y, z);
    m.rotation.y = rand() * 3;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    blobs.push({ pos: m.position.clone(), r: s });
  });
  addLeaves(group, blobs, 1400, 99, ['#3f7230', '#4d8034', '#5b8e3a', '#355f28', '#6b9a42']);
  group.position.set(px, heightAt(px, pz) - 0.05, pz);
  return group;
}

// Tiny wildflowers in the grass: daisies, buttercups, a few violets
function buildWildflowers(count) {
  const petals = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU;
    const p = new THREE.SphereGeometry(1, 8, 6);
    p.scale(0.045, 0.012, 0.022);
    p.translate(0.04, 0, 0);
    p.rotateY(a);
    petals.push(p);
  }
  const center = new THREE.SphereGeometry(0.022, 8, 6);
  center.scale(1, 0.6, 1);
  center.translate(0, 0.01, 0);
  const stem = new THREE.CylinderGeometry(0.006, 0.008, 0.22, 4);
  stem.translate(0, -0.11, 0);
  const paint = (g, c) => { const col = new THREE.Color(c); const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const geo = mergeGeometries([...petals.map((p) => paint(p, '#ffffff')), paint(center, '#f2c230'), paint(stem, '#4d7a30')]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const rand = rng(77);
  const tints = ['#ffffff', '#ffffff', '#fff6d6', '#ffe14d', '#ffd23a', '#c9b6ff', '#ffc4d6'];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  const { pond, flowerbed } = LAYOUT;
  let n = 0, guard = 0;
  while (n < count && guard++ < count * 10) {
    // flowers grow in little drifts, not evenly
    const th = rand() * TAU, rr = Math.sqrt(rand());
    const r = rimRadius(th) * 0.93 * rr;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    if (fbm(x * 0.5 + 9, z * 0.5 + 2, 0, 2) < 0.02) continue;
    if (Math.hypot(x - pond.x, z - pond.z) < pond.r + 0.3) continue;
    if (Math.hypot(x - flowerbed.x, z - flowerbed.z) < flowerbed.r + 0.1) continue;
    e.set((rand() - 0.5) * 0.4, rand() * TAU, (rand() - 0.5) * 0.4);
    q.setFromEuler(e);
    const k = 0.8 + rand() * 0.6;
    s.set(k, k, k);
    v.set(x, heightAt(x, z) + 0.2 * k, z);
    m4.compose(v, q, s);
    mesh.setMatrixAt(n, m4);
    c.set(tints[Math.floor(rand() * tints.length)]);
    mesh.setColorAt(n, c);
    n++;
  }
  mesh.count = n;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function buildBedDetails(group) {
  const { x, z, r } = LAYOUT.flowerbed;
  const rand = rng(31);
  const clodMat = new THREE.MeshStandardMaterial({ color: '#4b3221', roughness: 1 });
  const clod = new THREE.DodecahedronGeometry(1, 0);
  for (let i = 0; i < 40; i++) {
    const a = rand() * TAU, rr = Math.sqrt(rand()) * r * 0.9;
    const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
    const m = new THREE.Mesh(clod, clodMat);
    const s = 0.03 + rand() * 0.05;
    m.scale.set(s, s * 0.6, s);
    m.position.set(px, heightAt(px, pz), pz);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    m.receiveShadow = true;
    group.add(m);
  }
  // a wooden edge around the bed
  const edgeMat = new THREE.MeshStandardMaterial({ color: '#8a6342', roughness: 0.85 });
  const post = new THREE.CylinderGeometry(0.05, 0.055, 0.18, 8);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    const px = x + Math.cos(a) * (r + 0.05), pz = z + Math.sin(a) * (r + 0.05);
    const m = new THREE.Mesh(post, edgeMat);
    m.position.set(px, heightAt(px, pz) + 0.06, pz);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }
}

function buildCloudSea() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#f4f8ff', emissiveIntensity: 0.38 });
  const rand = rng(5);
  const puff = new THREE.SphereGeometry(1, 20, 14);
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    const c = new THREE.Group();
    const parts = 5 + Math.floor(rand() * 4);
    for (let k = 0; k < parts; k++) {
      const m = new THREE.Mesh(puff, mat);
      const s = 0.9 + rand() * 1.3;
      m.scale.set(s * 1.3, s * 0.75, s);
      m.position.set((k - parts / 2) * 1.1 + rand() * 0.5, rand() * 0.6, rand() * 0.8);
      c.add(m);
    }
    const below = i < 18;
    // below: a sea of clouds under the island. Above: only far behind it,
    // never between the camera (+z) and the island.
    const a = below ? rand() * TAU : Math.PI * (1.15 + rand() * 0.7);
    const rr = below ? 8 + rand() * 14 : 16 + rand() * 10;
    c.position.set(Math.cos(a) * rr, below ? -8 - rand() * 3.5 : -2 + rand() * 4, Math.sin(a) * rr);
    const k = below ? 1.2 + rand() : 0.7 + rand() * 0.6;
    c.scale.setScalar(k);
    c.rotation.y = rand() * TAU;
    group.add(c);
    clouds.push(c);
  }
  return { group, clouds, mat };
}

// Invisible shapes the finger actually hits. Bigger than what you see.
function hitShape(x, z, r, h, id) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), new THREE.MeshBasicMaterial({ visible: false }));
  m.position.set(x, heightAt(x, z) + h / 2 - 0.2, z);
  m.userData.zone = id;
  return m;
}

export function buildIsland(scene, { grassCount = 9000 } = {}) {
  const root = new THREE.Group();
  root.name = 'island';
  scene.add(root);

  const top = buildTop();
  const under = buildUnderside();
  root.add(top, under);
  buildRocksAndRoots(root);

  const grass = buildGrass(grassCount);
  root.add(grass.mesh);
  root.add(buildWildflowers(Math.round(grassCount / 30)));
  buildBedDetails(root);

  const pond = buildPond(root);

  const bushes = LAYOUT.bushes.map((b, i) => {
    const bush = buildBush(b.x, b.z, 100 + i * 17);
    root.add(bush);
    return bush;
  });
  const tree = buildTree(LAYOUT.tree.x, LAYOUT.tree.z);
  root.add(tree);

  const sea = buildCloudSea();
  scene.add(sea.group);

  // hit zones
  const hits = new THREE.Group();
  hits.add(hitShape(LAYOUT.flowerbed.x, LAYOUT.flowerbed.z, LAYOUT.flowerbed.r + 0.3, 1.2, 'flowerbed'));
  hits.add(hitShape(LAYOUT.pond.x, LAYOUT.pond.z, LAYOUT.pond.r + 0.3, 1.0, 'pond'));
  LAYOUT.bushes.forEach((b, i) => hits.add(hitShape(b.x, b.z, 1.0, 2.0, `bush${i}`)));
  hits.add(hitShape(LAYOUT.tree.x, LAYOUT.tree.z, 1.1, 3.6, 'tree'));
  root.add(hits);
  top.userData.zone = 'ground';

  const objects = { flowerbed: null, pond: pond.water, tree };
  bushes.forEach((b, i) => { objects[`bush${i}`] = b; });

  let t = 0;
  function update(dt) {
    t += dt;
    grass.uniforms.uTime.value = t;
    pond.normalMap.offset.set(t * 0.02, t * 0.013);
    sea.group.rotation.y = t * 0.006;
    sea.clouds.forEach((c, i) => { c.position.y += Math.sin(t * 0.3 + i) * 0.0008; });
    root.position.y = Math.sin(t * 0.45) * 0.06; // the island gently floats
  }

  return { root, top, hits, objects, update, grass, pond, sea };
}
