import * as THREE from 'three';
import { createLook } from './render/look.js';
import { fitCamera } from './render/camera.js';
import { buildIsland } from './scene/island.js';
import { createFx } from './scene/fx.js';
import { createInput } from './input/touch.js';
import { createAudio } from './audio/audio.js';
import { createReactions } from './game/reactions.js';

const params = new URLSearchParams(location.search);
const quality = params.get('q') || 'high';
const canvas = document.getElementById('c');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : 1.25));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);

const island = buildIsland(scene, { grassCount: quality === 'high' ? 9000 : 4500 });
const look = await createLook(renderer, scene, camera, { quality });
const fx = createFx(scene, camera);

// --- sound + reactions
const audio = createAudio();
const reactions = createReactions({ island, fx, audio });
// iOS opens audio only inside a touch: unlock on the very first pointerdown
canvas.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
const onTap = (e) => reactions.handle(e);
const input = createInput({ canvas, camera, pickables: () => [island.hits, island.top], onTap });

// --- size
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  look.setSize(w, h);
  fitCamera(camera, w / h);
}
window.addEventListener('resize', resize);
resize();

// --- loop, capped at 60fps (ProMotion screens would otherwise run 120)
const fpsEl = document.getElementById('fps');
if (params.has('fps')) fpsEl.style.display = 'block';
let last = performance.now(), acc = 0, frames = 0, fpsT = 0;
function frame(now) {
  const elapsed = now - last;
  if (elapsed < 1000 / 61) return;
  last = now;
  const dt = Math.min(elapsed / 1000, 1 / 20);
  island.update(dt);
  fx.update(dt);
  reactions.update(dt);
  look.render(dt);
  frames++; fpsT += elapsed;
  if (fpsT > 1000) { fpsEl.textContent = `${Math.round(frames * 1000 / fpsT)} fps · ${quality}`; frames = 0; fpsT = 0; }
}
renderer.setAnimationLoop(frame);
document.addEventListener('visibilitychange', () => {
  renderer.setAnimationLoop(document.hidden ? null : frame);
  last = performance.now();
});

// hooks for automated checks
window.__dsi = { scene, camera, island, fx, look, input, THREE, renderer, audio, reactions };
