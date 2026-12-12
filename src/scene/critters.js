import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Things that appear when tapped: flowers, peekaboo animals, fish, apples, butterflies.
// Animals are soft felt toys: rounded shapes with a fuzzy sheen, no human faces.

const felt = (color, sheen = '#ffffff') => new THREE.MeshPhysicalMaterial({
  color, roughness: 0.88, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(sheen),
});

function sph(r, sx = 1, sy = 1, sz = 1, seg = 24) {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
  g.scale(sx, sy, sz);
  return g;
}

// ---------- flowers
const petalMats = new Map();
function petalMat(color) {
  if (!petalMats.has(color)) {
    const c = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.18);
    petalMats.set(color, new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.55, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide }));
  }
  return petalMats.get(color);
}
let petalGeo = null, coreGeo = null, stemGeo = null, leafGeo = null;
const coreMat = new THREE.MeshStandardMaterial({ color: '#f2b62a', roughness: 0.7 });
const stemMat = new THREE.MeshStandardMaterial({ color: '#4c7a30', roughness: 0.8 });

export function makeFlower(color) {
  if (!petalGeo) {
    const petals = [];
    for (let k = 0; k < 6; k++) {
      const p = sph(1, 0.11, 0.022, 0.055, 12);
      p.translate(0.1, 0.012, 0);
      p.rotateZ(0.18);
      p.rotateY((k / 6) * Math.PI * 2);
      petals.push(p);
    }
    petalGeo = mergeGeometries(petals);
    coreGeo = sph(0.045, 1, 0.55, 1, 14);
    stemGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.42, 6); stemGeo.translate(0, -0.21, 0);
    leafGeo = sph(1, 0.09, 0.012, 0.035, 10); leafGeo.translate(0.08, 0, 0);
  }
  const g = new THREE.Group();
  const head = new THREE.Group();
  const petals = new THREE.Mesh(petalGeo, petalMat(color));
  const core = new THREE.Mesh(coreGeo, coreMat);
  head.add(petals, core);
  head.rotation.x = -0.25;
  const stem = new THREE.Mesh(stemGeo, stemMat);
  const l1 = new THREE.Mesh(leafGeo, stemMat); l1.position.y = -0.28; l1.rotation.z = 0.5;
  const l2 = new THREE.Mesh(leafGeo, stemMat); l2.position.y = -0.22; l2.rotation.set(0, Math.PI, 0.5);
  head.position.y = 0.42;
  stem.position.y = 0.42;
  l1.position.y += 0.42; l2.position.y += 0.42;
  g.add(head, stem, l1, l2);
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  g.userData.head = head;
  return g;
}

// ---------- peekaboo animals (heads that pop up over a bush)
const EYE = new THREE.MeshStandardMaterial({ color: '#1b1612', roughness: 0.12 });
const SHINE = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const NOSE = new THREE.MeshStandardMaterial({ color: '#2a1f1b', roughness: 0.3 });
const CHEEK = new THREE.MeshStandardMaterial({ color: '#f2a0a6', roughness: 0.9, transparent: true, opacity: 0.7 });

const ANIMALS = {
  pig: { fur: '#f7b8c4', muzzle: '#f49aab', ear: '#f7b8c4', inner: '#ee8fa2' },
  cat: { fur: '#e3a25c', muzzle: '#fbefe0', ear: '#e3a25c', inner: '#f3b9b0' },
  rabbit: { fur: '#f3efe8', muzzle: '#ffffff', ear: '#f3efe8', inner: '#f5c2c6' },
  bear: { fur: '#8c5d3c', muzzle: '#d9b48f', ear: '#8c5d3c', inner: '#c79670' },
};
export const ANIMAL_ORDER = ['pig', 'cat', 'rabbit', 'bear'];

export function makeAnimal(kind) {
  const a = ANIMALS[kind];
  const fur = felt(a.fur), muzzleM = felt(a.muzzle), earM = felt(a.ear);
  const g = new THREE.Group();
  const head = new THREE.Mesh(sph(0.36, 1.05, 0.95, 0.95, 32), fur);
  g.add(head);
  if (kind === 'pig') {
    // a round flat snout with two nostrils
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.12, 28), muzzleM);
    snout.rotation.x = Math.PI / 2; snout.scale.set(1.15, 1, 0.85);
    snout.position.set(0, -0.08, 0.36);
    g.add(snout);
    for (const s of [-1, 1]) {
      const hole = new THREE.Mesh(sph(0.025, 0.8, 1.3, 0.5), new THREE.MeshStandardMaterial({ color: '#b95c70', roughness: 0.6 }));
      hole.position.set(s * 0.05, -0.08, 0.42);
      g.add(hole);
    }
  } else {
    const muzzle = new THREE.Mesh(sph(0.17, 1.25, 0.85, 0.9), muzzleM);
    muzzle.position.set(0, -0.09, 0.27);
    g.add(muzzle);
    const nose = new THREE.Mesh(sph(0.05, 1.3, 0.9, 0.9), kind === 'rabbit' || kind === 'cat' ? new THREE.MeshStandardMaterial({ color: '#e98a93', roughness: 0.4 }) : NOSE);
    nose.position.set(0, -0.03, 0.42);
    g.add(nose);
  }
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(sph(0.045, 1, 1.15, 0.8), EYE);
    eye.position.set(s * 0.13, 0.06, 0.31);
    const shine = new THREE.Mesh(sph(0.013), SHINE);
    shine.position.set(s * 0.13 + 0.015, 0.085, 0.345);
    const cheek = new THREE.Mesh(sph(0.06, 1.3, 0.8, 0.5), CHEEK);
    cheek.position.set(s * 0.22, -0.08, 0.27);
    g.add(eye, shine, cheek);
    let ear;
    if (kind === 'pig') {
      // small ears that point up and flop forward at the tip
      ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 16), earM);
      ear.position.set(s * 0.22, 0.31, 0.02); ear.rotation.set(0.55, 0, -s * 0.35);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.12, 12), felt(a.inner));
      inner.position.set(0, -0.02, 0.04); ear.add(inner);
    } else if (kind === 'cat') {
      ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 16), earM);
      ear.position.set(s * 0.2, 0.33, -0.02); ear.rotation.z = -s * 0.3;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 12), felt(a.inner));
      inner.position.set(0, -0.02, 0.04); ear.add(inner);
    } else if (kind === 'rabbit') {
      ear = new THREE.Mesh(sph(0.1, 0.75, 2.6, 0.45), earM);
      ear.position.set(s * 0.13, 0.52, -0.03); ear.rotation.z = -s * 0.15;
      const inner = new THREE.Mesh(sph(0.06, 0.7, 2.4, 0.3), felt(a.inner));
      inner.position.set(0, 0, 0.03); ear.add(inner);
    } else {
      ear = new THREE.Mesh(sph(0.11, 1, 1, 0.6), earM);
      ear.position.set(s * 0.27, 0.27, -0.02);
      const inner = new THREE.Mesh(sph(0.06, 1, 1, 0.4), felt(a.inner));
      inner.position.set(0, 0, 0.05); ear.add(inner);
    }
    g.add(ear);
  }
  // two little paws gripping the bush top
  for (const s of [-1, 1]) {
    const paw = new THREE.Mesh(sph(0.08, 1.2, 0.8, 1), fur);
    paw.position.set(s * 0.24, -0.36, 0.22);
    g.add(paw);
  }
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}

// ---------- fish that jumps out of the pond
export function makeFish() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(sph(0.12, 1.6, 0.85, 0.6), new THREE.MeshPhysicalMaterial({ color: '#ff8a3d', roughness: 0.35, clearcoat: 0.8 }));
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 12), new THREE.MeshPhysicalMaterial({ color: '#ffb36b', roughness: 0.4 }));
  tail.rotation.z = Math.PI / 2; tail.position.x = -0.22; tail.scale.z = 0.3;
  const eye = new THREE.Mesh(sph(0.018), EYE); eye.position.set(0.13, 0.03, 0.05);
  const eye2 = eye.clone(); eye2.position.z = -0.05;
  g.add(body, tail, eye, eye2);
  return g;
}

// ---------- apple
export function makeApple() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(sph(0.14, 1.05, 0.95, 1.05), new THREE.MeshPhysicalMaterial({ color: '#d2303a', roughness: 0.3, clearcoat: 0.6 }));
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.07, 5), new THREE.MeshStandardMaterial({ color: '#5a3b22' }));
  stem.position.y = 0.15;
  const leaf = new THREE.Mesh(sph(1, 0.05, 0.01, 0.025, 10), stemMat);
  leaf.position.set(0.04, 0.17, 0); leaf.rotation.z = 0.4;
  g.add(body, stem, leaf);
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}

// ---------- butterfly
export function makeButterfly(color) {
  const g = new THREE.Group();
  const wingGeo = sph(1, 0.12, 0.01, 0.09, 12); wingGeo.translate(0.1, 0, 0);
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.15), roughness: 0.6, side: THREE.DoubleSide });
  const left = new THREE.Mesh(wingGeo, m), right = new THREE.Mesh(wingGeo, m);
  right.rotation.y = Math.PI;
  const body = new THREE.Mesh(sph(0.015, 1, 1, 5), NOSE); body.rotation.x = Math.PI / 2;
  g.add(left, right, body);
  g.userData.wings = [left, right];
  return g;
}
