import * as THREE from 'three';

// Seats = the four sides of the screen. A touch takes the color of the
// nearest side, so babies sitting around a flat tablet each get their color.
export const SEATS = [
  { id: 0, side: 'top', color: '#F2C14E' },    // yellow
  { id: 1, side: 'right', color: '#5BA4E6' },  // sky blue
  { id: 2, side: 'bottom', color: '#EE7B6A' }, // coral
  { id: 3, side: 'left', color: '#6CC08B' },   // green
];

const CM = 37.8;          // CSS px per cm (nominal)
const BATCH_MS = 60;      // touches within this window are judged together
const PALM_RADIUS = 3 * CM;
const PALM_MIN = 3;

export function seatAt(x, y, w, h) {
  const d = [y, w - x, h - y, x];
  let best = 0;
  for (let i = 1; i < 4; i++) if (d[i] < d[best]) best = i;
  return SEATS[best];
}

export function createInput({ canvas, camera, pickables, onTap }) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pending = [];
  let timer = 0;

  function pick(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables(), true);
    const zoneHit = hits.find((h) => h.object.userData.zone && h.object.userData.zone !== 'ground');
    if (zoneHit) return { zone: zoneHit.object.userData.zone, point: zoneHit.point.clone() };
    const ground = hits.find((h) => h.object.userData.zone === 'ground');
    if (ground) return { zone: 'ground', point: ground.point.clone() };
    // empty sky: a point floating in front of the island
    return { zone: 'sky', point: ray.ray.at(camera.position.length() * 0.75, new THREE.Vector3()) };
  }

  function flush() {
    timer = 0;
    const batch = pending;
    pending = [];
    const r = canvas.getBoundingClientRect();
    // cluster touches that land close together = one palm slap
    const used = new Set();
    for (let i = 0; i < batch.length; i++) {
      if (used.has(i)) continue;
      const group = [batch[i]];
      used.add(i);
      for (let j = i + 1; j < batch.length; j++) {
        if (used.has(j)) continue;
        if (Math.hypot(batch[j].x - batch[i].x, batch[j].y - batch[i].y) < PALM_RADIUS) { group.push(batch[j]); used.add(j); }
      }
      const palm = group.length >= PALM_MIN;
      const taps = palm ? [{
        x: group.reduce((s, p) => s + p.x, 0) / group.length,
        y: group.reduce((s, p) => s + p.y, 0) / group.length,
      }] : group;
      for (const p of taps) {
        const seat = seatAt(p.x - r.left, p.y - r.top, r.width, r.height);
        const hit = pick(p.x, p.y);
        onTap({ ...hit, seat, palm, screen: { x: p.x, y: p.y }, time: performance.now() });
      }
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pending.push({ x: e.clientX, y: e.clientY });
    if (!timer) timer = setTimeout(flush, BATCH_MS);
  }, { passive: false });

  // Keep the page still: no zoom, scroll, long-press menu or text selection
  const stop = (e) => e.preventDefault();
  ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart'].forEach((t) => document.addEventListener(t, stop, { passive: false }));
  // ...but grown-up cards may scroll (a landscape phone can be shorter than the card)
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && e.target.closest && e.target.closest('.overlay.show')) return;
    e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchstart', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

  return { pick, flushNow: flush, inject(x, y) { pending.push({ x, y }); if (!timer) timer = setTimeout(flush, BATCH_MS); } };
}
