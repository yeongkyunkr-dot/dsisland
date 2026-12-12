import * as THREE from 'three';

// Small reactions that every tap gets, so nothing ever feels dead.
// All motion is slow and soft: no flashes, nothing faster than ~3 per second.

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

export function createFx(scene, camera) {
  const live = [];

  // --- ripple: a soft colored ring where the finger landed
  const ringGeo = new THREE.RingGeometry(0.72, 1, 48);
  function ripple(point, color, { big = false, facing = false, lift = 0.03, size: sz = 0, life: lf = 0 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(ringGeo, mat);
    m.position.copy(point);
    if (facing) m.quaternion.copy(camera.quaternion);
    else { m.rotation.x = -Math.PI / 2; m.position.y += lift; }
    m.renderOrder = 5;
    scene.add(m);
    const life = lf || (big ? 1.1 : 0.75), size = sz || (big ? 1.5 : 0.75);
    live.push({ t: 0, life, step(t) {
      const k = easeOut(t / life);
      m.scale.setScalar(0.1 + k * size);
      mat.opacity = 0.85 * (1 - k);
    }, end() { scene.remove(m); mat.dispose(); } });
  }

  // --- bounce: squash and stretch an object, then settle
  const bouncing = new Map(); // obj -> { base, anim }
  function bounce(obj, strength = 1) {
    if (!obj) return;
    let rec = bouncing.get(obj);
    if (!rec) { rec = { base: obj.scale.clone(), anim: null }; bouncing.set(obj, rec); }
    const base = rec.base;
    // a new tap while still wobbling restarts the same wobble from where it is,
    // instead of stacking a second one on top (that made it shake)
    if (rec.anim) { rec.anim.t = Math.min(rec.anim.t, 0.08); rec.anim.strength = Math.max(rec.anim.strength * 0.6, strength); return; }
    const life = 0.6;
    const anim = { t: 0, life, strength, step(t) {
      const u = t / life;
      const s = Math.sin(u * Math.PI * 2.5) * (1 - u) * (1 - u) * 0.14 * anim.strength;
      obj.scale.set(base.x * (1 - s * 0.5), base.y * (1 + s), base.z * (1 - s * 0.5));
    }, end() { obj.scale.copy(base); rec.anim = null; } };
    rec.anim = anim;
    live.push(anim);
  }

  // --- bubbles: iridescent soap bubbles that drift up and pop softly
  const bubbleMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec3 vN; varying vec3 vV;
      vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
      void main() {
        vec3 n = normalize(vN + vec3(1e-5)); vec3 vv = normalize(vV + vec3(1e-5));
        float f = clamp(1.0 - max(dot(n, vv), 0.0), 0.0, 1.0);
        vec3 film = mix(vec3(1.0), hue(f * 1.6 + uTime * 0.05 + n.y * 0.3), 0.55);
        float spec = pow(max(dot(reflect(-vv, n), normalize(vec3(-0.4, 0.8, 0.45))), 0.0), 60.0);
        float a = 0.06 + pow(f, 2.5) * 0.75 + spec;
        gl_FragColor = vec4(clamp(film * (0.85 + spec * 2.0), 0.0, 4.0), clamp(a, 0.0, 1.0));
      }`,
  });
  const bubbleGeo = new THREE.SphereGeometry(1, 32, 24);
  const MAX_BUBBLES = 40;
  let bubbleCount = 0;
  function bubbles(point, n = 5) {
    for (let i = 0; i < n && bubbleCount < MAX_BUBBLES; i++) {
      bubbleCount++;
      const m = new THREE.Mesh(bubbleGeo, bubbleMat);
      const r = 0.12 + Math.random() * 0.2;
      const start = point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.8));
      m.position.copy(start);
      m.renderOrder = 10;
      scene.add(m);
      const life = 4 + Math.random() * 3, phase = Math.random() * 6, drift = (Math.random() - 0.5) * 0.6;
      live.push({ t: -i * 0.08, life, step(t) {
        if (t < 0) { m.visible = false; return; }
        m.visible = true;
        const grow = easeOutBack(Math.min(1, t / 0.5));
        const pop = t > life - 0.25 ? 1 + (t - (life - 0.25)) * 4 : 1; // swell a little, then vanish
        m.scale.setScalar(Math.max(0.002, r * grow * pop));
        m.position.set(start.x + Math.sin(t * 1.3 + phase) * 0.25 + drift * t, start.y + t * 0.55, start.z + Math.cos(t * 1.1 + phase) * 0.2);
      }, end() { scene.remove(m); bubbleCount--; } });
    }
  }

  // generic animation: step(t, u) each frame for `life` seconds, then end()
  function tween(life, step, end = () => {}, delay = 0) {
    live.push({ t: -delay, life, step(t) { if (t >= 0) step(t, t / life); }, end });
  }

  function update(dt) {
    bubbleMat.uniforms.uTime.value += dt;
    for (let i = live.length - 1; i >= 0; i--) {
      const a = live[i];
      a.t += dt;
      if (a.t >= a.life) { a.end(); live.splice(i, 1); } else a.step(a.t);
    }
  }

  return { ripple, bounce, bubbles, tween, update };
}
