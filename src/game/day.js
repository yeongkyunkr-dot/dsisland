import * as THREE from 'three';

// One play = one day on the island: morning -> day -> sunset -> night -> asleep.
// The clock runs on real time; every reacted tap nudges it a little forward,
// so the sun visibly moves when babies play. The end is the island falling
// asleep, never a "play again" button.

// sky keyframes over progress p (0..1)
const KEYS = [[0, 'morning'], [0.08, 'morning'], [0.16, 'day'], [0.82, 'day'], [0.89, 'sunset'], [0.94, 'sunset'], [0.985, 'night'], [1, 'night']];
const SUNSET_AT = 0.85;
const NIGHT_AT = 0.95;
const DOTS = 10;
// after the goodnight screen shows, taps still twinkle for this long; then the
// island stops answering and the screen slowly goes dark
const DEEP_SLEEP_MS = 15000;
// the only voice lines allowed from sunset on (no peekaboo, duck, together...)
const CALM_VOICES = ['sunset', 'goodnight'];

export function createDay({ scene, look, audio, reactions, friends, fx, bubbles, music }) {
  let length = 600;        // seconds
  let t = 0, bonus = 0;
  let running = false, paused = false;
  let phase = 'idle';      // idle | morning | day | sunset | night | ended
  const sleepAt = [0.955, 0.967, 0.979, 0.991];
  const asleep = [false, false, false, false];
  let endT = 0;
  let showT = 0, deepT = 0;

  // ---------- progress dots (top center)
  const bar = document.createElement('div');
  bar.id = 'daybar';
  bar.innerHTML = `<b class="sunicon"></b>${'<i></i>'.repeat(DOTS)}`;
  document.body.appendChild(bar);
  const dots = [...bar.querySelectorAll('i')];
  const icon = bar.querySelector('.sunicon');

  // ---------- night: stars on the sky, fireflies around the island
  const starGeo = new THREE.BufferGeometry();
  {
    const a = [];
    for (let i = 0; i < 220; i++) {
      const th = Math.random() * Math.PI * 2, ph = 0.12 + Math.random() * 0.9;
      a.push(Math.cos(th) * Math.cos(ph) * 120, Math.sin(ph) * 120, Math.sin(th) * Math.cos(ph) * 120);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
  }
  const starMat = new THREE.PointsMaterial({ color: '#fff6cf', size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -0.5;
  scene.add(stars);

  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,250,190,1)'); g.addColorStop(0.25, 'rgba(255,236,120,.8)'); g.addColorStop(1, 'rgba(255,220,90,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const flyMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const flies = [];
  function addFly(pos, life = Infinity) {
    const s = new THREE.Sprite(flyMat.clone());
    s.scale.setScalar(0.35);
    s.position.copy(pos);
    s.userData = { o: pos.clone(), ph: Math.random() * 6, sp: 0.4 + Math.random() * 0.5, life, age: 0 };
    scene.add(s);
    flies.push(s);
  }
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 4.5;
    addFly(new THREE.Vector3(Math.cos(a) * r, 0.5 + Math.random() * 1.6, Math.sin(a) * r));
  }
  let nightAmt = 0;

  // night taps make a few fireflies where the finger was
  reactions.hooks.night = (e) => {
    for (let i = 0; i < 3; i++) addFly(e.point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8)), 6);
    audio.chime(e.seat.id, { strength: 0.35 });
  };
  // after the end: only a soft note and a twinkle
  reactions.hooks.ended = (e) => {
    music && music.lullabyNote();
    addFly(e.point.clone().add(new THREE.Vector3(0, 0.4, 0)), 4);
  };
  reactions.hooks.tapped = () => { if (running && phase === 'day') bonus = Math.min(length * 0.2, bonus + length * 0.0025); };

  // ---------- end overlay
  const end = document.createElement('div');
  end.id = 'nightfall';
  end.innerHTML = '<div class="msg"><p class="big">잘 자요, 내일 또 만나요</p><p class="tip"></p></div>';
  document.body.appendChild(end);
  const AFTER = ['창밖에서 구름을 찾아보세요', '오늘 본 오리처럼 꽥꽥 흉내 내 보세요', '인형 친구를 토닥토닥 재워 주세요', '꽃 그림책을 함께 펼쳐 보세요'];

  function progress() { return Math.min(1, (t + bonus) / length); }

  function skyAt(p) {
    for (let i = 0; i < KEYS.length - 1; i++) {
      const [p0, a] = KEYS[i], [p1, b] = KEYS[i + 1];
      if (p <= p1) {
        const u = p1 > p0 ? (p - p0) / (p1 - p0) : 1;
        return [a, b, u * u * (3 - 2 * u)];
      }
    }
    return ['night', 'night', 1];
  }

  function setPhase(next) {
    if (next === phase) return;
    phase = next;
    document.body.dataset.phase = next;
    if (next === 'morning') {
      setTimeout(() => { if (phase === 'morning' || phase === 'day') audio.voiceSoon('morning', { priority: true }, 5000); }, 1500);
      friends.stretch();
      music && music.setMood('morning');
    } else if (next === 'day') {
      music && music.setMood('day');
    } else if (next === 'sunset') {
      reactions.setMode('sunset');
      audio.setCalm(0.7, CALM_VOICES);
      audio.voiceSoon('sunset', { priority: true });
      music && music.setMood('sunset');
    } else if (next === 'night') {
      reactions.setMode('night');
      audio.setCalm(0.45, CALM_VOICES);
      music && music.setMood('night');
    } else if (next === 'ended') {
      reactions.setMode('ended');
      audio.voiceSoon('goodnight', { priority: true });
      music && music.setMood('end');
      end.querySelector('.tip').textContent = `화면 밖 놀이 · ${AFTER[Math.floor(Math.random() * AFTER.length)]}`;
      audio.setCalm(0.35, CALM_VOICES);
      showT = setTimeout(() => {
        end.classList.add('show');
        deepT = setTimeout(() => {
          reactions.setMode('off');
          end.classList.add('deep');
        }, DEEP_SLEEP_MS);
      }, 2500);
    }
  }

  function start(seconds) {
    length = seconds;
    t = 0; bonus = 0; endT = 0;
    running = true; paused = false; phase = 'idle';
    asleep.fill(false);
    clearTimeout(showT); clearTimeout(deepT);
    end.classList.remove('deep');
    audio.setCalm(1, null);
    friends.friends.forEach((f, i) => friends.sleep(i, false));
    end.classList.remove('show');
    reactions.setMode('day');
    bar.classList.add('show');
    setPhase('morning');
  }

  // realDt: wall-clock seconds, so a slow device still ends on time
  function update(dt, realDt = dt) {
    if (running && !paused && phase !== 'ended') t += realDt;
    const p = progress();
    const [a, b, u] = skyAt(p);
    look.blend(a, b, u);

    if (running && !paused) {
      if (p >= 1) {
        endT += realDt;
        if (phase !== 'ended' && endT > 3) setPhase('ended');
      } else if (p >= NIGHT_AT) setPhase('night');
      else if (p >= SUNSET_AT) setPhase('sunset');
      else if (p >= 0.08) setPhase('day');
      // friends fall asleep one by one
      sleepAt.forEach((at, i) => {
        if (!asleep[i] && p >= at) {
          asleep[i] = true;
          friends.sleep(i, true);
          bubbles.say('쿨쿨', friends.friends[i].group, { dy: friends.friends[i].headY + 0.35 });
        }
      });
    }

    // stars and fireflies follow the darkness
    const dark = p < 0.9 ? 0 : Math.min(1, (p - 0.9) / 0.07);
    nightAmt += (dark - nightAmt) * Math.min(1, dt * 1.5);
    starMat.opacity = nightAmt * 0.9;
    const now = performance.now() / 1000;
    for (let i = flies.length - 1; i >= 0; i--) {
      const f = flies[i], d = f.userData;
      d.age += dt;
      if (d.age > d.life) { scene.remove(f); f.material.dispose(); flies.splice(i, 1); continue; }
      f.position.set(d.o.x + Math.sin(now * d.sp + d.ph) * 0.5, d.o.y + Math.sin(now * d.sp * 1.3 + d.ph) * 0.25, d.o.z + Math.cos(now * d.sp * 0.8 + d.ph) * 0.5);
      const glow = 0.55 + 0.45 * Math.sin(now * 1.6 + d.ph * 3); // slow, under 1 Hz
      const tapFly = d.life !== Infinity;
      const fade = tapFly ? Math.min(1, d.age * 3, (d.life - d.age) / 1.5) : nightAmt;
      f.material.opacity = fade * glow;
    }

    // progress dots
    const lit = Math.floor(p * DOTS + 0.0001);
    dots.forEach((d, i) => d.classList.toggle('on', i < lit));
    icon.className = `sunicon ${p >= NIGHT_AT ? 'moon' : p >= SUNSET_AT ? 'dusk' : ''}`;
    icon.style.left = `calc(19px + ${Math.min(p, 1).toFixed(4)} * (100% - 38px))`;
  }

  return {
    start, update,
    pause(v) { paused = v; },
    get phase() { return phase; },
    get deepAsleep() { return end.classList.contains('deep'); },
    get running() { return running; },
    get progress() { return progress(); },
    skipTo(p) { t = p * length - bonus; },
  };
}
