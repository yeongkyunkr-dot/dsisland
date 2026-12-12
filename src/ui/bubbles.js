import * as THREE from 'three';

// Speech bubbles over animals' heads: big round words (꽥꽥, 멍멍, 까꿍!).
// DOM elements projected from 3D each frame. Never more than a few at once.

const MAX = 6;
const LIFE = 1.7;

export function createBubbles(camera) {
  const layer = document.createElement('div');
  layer.id = 'bubbles';
  document.body.appendChild(layer);
  const live = [];
  const v = new THREE.Vector3();

  // target: an Object3D (followed) or a Vector3 (world point). dy: lift above it in world units
  function say(text, target, { dy = 0.9, color = null } = {}) {
    if (live.length >= MAX) { const old = live.shift(); old.el.remove(); }
    const el = document.createElement('div');
    el.className = 'bub';
    const span = document.createElement('span');
    span.textContent = text;
    if (color) span.style.setProperty('--seat', color);
    el.appendChild(span);
    layer.appendChild(el);
    live.push({ el, target, dy, t: 0 });
  }

  function update(dt) {
    const w = layer.clientWidth || window.innerWidth, h = layer.clientHeight || window.innerHeight;
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      b.t += dt;
      if (b.t > LIFE) { b.el.remove(); live.splice(i, 1); continue; }
      if (b.target.isObject3D) b.target.getWorldPosition(v); else v.copy(b.target);
      v.y += b.dy;
      v.project(camera);
      b.el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px)`;
    }
  }

  function clear() { for (const b of live) b.el.remove(); live.length = 0; }

  return { say, update, clear };
}
