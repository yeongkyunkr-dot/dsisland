import * as THREE from 'three';
import { createLook } from './render/look.js';
import { fitCamera } from './render/camera.js';
import { buildIsland } from './scene/island.js';
import { createFx } from './scene/fx.js';
import { createInput } from './input/touch.js';
import { createAudio } from './audio/audio.js';
import { createReactions } from './game/reactions.js';
import { createFriends, createPondDucks, FRIEND_SPOTS } from './scene/friends.js';
import { createBubbles } from './ui/bubbles.js';
import { createCloudZone } from './scene/rainclouds.js';
import { makeFlower, makeAnimal, makeFish, makeApple, makeButterfly, ANIMAL_ORDER } from './scene/critters.js';
import { LAYOUT, heightAt } from './scene/island.js';
import { createDay } from './game/day.js';
import { createMusic } from './audio/music.js';
import { createShell, setting } from './ui/shell.js';

// --- if waking up fails or takes too long, never leave "섬을 깨우고 있어요…"
// on screen forever: offer a reload button instead
let booted = false;
function stuck(why) {
  if (booted) return;
  console.warn('boot failed', why);
  const el = document.getElementById('loading');
  if (!el || el.classList.contains('stuck')) return;
  el.classList.add('stuck');
  el.innerHTML = '<div>섬이 아직 잠에서 안 깼어요.</div><button type="button">다시 깨우기</button>';
  el.querySelector('button').addEventListener('click', () => location.reload());
}
const bootTimer = setTimeout(() => stuck('timeout'), 15000);
const onBootError = (e) => stuck(e.reason || e.error || e.message);
window.addEventListener('error', onBootError);
window.addEventListener('unhandledrejection', onBootError);

const params = new URLSearchParams(location.search);
const qSetting = params.get('q') || setting('quality');
const quality = qSetting === 'low' ? 'low' : 'high';
const canvas = document.getElementById('c');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
let renderer, island, look;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : 1.25));
  island = buildIsland(scene, { grassCount: quality === 'high' ? 9000 : 4500 });
  look = await createLook(renderer, scene, camera, { quality });
} catch (e) {
  stuck(e);
  throw e;
}
const fx = createFx(scene, camera);
look.cloudMats.push(island.sea.mat);

// --- sound + reactions
const audio = createAudio();
const friends = createFriends(island.root, fx);
const ducks = createPondDucks(island.root);
const bubbles = createBubbles(camera);
const clouds = createCloudZone(island.root, { fx, audio, bubbles, tint: island.sea.mat });
const reactions = createReactions({ island, fx, audio, friends, ducks, bubbles, clouds });
const music = createMusic(audio);
const day = createDay({ scene, look, audio, reactions, friends, fx, bubbles, music });
// iOS opens audio only inside a touch: unlock on the very first pointerdown
canvas.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
const onTap = (e) => reactions.handle(e);
const input = createInput({ canvas, camera, pickables: () => [island.hits, ...friends.hits, ...clouds.hits, island.top], onTap });

// --- keyboard: any key is a tap somewhere on the island (never a 'wrong' key)
const KEY_SPOTS = [
  [LAYOUT.flowerbed.x, LAYOUT.flowerbed.z], [LAYOUT.pond.x, LAYOUT.pond.z], [LAYOUT.tree.x, LAYOUT.tree.z + 0.3],
  ...LAYOUT.bushes.map((b) => [b.x, b.z]), [-1, 2.8], [1.2, -1], [-0.8, 0.4],
  [-4.3, 2.55, 0.1], [4.4, 2.65, -0.2],
];
let keySpot = 0;
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (document.querySelector('.overlay.show')) return;
  e.preventDefault();
  audio.unlock();
  keySpot = (keySpot + 1 + Math.floor(Math.random() * (KEY_SPOTS.length - 1))) % KEY_SPOTS.length;
  const s = KEY_SPOTS[keySpot];
  const v = s.length === 3 ? new THREE.Vector3(...s) : new THREE.Vector3(s[0], heightAt(s[0], s[1]) + 0.3, s[1]);
  const p = island.root.localToWorld(v).project(camera);
  input.inject((p.x + 1) / 2 * sizeW, (1 - p.y) / 2 * sizeH);
});

// --- warm up: compile every material once now, so the first peekaboo or
// rainbow does not stall a frame on the tablet
{
  const temp = [makeFlower('#F2C14E'), makeFish(), makeApple(), makeButterfly('#5BA4E6'), ...ANIMAL_ORDER.map(makeAnimal)];
  temp.forEach((o, i) => { o.position.set(i * 0.3 - 2, -30, 0); scene.add(o); });
  const hidden = [];
  scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  renderer.compile(scene, camera);
  hidden.forEach((o) => { o.visible = false; });
  temp.forEach((o) => scene.remove(o));
}

// --- size
// Measure the canvas itself (CSS makes it fill the screen), not innerWidth: iOS
// Safari can report the old width for a moment after a turn. Several triggers
// plus a cheap per-frame check make sure the new size is always picked up.
canvas.style.width = ''; canvas.style.height = '';
let sizeW = 0, sizeH = 0;
function measure() {
  const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
  return [Math.round(w), Math.round(h)];
}
function resize() {
  const [w, h] = measure();
  if (!w || !h || (w === sizeW && h === sizeH)) return;
  sizeW = w; sizeH = h;
  canvas.style.width = ''; canvas.style.height = '';
  renderer.setSize(w, h, false);
  look.setSize(w, h);
  fitCamera(camera, w / h);
  focusOnPlayArea();
}
// after a turn, look again a few times while the browser settles
let settleTimers = [];
function resizeSoon() {
  resize();
  requestAnimationFrame(() => requestAnimationFrame(resize));
  settleTimers.forEach(clearTimeout);
  settleTimers = [120, 350, 800].map((ms) => setTimeout(resize, ms));
}
// the band of the screen that must stay sharp: from the top of a peekaboo animal
// over the back bushes to the feet of the front friends
function focusOnPlayArea() {
  camera.updateMatrixWorld();
  const pts = [
    ...LAYOUT.bushes.map((b) => [b.x, heightAt(b.x, b.z) + 2.4, b.z]),
    ...FRIEND_SPOTS.map((f) => [f.x, heightAt(f.x, f.z) + 2.3, f.z]),
    ...FRIEND_SPOTS.map((f) => [f.x, heightAt(f.x, f.z) - 0.1, f.z]),
    [LAYOUT.pond.x, 0, LAYOUT.pond.z], [LAYOUT.flowerbed.x, 0, LAYOUT.flowerbed.z],
  ];
  let lo = 1, hi = -1;
  for (const [x, y, z] of pts) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
  }
  look.setFocus(Math.max(-1, lo), Math.min(1, hi));
}
window.addEventListener('resize', resizeSoon);
window.addEventListener('orientationchange', resizeSoon);
window.visualViewport?.addEventListener('resize', resizeSoon);
screen.orientation?.addEventListener?.('change', resizeSoon);
if (window.ResizeObserver) new ResizeObserver(resizeSoon).observe(canvas);
document.addEventListener('fullscreenchange', resizeSoon);
document.addEventListener('webkitfullscreenchange', resizeSoon);
resize();

// --- loop, capped at 60fps (ProMotion screens would otherwise run 120)
const fpsEl = document.getElementById('fps');
if (params.has('fps') || setting('fps') === 'on') fpsEl.style.display = 'block';

// --- auto quality: measure the first seconds of play; drop to 'low' if slow
let autoOn = qSetting === 'auto' && !params.get('q');
let autoSamples = [], autoSkip = 30;
function autoQuality(ms) {
  if (!autoOn || !day.running || document.hidden) return;
  if (autoSkip-- > 0) return;
  autoSamples.push(ms);
  if (autoSamples.length >= 150) {
    autoSamples.sort((a, b) => a - b);
    const median = autoSamples[75];
    if (median > 23) look.setQuality('low'); // under ~43 fps
    autoOn = false;
  }
}

// --- grown-up shell: start card, parent corner + menu
const lengthSec = () => (params.has('test') ? 60 : Number(setting('len')) * 60);
function applyAudioSettings() {
  audio.setVolume(Number(setting('vol')));
  music.setEnabled(setting('music') === 'on');
}
createShell({
  onStart() {
    audio.unlock();
    applyAudioSettings();
    day.start(lengthSec());
  },
  onRestart() {
    audio.unlock();
    applyAudioSettings();
    reactions.reset();
    bubbles.clear();
    day.start(lengthSec());
  },
  onSettings(k, v) {
    if (k === 'menu') { day.pause(v); return; }
    if (k === 'vol' || k === 'music') applyAudioSettings();
    if (k === 'fps') fpsEl.style.display = v === 'on' ? 'block' : 'none';
    if (k === 'quality') { autoOn = false; look.setQuality(v === 'low' ? 'low' : 'high'); }
  },
  onCornerTap(x, y) { input.inject(x, y); },
});
// woke up (even if the reload button already showed after a slow start)
booted = true;
clearTimeout(bootTimer);
window.removeEventListener('error', onBootError);
window.removeEventListener('unhandledrejection', onBootError);
document.getElementById('loading')?.remove();
let last = performance.now(), acc = 0, frames = 0, fpsT = 0;
function frame(now) {
  const elapsed = now - last;
  // deep asleep: the screen is almost black, so draw a few frames a second only
  if (elapsed < (day.deepAsleep ? 1000 / 8 : 1000 / 61)) return;
  last = now;
  // safety net: if the canvas box changed and no event told us, catch it here
  if (canvas.clientWidth !== sizeW || canvas.clientHeight !== sizeH) resize();
  const dt = Math.min(elapsed / 1000, 1 / 20);
  island.update(dt);
  fx.update(dt);
  reactions.update(dt);
  day.update(dt, Math.min(elapsed / 1000, 0.5));
  friends.update(dt);
  ducks.update(dt);
  clouds.update(dt, reactions.growAt);
  look.render(dt);
  bubbles.update(dt);
  frames++; fpsT += elapsed;
  autoQuality(elapsed);
  if (fpsT > 1000) { fpsEl.textContent = `${Math.round(frames * 1000 / fpsT)} fps · ${look.quality}`; frames = 0; fpsT = 0; }
}
renderer.setAnimationLoop(frame);
document.addEventListener('visibilitychange', () => {
  renderer.setAnimationLoop(document.hidden ? null : frame);
  last = performance.now();
});

// hooks for automated checks
window.__dsi = { scene, camera, island, fx, look, input, THREE, renderer, audio, reactions, friends, ducks, bubbles, day, music, clouds };
