import * as THREE from 'three';
import { LAYOUT, heightAt } from '../scene/island.js';
import { makeFlower, makeAnimal, ANIMAL_ORDER, makeFish, makeApple, makeButterfly } from '../scene/critters.js';
import { SEATS } from '../input/touch.js';

// What each zone does when tapped. One tap = a small reaction right away.
// Two or more seats within 1.5 s = one big shared moment (at most one every 7 s).

const TOGETHER_WINDOW = 1500;
const BIG_COOLDOWN = 7000;
const ZONE_COOLDOWN = 600;
const MAX_GROUND_FLOWERS = 45;
const MAX_BED_FLOWERS = 22;

const easeOutBack = (t) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const easeInOut = (t) => t * t * (3 - 2 * t);
const rand = (a, b) => a + Math.random() * (b - a);

const SEAT_PACE = 250; // one reaction per seat every 0.25 s; faster taps only get the ring
const PEEK_WORD = { pig: '꿀꿀!', cat: '야옹~', rabbit: '깡충깡충', bear: '까꿍!' };
const PEEK_SOUND = { pig: 'oink', cat: 'meow', rabbit: 'hop', bear: 'bear' };
const FRIEND_SOUND = ['quack', 'whale', 'woof', 'turtle'];

export function createReactions({ island, fx, audio, friends, ducks, bubbles, clouds }) {
  let mode = 'day'; // 'day' | 'sunset' | 'night' | 'ended' | 'off'
  const hooks = { night: null, ended: null, tapped: null };
  const lastSeat = [-1e9, -1e9, -1e9, -1e9];
  const root = island.root;
  const toLocal = (p) => root.worldToLocal(p.clone());
  const toWorld = (p) => root.localToWorld(p.clone());
  const recent = [];
  let lastBig = -1e9;
  const lastZone = new Map();

  // ---------- helpers
  function growFlower(list, max, x, z, color, scale, delay = 0) {
    const f = makeFlower(color);
    f.position.set(x, heightAt(x, z) - 0.02, z);
    f.rotation.y = rand(0, Math.PI * 2);
    f.scale.setScalar(0.001);
    f.userData.phase = rand(0, 6);
    root.add(f);
    list.push(f);
    fx.tween(0.65, (t, u) => f.scale.setScalar(Math.max(0.001, scale * easeOutBack(u))), () => f.scale.setScalar(scale), delay);
    if (list.length > max) {
      const old = list.shift();
      const s0 = old.scale.x;
      fx.tween(0.4, (t, u) => old.scale.setScalar(Math.max(0.001, s0 * (1 - u))), () => root.remove(old));
    }
  }

  function droplets(local, n = 10, power = 1) {
    const mat = new THREE.MeshPhysicalMaterial({ color: '#cfeefa', roughness: 0.05, transmission: 0, transparent: true, opacity: 0.85 });
    const geo = new THREE.SphereGeometry(0.035, 8, 6);
    for (let i = 0; i < n; i++) {
      const d = new THREE.Mesh(geo, mat);
      const a = rand(0, Math.PI * 2), sp = rand(0.6, 1.4) * power;
      const vx = Math.cos(a) * sp * 0.6, vz = Math.sin(a) * sp * 0.6, vy = rand(1.6, 2.6) * power;
      d.position.copy(local);
      root.add(d);
      fx.tween(0.7, (t) => {
        d.position.set(local.x + vx * t, local.y + vy * t - 4.9 * t * t, local.z + vz * t);
        d.visible = d.position.y > local.y - 0.05;
      }, () => root.remove(d));
    }
  }

  function waterRings(local, count = 3, big = false) {
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const w = toWorld(new THREE.Vector3(local.x, -0.19, local.z));
        fx.ripple(w, '#f2fbff', { lift: 0.0, size: big ? 1.3 : 0.7, life: 1.4 });
      }, i * 220);
    }
  }

  function clampToCircle(x, z, cx, cz, r) {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d <= r) return [x, z];
    return [cx + (dx / d) * r, cz + (dz / d) * r];
  }

  // ---------- ground: a flower grows where you tap
  const groundFlowers = [];
  function ground(e, big) {
    const p = toLocal(e.point);
    const n = e.palm ? 4 : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = n > 1 ? 0.28 : 0;
      growFlower(groundFlowers, MAX_GROUND_FLOWERS, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, e.seat.color, 1.7, i * 0.06);
    }
    if (big) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        growFlower(groundFlowers, MAX_GROUND_FLOWERS, p.x + Math.cos(a) * 0.7, p.z + Math.sin(a) * 0.7, SEATS[i % 4].color, 1.8, 0.15 + i * 0.05);
      }
    }
    audio.pop();
    if (audio.voice('flower')) bubbles.say('꽃!', e.point, { dy: 0.7 });
  }

  // ---------- flower bed: bigger flowers; together = the whole bed blooms + butterflies
  const bedFlowers = [];
  const { flowerbed: bed, pond, bushes: bushLayout } = LAYOUT;
  function flowerbed(e, big, seats) {
    const p = toLocal(e.point);
    const [x, z] = clampToCircle(p.x, p.z, bed.x, bed.z, bed.r * 0.85);
    growFlower(bedFlowers, MAX_BED_FLOWERS, x, z, e.seat.color, e.palm ? 3.0 : 2.5);
    audio.pop();
    if (big) {
      const colors = seats.map((s) => SEATS[s].color);
      for (let i = 0; i < 18; i++) {
        const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 18) * bed.r * 0.85;
        growFlower(bedFlowers, MAX_BED_FLOWERS + 18, bed.x + Math.cos(a) * r, bed.z + Math.sin(a) * r, colors[i % colors.length], rand(2.1, 2.8), 0.1 + i * 0.07);
      }
      for (let i = 0; i < 3; i++) butterfly(colors[i % colors.length], i * 0.4);
      audio.voice('flowers-all', { priority: true });
      bubbles.say('활짝!', new THREE.Vector3(bed.x, 1.4, bed.z).applyMatrix4(root.matrixWorld), { dy: 0 });
    } else if (audio.voice('flower')) {
      bubbles.say('꽃!', e.point, { dy: 0.8 });
    }
  }

  function butterfly(color, delay) {
    const b = makeButterfly(color);
    const ph = rand(0, 6), rad = rand(0.6, 1.3), hgt = rand(0.6, 1.1);
    root.add(b);
    b.visible = false;
    fx.tween(8, (t, u) => {
      b.visible = true;
      const a = ph + t * 0.9;
      b.position.set(bed.x + Math.cos(a) * rad, heightAt(bed.x, bed.z) + hgt + Math.sin(t * 2.3) * 0.15 + u * u * 3, bed.z + Math.sin(a) * rad * 0.8);
      b.rotation.y = -a;
      const flap = Math.sin(t * 14) * 0.9;
      b.userData.wings[0].rotation.z = flap; b.userData.wings[1].rotation.z = -flap;
      b.scale.setScalar(u > 0.9 ? Math.max(0.001, (1 - u) * 10) : 1);
    }, () => root.remove(b), delay);
  }

  // ---------- pond: rings on the water, a fish jumps; together = many fish + fountain
  function jumpFish(local, delay = 0) {
    const fish = makeFish();
    const dir = rand(0, Math.PI * 2), dist = 0.55, h = rand(0.55, 0.8);
    const sx = local.x - Math.cos(dir) * dist / 2, sz = local.z - Math.sin(dir) * dist / 2;
    fish.visible = false;
    root.add(fish);
    fx.tween(0.95, (t, u) => {
      fish.visible = true;
      const x = sx + Math.cos(dir) * dist * u, z = sz + Math.sin(dir) * dist * u;
      const y = -0.2 + 4 * h * u * (1 - u);
      fish.position.set(x, y, z);
      fish.rotation.set(0, -dir, Math.atan2(4 * h * (1 - 2 * u), dist) * 0.9);
    }, () => {
      root.remove(fish);
      const end = new THREE.Vector3(sx + Math.cos(dir) * dist, -0.2, sz + Math.sin(dir) * dist);
      droplets(end, 6, 0.7);
      waterRings(end, 2);
      audio.plop();
    }, delay);
    setTimeout(() => droplets(new THREE.Vector3(sx, -0.2, sz), 7, 0.8), delay * 1000);
  }
  function pondTap(e, big) {
    const p = toLocal(e.point);
    const [x, z] = clampToCircle(p.x, p.z, pond.x, pond.z, pond.r * 0.75);
    const at = new THREE.Vector3(x, -0.2, z);
    waterRings(at, e.palm ? 4 : 3, e.palm);
    droplets(at, e.palm ? 14 : 8, e.palm ? 1.2 : 0.9);
    audio.plop();
    jumpFish(at, 0.15);
    ducks.quack();
    audio.animal('quack');
    bubbles.say('꽥꽥', ducks.mom, { dy: 0.55 });
    audio.voice('duck');
    if (big) {
      ducks.family(10);
      setTimeout(() => { audio.animal('quack'); bubbles.say('삐약삐약', ducks.mom, { dy: 0.55 }); }, 900);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        jumpFish(new THREE.Vector3(pond.x + Math.cos(a) * 0.6, -0.2, pond.z + Math.sin(a) * 0.6), 0.4 + i * 0.35);
      }
      const center = new THREE.Vector3(pond.x, -0.2, pond.z);
      for (let k = 0; k < 4; k++) setTimeout(() => { droplets(center, 16, 1.5); audio.splash(); }, 300 + k * 450);
      audio.voice('together', { priority: true });
    }
  }

  // ---------- bushes: peekaboo animals
  let peekCount = 0;
  const peeking = new Map(); // bush index -> { animal, until }
  const animalCache = new Map();
  function getAnimal(i, kind) {
    const key = `${i}-${kind}`;
    if (!animalCache.has(key)) {
      const a = makeAnimal(kind);
      a.visible = false;
      island.objects[`bush${i}`].add(a);
      animalCache.set(key, a);
    }
    return animalCache.get(key);
  }
  function peek(i, kind, { voice = true, priority = false } = {}) {
    if (peeking.has(i)) {
      const cur = peeking.get(i);
      fx.bounce(cur.animal, 1.2);
      audio.boing();
      return;
    }
    const a = getAnimal(i, kind);
    a.scale.setScalar(1.25);
    const bushPos = bushLayout[i];
    a.position.set(0, 0.45, 0.18);
    a.rotation.set(0, -Math.atan2(bushPos.x, 14) * 0.6, 0);
    a.visible = true;
    const hold = 2.6;
    peeking.set(i, { animal: a });
    fx.tween(0.45, (t, u) => { a.position.y = 0.45 + 0.95 * easeOutBack(u); });
    fx.tween(hold, (t, u) => { a.rotation.z = Math.sin(t * 3.2) * 0.14 * Math.min(1, t / 0.3, (1 - u) * hold / 0.4); }, () => { a.rotation.z = 0; }, 0.45);
    fx.tween(0.5, (t, u) => { a.position.y = 1.4 - 0.95 * easeInOut(u); }, () => { a.visible = false; a.rotation.z = 0; peeking.delete(i); }, 0.45 + hold);
    audio.boing();
    setTimeout(() => audio.animal(PEEK_SOUND[kind]), 250);
    bubbles.say(PEEK_WORD[kind], a, { dy: 0.75 });
    if (voice) audio.voice(`peekaboo-${kind}`, { priority });
  }
  function bushTap(e, big) {
    const i = Number(e.zone.slice(4));
    fx.bounce(island.objects[e.zone], e.palm ? 1.4 : 1);
    audio.rustle();
    if (big) {
      ANIMAL_ORDER.forEach((kind, k) => setTimeout(() => peek(k, kind, { voice: false }), k * 120));
      audio.voice('together', { priority: true });
      return;
    }
    if (!peeking.has(i)) peek(i, ANIMAL_ORDER[peekCount++ % 4]);
    else peek(i);
  }

  // ---------- tree: an apple drops and rolls
  const apples = [];
  function dropApple(delay = 0) {
    const t0 = LAYOUT.tree;
    const apple = makeApple();
    const a = rand(0, Math.PI * 2);
    const sx = t0.x + Math.cos(a) * 0.6, sz = t0.z + 0.35 + Math.abs(Math.sin(a)) * 0.4;
    const top = heightAt(t0.x, t0.z) + 2.0;
    const gy = heightAt(sx, sz) + 0.14;
    const rollX = rand(-0.4, 0.4), rollZ = rand(0.5, 0.9);
    apple.position.set(sx, top, sz);
    apple.visible = false;
    root.add(apple);
    apples.push(apple);
    const fall = Math.sqrt((top - gy) / 4.9);
    fx.tween(fall + 1.2, (t) => {
      apple.visible = true;
      if (t < fall) { apple.position.y = top - 4.9 * t * t; return; }
      const u = Math.min(1, (t - fall) / 1.2);
      const bounceH = 0.25 * Math.abs(Math.sin(u * Math.PI * 2)) * (1 - u);
      const x = sx + rollX * easeInOut(u), z = sz + rollZ * easeInOut(u);
      apple.position.set(x, heightAt(x, z) + 0.14 + bounceH, z);
      apple.rotation.x = u * 6; apple.rotation.z = -rollX * u * 4;
    }, () => {
      setTimeout(() => fx.tween(0.5, (t, u) => apple.scale.setScalar(Math.max(0.001, 1 - u)), () => { root.remove(apple); apples.splice(apples.indexOf(apple), 1); }), 4000);
    }, delay);
    setTimeout(() => { audio.thud(); bubbles.say('툭!', apple, { dy: 0.35 }); }, (delay + fall) * 1000);
  }
  function treeTap(e, big) {
    fx.bounce(island.objects.tree, e.palm ? 1.4 : 1);
    audio.rustle();
    if (apples.length < 6) dropApple(0.1);
    if (big) { dropApple(0.5); dropApple(0.9); audio.voice('together', { priority: true }); }
    else audio.voice('apple');
  }

  // ---------- sky: soap bubbles
  function sky(e, big) {
    fx.bubbles(e.point, big ? 18 : e.palm ? 9 : 4);
    audio.bubble();
    if (big) audio.voice('together', { priority: true });
  }

  // ---------- friend: tap the animal friend itself
  function friendTap(e, big) {
    const i = Number(e.zone.slice(6));
    const f = friends.friends[i];
    friends.clap(i, e.palm ? 1.4 : 1);
    audio.animal(FRIEND_SOUND[i]);
    bubbles.say(f.call, f.group, { dy: f.headY + 0.35, color: f.seat.color });
    if (big) audio.voice('together', { priority: true });
  }

  // ---------- night: no peekaboo, no ducks, no voices. Only soft, sleepy answers.
  const lastYawn = [-1e9, -1e9, -1e9, -1e9];
  function nightTap(e) {
    const obj = island.objects[e.zone];
    if (obj) fx.bounce(obj, 0.3);
    if (e.zone.startsWith('friend')) {
      const i = Number(e.zone.slice(6));
      const f = friends.friends[i];
      if (e.time - lastYawn[i] > 4000) {
        lastYawn[i] = e.time;
        if (!f.asleep) audio.yawn();
        bubbles.say(f.asleep ? '쿨쿨' : '하암~', f.group, { dy: f.headY + 0.35, color: f.seat.color });
      }
    } else if (e.zone === 'pond' && e.time - (lastZone.get('pond') || 0) > ZONE_COOLDOWN) {
      lastZone.set('pond', e.time);
      waterRings(toLocal(e.point).setY(-0.2), 1);
    }
    hooks.night && hooks.night(e);
  }

  // ---------- entry point
  function handle(e) {
    // deep asleep: the island no longer answers at all
    if (mode === 'off') return;
    const calm = mode !== 'day';
    // from sunset on, a palm is just a tap: smaller rings, smaller reactions
    if (calm) e = { ...e, palm: false };
    // every touch gets an instant ring in the baby's color
    if (e.zone === 'sky') fx.ripple(e.point, e.seat.color, { facing: true, big: e.palm });
    else fx.ripple(e.point, e.seat.color, { big: e.palm, lift: 0.05 });
    if (mode === 'ended') { hooks.ended && hooks.ended(e); return; }
    // calm pace: the same seat gets one reaction per 0.25 s (from sunset, one per 0.6 s)
    if (e.time - lastSeat[e.seat.id] < (calm ? 600 : SEAT_PACE)) return;
    lastSeat[e.seat.id] = e.time;
    hooks.tapped && hooks.tapped(e);
    if (mode === 'night') return nightTap(e);
    // together check: another seat tapped within the window (day only)
    while (recent.length && e.time - recent[0].time > TOGETHER_WINDOW) recent.shift();
    const seats = new Set(recent.map((r) => r.seat));
    recent.push({ seat: e.seat.id, time: e.time });
    let big = false, seatList = [e.seat.id];
    if (!seats.has(e.seat.id) && seats.size >= 1 && e.time - lastBig > BIG_COOLDOWN && !calm) {
      big = true; lastBig = e.time;
      seatList = [...seats, e.seat.id];
      audio.chord(seatList);
      friends.dance(0.1);
      seatList.forEach((s) => bubbles.say('와아!', friends.friends[s].group, { dy: friends.friends[s].headY + 0.35, color: SEATS[s].color }));
    } else {
      audio.chime(e.seat.id, { strength: calm ? 0.6 : e.palm ? 1.3 : 1 });
      friends.clap(e.seat.id, calm ? 0.6 : e.palm ? 1.4 : 1);
    }

    // repeat taps on the same spot stay small (no escalating reward)
    const cooling = e.time - (lastZone.get(e.zone) || 0) < (calm ? ZONE_COOLDOWN * 2 : ZONE_COOLDOWN);
    if (cooling && !big) {
      const obj = island.objects[e.zone];
      if (obj) fx.bounce(obj, 0.35);
      if (e.zone === 'sky') fx.bubbles(e.point, 1);
      return;
    }
    lastZone.set(e.zone, e.time);

    if (e.zone.startsWith('friend')) return friendTap(e, big);
    if (e.zone.startsWith('cloud')) return clouds.tap(e, big);
    if (e.zone === 'ground') return ground(e, big);
    if (e.zone === 'flowerbed') return flowerbed(e, big, seatList);
    if (e.zone === 'pond') return pondTap(e, big);
    if (e.zone.startsWith('bush')) return bushTap(e, big);
    if (e.zone === 'tree') return treeTap(e, big);
    return sky(e, big);
  }

  let time = 0;
  function update(dt) {
    time += dt;
    for (const f of groundFlowers) f.userData.head.rotation.z = Math.sin(time * 1.5 + f.userData.phase) * 0.08;
    for (const f of bedFlowers) f.userData.head.rotation.z = Math.sin(time * 1.3 + f.userData.phase) * 0.07;
  }

  return {
    handle, update, hooks,
    setMode(m) { mode = m; },
    growAt(x, z) { growFlower(groundFlowers, MAX_GROUND_FLOWERS, x, z, SEATS[Math.floor(Math.random() * 4)].color, 1.5); },
    get mode() { return mode; },
    reset() {
      for (const list of [groundFlowers, bedFlowers]) { while (list.length) root.remove(list.shift()); }
      lastBig = -1e9; peekCount = 0; recent.length = 0; lastZone.clear(); lastSeat.fill(-1e9); lastYawn.fill(-1e9);
    },
  };
}
