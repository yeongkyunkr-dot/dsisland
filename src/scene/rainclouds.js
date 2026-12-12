import * as THREE from 'three';
import { heightAt } from './island.js';

// Cloud zone: two puffy clouds float over the island.
// Tap one -> it rains softly under it (a few flowers drink and grow).
// Together -> the rain stops and a rainbow arches over the island.

const SPOTS = [
  { x: -4.3, y: 2.55, z: 0.1 },
  { x: 4.4, y: 2.65, z: -0.2 },
];

const SKYBLUE = new THREE.Color(0.9, 0.95, 1.0);

export function createCloudZone(root, { fx, audio, bubbles, tint }) {
  const puff = new THREE.SphereGeometry(1, 22, 16);
  const clouds = SPOTS.map((s, i) => {
    const mat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 1, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.6, emissive: '#f4f8ff', emissiveIntensity: 0.1 });
    const g = new THREE.Group();
    for (const [x, y, z, r] of [[0, 0, 0, 0.55], [0.5, -0.08, 0.05, 0.42], [-0.5, -0.1, 0, 0.4], [0.2, 0.28, -0.05, 0.4], [-0.25, 0.22, 0.08, 0.36]]) {
      const m = new THREE.Mesh(puff, mat);
      m.position.set(x, y, z);
      m.scale.set(r * 1.2, r * 0.85, r);
      m.castShadow = true;
      g.add(m);
    }
    // a sleepy little face, so it reads as a friend you can poke, not sky
    const eyeM = new THREE.MeshBasicMaterial({ color: '#4a4058' });
    const blushM = new THREE.MeshLambertMaterial({ color: '#f4a3a8', transparent: true, opacity: 0.8 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), eyeM);
      eye.position.set(sx * 0.17, 0.0, 0.535);
      eye.scale.set(1, 1.25, 0.5);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), blushM);
      blush.position.set(sx * 0.3, -0.12, 0.475);
      blush.scale.set(1.2, 0.6, 0.3);
      g.add(eye, blush);
    }
    g.position.set(s.x, s.y, s.z);
    g.scale.setScalar(1.25);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.scale.set(1.25, 0.85, 1);
    hit.userData.zone = `cloud${i}`;
    g.add(hit);
    root.add(g);
    return { g, mat, hit, base: new THREE.Vector3(s.x, s.y, s.z), rain: 0, phase: i * 2.1 };
  });

  // rain: short, soft blue streaks under each cloud (instanced so they read on a tablet)
  const N = 70;
  const streak = new THREE.CapsuleGeometry(0.018, 0.16, 3, 6);
  const rainSets = clouds.map((c) => {
    const mat = new THREE.MeshBasicMaterial({ color: '#7fb6e6', transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.InstancedMesh(streak, mat, N);
    mesh.frustumCulled = false;
    mesh.visible = false;
    root.add(mesh);
    const drops = Array.from({ length: N }, () => ({ x: (Math.random() - 0.5) * 2.0, z: (Math.random() - 0.5) * 1.2, y: Math.random() }));
    return { mesh, mat, drops, c };
  });
  const dm = new THREE.Object3D();

  // rainbow: six soft arcs over the island
  const rainbow = new THREE.Group();
  rainbow.position.set(0, -0.4, -2.2);
  const arcs = ['#ef7b7b', '#f6ad62', '#f6d867', '#86cf83', '#73b9e8', '#9a92e0'].map((c, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(5.2 - i * 0.22, 0.12, 10, 90, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false }));
    rainbow.add(m);
    return m;
  });
  root.add(rainbow);
  let rainbowT = 0;

  function tap(e, big) {
    const i = Number(e.zone.slice(5));
    const c = clouds[i];
    fx.bounce(c.g, e.palm ? 1.4 : 1);
    audio.rustle();
    if (big) {
      for (const k of clouds) k.rain = 0;
      rainbowT = 8;
      audio.voice('rainbow', { priority: true });
      bubbles.say('무지개!', new THREE.Vector3(0, 4.2, -2.2).applyMatrix4(root.matrixWorld), { dy: 0 });
      return;
    }
    c.rain = 3.2;
    audio.voice('rain');
    bubbles.say('똑똑', c.g, { dy: 0.8 });
    for (let k = 0; k < 6; k++) setTimeout(() => audio.drip && audio.drip(), 150 + k * 260);
  }

  let time = 0;
  function update(dt, grow) {
    time += dt;
    rainbowT = Math.max(0, rainbowT - dt);
    const rbTarget = rainbowT > 0 ? Math.min(1, rainbowT / 1.5) : 0;
    arcs.forEach((a, i) => { a.material.opacity += ((rbTarget * 0.75) - a.material.opacity) * Math.min(1, dt * (1.2 + i * 0.15)); });
    rainbow.visible = arcs[0].material.opacity > 0.01;

    clouds.forEach((c, i) => {
      c.g.position.set(c.base.x + Math.sin(time * 0.25 + c.phase) * 0.35, c.base.y + Math.sin(time * 0.5 + c.phase) * 0.08, c.base.z);
      c.rain = Math.max(0, c.rain - dt);
      const grey = Math.min(1, c.rain * 1.5);
      // follow the time-of-day tint of the cloud sea, greyer while raining
      c.mat.color.copy(tint.color).multiply(SKYBLUE).multiplyScalar(1 - grey * 0.27);
      c.mat.emissive.copy(tint.emissive);
      c.mat.emissiveIntensity = tint.emissiveIntensity * 0.3 * (1 - grey * 0.6);
      const r = rainSets[i];
      r.mat.opacity += ((c.rain > 0 ? 0.95 : 0) - r.mat.opacity) * Math.min(1, dt * 4);
      r.mesh.visible = r.mat.opacity > 0.01;
      if (r.mesh.visible) {
        const top = c.g.position.y - 0.35;
        r.drops.forEach((d, k) => {
          d.y += dt * 1.5;
          if (d.y > 1) {
            d.y -= 1; d.x = (Math.random() - 0.5) * 2.0; d.z = (Math.random() - 0.5) * 1.2;
            // when a drop lands, sometimes a flower drinks and grows
            if (c.rain > 0.5 && Math.random() < 0.015 && grow) grow(c.g.position.x + d.x, c.g.position.z + d.z);
          }
          const x = c.g.position.x + d.x, z = c.g.position.z + d.z;
          const ground = heightAt(x, z);
          dm.position.set(x, top - d.y * (top - ground), z);
          dm.updateMatrix();
          r.mesh.setMatrixAt(k, dm.matrix);
        });
        r.mesh.instanceMatrix.needsUpdate = true;
      }
    });
  }

  return { hits: clouds.map((c) => c.hit), tap, update, clouds };
}
