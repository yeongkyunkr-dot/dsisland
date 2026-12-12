import * as THREE from 'three';
import { LAYOUT, heightAt } from './island.js';
import { SEATS } from '../input/touch.js';

// Animal friends: one per seat, sitting on the rim nearest that side of the screen.
// Yellow duck (top), sky whale (right), coral puppy (bottom), green turtle (left).
// Soft clay/felt toys built from basic shapes. When their baby taps, they clap;
// on a shared moment all four dance; at night they fall asleep.
// Also: the duck family that lives on the pond.

const felt = (color, sheen = '#ffffff') => new THREE.MeshPhysicalMaterial({
  color, roughness: 0.85, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(sheen),
});
const shade = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(k > 0 ? '#ffffff' : '#000000'), Math.abs(k));

function ell(r, sx = 1, sy = 1, sz = 1, seg = 28) {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
  g.scale(sx, sy, sz);
  return g;
}
const EYE = new THREE.MeshStandardMaterial({ color: '#1b1612', roughness: 0.12 });
const SHINE = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const CHEEK = new THREE.MeshStandardMaterial({ color: '#f29a9a', roughness: 0.9, transparent: true, opacity: 0.55 });
const BEAK = felt('#f39a3b');

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

// eyes on the +z face of a head; returns the eye meshes (for sleeping)
function eyes(head, y, z, sep, r = 0.045) {
  const out = [];
  for (const s of [-1, 1]) {
    const e = mesh(ell(r, 1, 1.2, 0.7), EYE, s * sep, y, z);
    const sh = mesh(ell(r * 0.32), SHINE, r * 0.35, r * 0.4, r * 0.55);
    e.add(sh);
    head.add(e);
    out.push(e);
    head.add(mesh(ell(r * 1.3, 1.3, 0.8, 0.4), CHEEK, s * (sep + r * 1.6), y - r * 2.2, z - r * 0.6));
  }
  return out;
}

function zzzSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.font = 'bold 92px "Jua", system-ui, sans-serif';
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.fillText('z', 64, 96);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  s.scale.setScalar(0.45);
  s.visible = false;
  return s;
}

// ---------- the four friends. Each returns { group, body, arms:[L,R], eyes, headY }
function makeDuck(color) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const m = felt(color);
  body.add(mesh(ell(0.38, 1.05, 0.85, 1.15), m, 0, 0.36, 0));
  const tail = mesh(new THREE.ConeGeometry(0.12, 0.26, 16), m, 0, 0.5, -0.42); tail.rotation.x = -1.0; body.add(tail);
  const head = new THREE.Group(); head.position.set(0, 0.86, 0.12); body.add(head);
  head.add(mesh(ell(0.27), m));
  head.add(mesh(ell(0.12, 1.25, 0.45, 1.1), BEAK, 0, -0.04, 0.27));
  const e = eyes(head, 0.06, 0.22, 0.11, 0.042);
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.36, 0.48, 0.02);
    const w = mesh(ell(0.2, 0.35, 0.75, 1.0), m, s * 0.04, -0.08, 0); pivot.add(w);
    body.add(pivot); return pivot;
  });
  for (const s of [-1, 1]) body.add(mesh(ell(0.09, 1.3, 0.4, 1.4), BEAK, s * 0.14, 0.03, 0.12));
  return { group: g, body, head, arms, eyes: e, headY: 1.25, call: '꽥꽥' };
}

function makeWhale(color) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const m = felt(color), belly = felt(shade(color, 0.65));
  body.add(mesh(ell(0.46, 1.0, 0.78, 1.1), m, 0, 0.38, 0));
  body.add(mesh(ell(0.4, 0.85, 0.55, 0.9), belly, 0, 0.26, 0.12));
  const tail = new THREE.Group(); tail.position.set(0, 0.5, -0.5); tail.rotation.x = -0.6; body.add(tail);
  for (const s of [-1, 1]) { const f = mesh(ell(0.17, 1.2, 0.25, 0.7), m, s * 0.15, 0.05, -0.06); f.rotation.y = s * 0.5; tail.add(f); }
  const head = new THREE.Group(); head.position.set(0, 0.48, 0.38); body.add(head);
  const e = eyes(head, 0.06, 0.1, 0.2, 0.045);
  const spout = new THREE.Group(); spout.position.set(0, 0.7, 0.05); body.add(spout);
  const water = new THREE.MeshPhysicalMaterial({ color: '#d6f1ff', roughness: 0.1, transparent: true, opacity: 0.8 });
  spout.add(mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.3, 10), water, 0, 0.15, 0));
  for (const [dx, dy, r] of [[0, 0.34, 0.07], [-0.1, 0.36, 0.055], [0.1, 0.36, 0.055], [-0.17, 0.28, 0.045], [0.17, 0.28, 0.045]]) spout.add(mesh(ell(r), water, dx, dy, 0));
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.42, 0.28, 0.12);
    const f = mesh(ell(0.16, 0.35, 0.22, 0.75), m, s * 0.1, 0, 0); f.rotation.y = s * -0.5; pivot.add(f);
    body.add(pivot); return pivot;
  });
  return { group: g, body, head, arms, eyes: e, headY: 1.1, spout, call: '뿌우' };
}

function makePuppy(color) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const m = felt(color), white = felt('#fbf3ea'), dark = felt('#2a1f1b'), earM = felt(shade(color, -0.3));
  body.add(mesh(ell(0.31, 1.0, 1.0, 0.95), m, 0, 0.36, 0));
  body.add(mesh(ell(0.2, 0.9, 1.0, 0.6), white, 0, 0.34, 0.17));
  // short tail that sticks up and wags
  const tail = new THREE.Group(); tail.position.set(0, 0.42, -0.28); body.add(tail);
  const t = mesh(ell(0.07, 0.8, 1.9, 0.8), m, 0, 0.1, -0.03); t.rotation.x = -0.5; tail.add(t);
  const head = new THREE.Group(); head.position.set(0, 0.86, 0.02); body.add(head);
  head.add(mesh(ell(0.3, 1.08, 0.95, 0.95), m));
  // round muzzle and a big dark nose: reads as a puppy, not a fox
  head.add(mesh(ell(0.15, 1.2, 0.85, 0.9), white, 0, -0.09, 0.22));
  head.add(mesh(ell(0.055, 1.3, 0.9, 0.9), dark, 0, -0.03, 0.36));
  head.add(mesh(ell(0.04, 1.2, 0.5, 0.6), felt('#f08a95'), 0, -0.17, 0.3)); // little tongue
  // floppy ears hanging down the sides
  const ears = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.25, 0.16, 0); head.add(pivot);
    const ear = mesh(ell(0.12, 0.65, 1.5, 0.45), earM, s * 0.06, -0.14, 0); ear.rotation.z = s * 0.3; pivot.add(ear);
    return pivot;
  });
  const e = eyes(head, 0.06, 0.25, 0.12, 0.045);
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.23, 0.5, 0.12);
    const p = mesh(ell(0.08, 0.9, 1.5, 0.9), m, s * 0.02, -0.1, 0.04); pivot.add(p);
    p.add(mesh(ell(0.065), white, 0, -0.09, 0));
    body.add(pivot); return pivot;
  });
  for (const s of [-1, 1]) body.add(mesh(ell(0.1, 1, 0.6, 1.3), white, s * 0.15, 0.06, 0.12));
  return { group: g, body, head, arms, eyes: e, headY: 1.35, tail, ears, call: '멍멍' };
}

function makeTurtle(color) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const skin = felt(shade(color, 0.35)), shell = felt(shade(color, -0.25)), plate = felt(color);
  const s0 = mesh(ell(0.42, 1.0, 0.62, 1.1), shell, 0, 0.28, -0.02); body.add(s0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = mesh(ell(0.11, 1, 0.35, 1), plate, Math.cos(a) * 0.24, 0.47, Math.sin(a) * 0.26 - 0.02);
    p.lookAt(Math.cos(a) * 0.6, 1.4, Math.sin(a) * 0.6); body.add(p);
  }
  body.add(mesh(ell(0.13, 1, 0.4, 1), plate, 0, 0.55, -0.02));
  body.add(mesh(ell(0.4, 1.0, 0.3, 1.08), skin, 0, 0.12, -0.02));
  const head = new THREE.Group(); head.position.set(0, 0.42, 0.5); body.add(head);
  head.add(mesh(ell(0.2, 1.0, 0.9, 1.1), skin));
  const e = eyes(head, 0.05, 0.17, 0.09, 0.038);
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.3, 0.16, 0.25);
    const l = mesh(ell(0.1, 0.8, 0.55, 1.3), skin, s * 0.06, 0, 0.04); pivot.add(l);
    body.add(pivot); return pivot;
  });
  for (const s of [-1, 1]) body.add(mesh(ell(0.1, 0.8, 0.5, 1.2), skin, s * 0.3, 0.08, -0.32));
  body.add(mesh(ell(0.06, 0.8, 0.6, 1.5), skin, 0, 0.14, -0.5));
  return { group: g, body, head, arms, eyes: e, headY: 0.95, call: '엉금엉금' };
}

const MAKERS = [makeDuck, makeWhale, makePuppy, makeTurtle];
// seat order: top, right, bottom, left -> spots on the rim (x, z)
const SPOTS = [
  { x: -0.95, z: -4.55 },
  { x: 4.75, z: 1.15 },
  { x: 0.35, z: 4.6 },
  { x: -4.65, z: 0.55 },
];

export const FRIEND_SPOTS = SPOTS;

export function createFriends(root, fx) {
  const friends = SEATS.map((seat, i) => {
    const f = MAKERS[i](seat.color);
    const { x, z } = SPOTS[i];
    f.group.position.set(x, heightAt(x, z) - 0.02, z);
    // face the viewer, turned a little toward the island's middle
    f.group.rotation.y = Math.atan2(-x, 9 - z) * 0.7;
    f.group.scale.setScalar(1.3);
    // a soft disc of the seat's color under the friend
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), new THREE.MeshStandardMaterial({ color: seat.color, roughness: 0.9, transparent: true, opacity: 0.55, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.03; disc.renderOrder = 2;
    f.group.add(disc);
    f.zzz = zzzSprite(); f.zzz.position.set(0.25, f.headY + 0.2, 0); f.group.add(f.zzz);
    f.group.traverse((m) => { if (m.isMesh && m !== disc) { m.castShadow = true; m.receiveShadow = true; } });
    // invisible, bigger tap target
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.8, 16), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.8; hit.userData.zone = `friend${i}`;
    f.group.add(hit);
    f.hit = hit;
    f.seat = seat;
    f.anim = null; // { kind, t, life }
    f.asleep = false;
    f.phase = i * 1.7;
    root.add(f.group);
    return f;
  });

  function clap(i, strength = 1) {
    const f = friends[i];
    if (!f || f.asleep) return;
    f.anim = { kind: 'clap', t: 0, life: 1.0, strength };
  }
  function dance(delay = 0) {
    friends.forEach((f, i) => { if (!f.asleep) f.anim = { kind: 'dance', t: -delay - i * 0.12, life: 5.5, strength: 1 }; });
  }
  function stretch() { friends.forEach((f, i) => { f.anim = { kind: 'stretch', t: -i * 0.4, life: 2.2, strength: 1 }; }); }
  function sleep(i, on) {
    const f = friends[i];
    f.asleep = on;
    f.zzz.visible = on;
    if (on) f.anim = null;
  }

  // Every frame: work out the pose the friend should be in, then ease the real
  // pose toward it. Nothing ever jumps: a dance that ends, a clap that restarts
  // mid-hop, falling asleep or waking up all glide.
  const KEYS = ['py', 'rx', 'ry', 'rz', 'sx', 'sy', 'hx', 'hy', 'a0x', 'a0z', 'a1x', 'a1z'];
  const smooth = (u) => u * u * (3 - 2 * u);
  friends.forEach((f) => { f.pose = Object.fromEntries(KEYS.map((k) => [k, k === 'sx' || k === 'sy' ? 1 : 0])); f.sleepAmt = 0; });
  let time = 0;
  function update(dt) {
    time += dt;
    const ease = 1 - Math.exp(-dt * 16);
    for (const f of friends) {
      // sleep fades in and out over about a second
      f.sleepAmt += ((f.asleep ? 1 : 0) - f.sleepAmt) * (1 - Math.exp(-dt * 2.2));
      const sl = f.sleepAmt;
      for (const e of f.eyes) e.scale.y = 1 - sl * 0.88;
      // idle: slow breathing and a little look-around (slower while asleep)
      const breathe = Math.sin(time * (1.6 - sl * 0.5) + f.phase);
      const T = {
        py: 0, rx: 0, ry: 0, rz: 0,
        sx: 1 + breathe * 0.012, sy: 1 - breathe * (0.015 + sl * 0.01),
        hx: sl * 0.35, hy: (1 - sl) * Math.sin(time * 0.4 + f.phase) * 0.25,
        a0x: 0, a0z: 0, a1x: 0, a1z: 0,
      };
      if (f.spout) f.spout.visible = false;
      if (f.asleep) {
        const k = (time * 0.6 + f.phase) % 1;
        f.zzz.position.y = f.headY + 0.15 + k * 0.5;
        f.zzz.material.opacity = Math.min(1, k * 5) * (1 - k) * sl;
      }
      const a = f.anim;
      if (a) {
        a.t += dt;
        if (a.t >= a.life) f.anim = null;
        else if (a.t >= 0) {
          const u = a.t / a.life;
          if (a.kind === 'clap') {
            // one soft hop, arms meet in front 3 times
            const hop = Math.sin(Math.min(1, u * 1.6) * Math.PI) * 0.16 * a.strength;
            T.py = hop;
            const c = Math.abs(Math.sin(u * Math.PI * 3)) * smooth(Math.min(1, (1 - u) * 4));
            T.a0x = -c * 0.9; T.a0z = -c * 0.9; T.a1x = -c * 0.9; T.a1z = c * 0.9;
            T.hx = -Math.sin(u * Math.PI) * 0.2;
            T.sy *= 1 - Math.max(0, Math.sin(Math.min(1, u * 1.6) * Math.PI * 2)) * 0.05; // squash on landing
          } else if (a.kind === 'dance') {
            // fade in over 0.5 s, out over the last 0.8 s
            const env = smooth(Math.min(1, a.t / 0.5, (a.life - a.t) / 0.8));
            T.py = Math.abs(Math.sin(a.t * 5)) * 0.2 * env;
            T.ry = Math.sin(a.t * 2.4) * 0.55 * env;
            T.rz = Math.sin(a.t * 5) * 0.1 * env;
            const w = Math.sin(a.t * 7) * 0.9;
            T.a0z = (-0.6 - w * 0.5) * env; T.a1z = (0.6 + w * 0.5) * env;
          } else if (a.kind === 'stretch') {
            const st = Math.sin(u * Math.PI);
            T.sy *= 1 + st * 0.12; T.sx *= 1 - st * 0.05;
            T.a0z = -st * 1.6; T.a1z = st * 1.6;
            T.hx = -st * 0.35;
          }
          if (f.spout && (a.kind === 'clap' || a.kind === 'dance')) f.spout.visible = true;
        }
      }
      const P = f.pose;
      for (const k of KEYS) P[k] += (T[k] - P[k]) * ease;
      const b = f.body;
      b.position.set(0, P.py, 0);
      b.rotation.set(P.rx, P.ry, P.rz);
      b.scale.set(P.sx, P.sy, P.sx);
      f.head.rotation.set(P.hx, P.hy, 0);
      if (f.tail) {
        // the puppy wags: a little when idle, hard when happy, still when asleep
        const happy = f.anim && f.anim.t >= 0 ? 1 : 0;
        f.wag = (f.wag ?? 0.25) + ((happy ? 1 : 0.25 * (1 - sl)) - (f.wag ?? 0.25)) * (1 - Math.exp(-dt * 4));
        f.tail.rotation.set(0, Math.sin(time * (6 + f.wag * 8)) * 0.5 * f.wag, 0);
        f.ears.forEach((ear, k) => { ear.rotation.z = (k ? 1 : -1) * (P.py * 1.5 + sl * 0.15); });
      }
      f.arms[0].rotation.set(P.a0x, 0, P.a0z);
      f.arms[1].rotation.set(P.a1x, 0, P.a1z);
    }
  }

  return { friends, clap, dance, stretch, sleep, update, hits: friends.map((f) => f.hit) };
}

// ---------- the duck family on the pond
function makePondDuck(color, s) {
  const g = new THREE.Group();
  const m = felt(color);
  g.add(mesh(ell(0.16, 1.0, 0.7, 1.35), m, 0, 0.06, 0));
  const tail = mesh(new THREE.ConeGeometry(0.06, 0.12, 12), m, 0, 0.13, -0.2); tail.rotation.x = -1.1; g.add(tail);
  const head = new THREE.Group(); head.position.set(0, 0.25, 0.12); g.add(head);
  head.add(mesh(ell(0.1), m));
  head.add(mesh(ell(0.05, 1.2, 0.45, 1.2), BEAK, 0, -0.015, 0.1));
  for (const sx of [-1, 1]) {
    const e = mesh(ell(0.018, 1, 1.2, 0.8), EYE, sx * 0.055, 0.03, 0.075);
    head.add(e);
  }
  g.scale.setScalar(s);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData.head = head;
  return g;
}

export function createPondDucks(root) {
  const { x: px, z: pz, r } = LAYOUT.pond;
  const mom = makePondDuck('#f7f3ea', 1.25);
  root.add(mom);
  const babies = [];
  for (let i = 0; i < 4; i++) {
    const d = makePondDuck('#f5cf4a', 0.72);
    d.visible = false;
    root.add(d);
    babies.push({ d, show: 0 });
  }
  const R = r * 0.55;
  let angle = 0, speed = 0.18, family = 0, hop = 0, time = 0;
  const smooth01 = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
  const WATER = -0.2;

  function posAt(a, out) {
    out.set(px + Math.cos(a) * R, WATER, pz + Math.sin(a) * R * 0.8);
    return out;
  }
  // facing along the path, worked out in the island's own space (lookAt would use
  // world space, and the floating island made the ducks nod up and down)
  function heading(a) {
    const dx = -Math.sin(a) * R, dz = Math.cos(a) * R * 0.8; // d(posAt)/da
    return Math.atan2(dx, dz);
  }
  const tmp = new THREE.Vector3();
  let momYaw = heading(0);

  function update(dt) {
    time += dt;
    family = Math.max(0, family - dt);
    // speed eases between a slow paddle and the family parade
    speed += ((family > 0 ? 0.5 : 0.18) - speed) * (1 - Math.exp(-dt * 1.5));
    angle += speed * dt;
    posAt(angle, tmp);
    const hopY = Math.sin(Math.min(1, 1 - hop) * Math.PI) * (hop > 0 ? 0.1 : 0);
    mom.position.set(tmp.x, tmp.y + Math.sin(time * 2) * 0.008 + hopY, tmp.z);
    momYaw = heading(angle);
    // a soft rock from paddling, and a small nod forward on the hop
    mom.rotation.set(Math.sin(time * 2) * 0.03 - hopY * 0.8, momYaw, Math.sin(time * 1.3) * 0.04, 'YXZ');
    mom.userData.head.rotation.x = Math.sin(time * 0.9) * 0.08;
    hop = Math.max(0, hop - dt * 1.8);
    babies.forEach((b, i) => {
      const target = family > 0 ? 1 : 0;
      b.show += (target - b.show) * Math.min(1, dt * 2.5);
      b.d.visible = b.show > 0.02;
      const a = angle - 0.42 * (i + 1);
      posAt(a, tmp);
      const sh = smooth01(b.show);
      b.d.position.set(tmp.x, tmp.y + Math.abs(Math.sin(time * 5 + i * 1.3)) * 0.015 - (1 - sh) * 0.2, tmp.z);
      b.d.rotation.set(Math.sin(time * 3 + i) * 0.05, heading(a), Math.sin(time * 2.2 + i) * 0.06, 'YXZ');
      b.d.scale.setScalar(0.72 * Math.max(0.001, sh));
    });
  }

  return {
    mom,
    quack() { hop = 1; },
    family(seconds = 9) { family = seconds; hop = 1; },
    update,
  };
}
