import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import {
  EffectComposer, RenderPass, EffectPass,
  BloomEffect, TiltShiftEffect, ToneMappingEffect, ToneMappingMode,
  VignetteEffect, HueSaturationEffect, BrightnessContrastEffect, KernelSize,
} from 'postprocessing';

// The look: a real miniature diorama photographed with a tilt-shift lens.
// Realism comes from light (HDRI + soft sun shadows) and the lens (tilt-shift
// blur, gentle bloom, filmic tone), not from heavy geometry.

const BASE = import.meta.env.BASE_URL;

// Sky colors per time of day (top, horizon, below-horizon cloud sea)
export const SKIES = {
  morning: { top: '#9cc7ea', horizon: '#f7dcc8', low: '#fdf1e6', sun: '#ffe2c2', sunI: 2.4, env: 'blouberg_sunrise_2_1k.hdr', envI: 0.9, hemi: 0.35, sunPos: [-9, 5, 6], cloud: '#fff4ec', cloudE: '#ffe9dc', cloudEI: 0.38 },
  day: { top: '#5d9fe0', horizon: '#b9dcf3', low: '#e3f0f9', sun: '#fff1dc', sunI: 3.6, env: 'spruit_sunrise_1k.hdr', envI: 0.62, hemi: 0.35, sunPos: [-9, 9, 5], cloud: '#ffffff', cloudE: '#f4f8ff', cloudEI: 0.38 },
  sunset: { top: '#6f6aae', horizon: '#f79a62', low: '#f3b996', sun: '#ff9a5c', sunI: 2.4, env: 'venice_sunset_1k.hdr', envI: 0.75, hemi: 0.28, sunPos: [9, 3.5, 4], cloud: '#ffd2b8', cloudE: '#ff9e72', cloudEI: 0.3 },
  night: { top: '#16223f', horizon: '#34466f', low: '#4a5a80', sun: '#a9c0ff', sunI: 0.9, env: 'moonless_golf_1k.hdr', envI: 0.5, hemi: 0.22, sunPos: [6, 9, 6], cloud: '#7d88b0', cloudE: '#2a3560', cloudEI: 0.25 },
};

function makeSkyDome() {
  const uniforms = {
    top: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    low: { value: new THREE.Color() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 top; uniform vec3 horizon; uniform vec3 low;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 c = h > 0.0
          ? mix(horizon, top, pow(smoothstep(0.0, 0.9, h), 0.7))
          : mix(horizon, low, smoothstep(0.0, -0.35, h));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), mat);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  return { dome, uniforms };
}

export async function createLook(renderer, scene, camera, { quality = 'high' } = {}) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // done in the effect chain
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const loader = new HDRLoader();
  const envCache = {}, envLoading = {};
  function env(name) {
    envLoading[name] ??= loader.loadAsync(`${BASE}env/${name}`).then((hdr) => {
      envCache[name] = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      return envCache[name];
    });
    return envLoading[name];
  }

  const { dome, uniforms: sky } = makeSkyDome();
  scene.add(dome);

  // Sun: warm key light with soft shadows tight around the island
  const sun = new THREE.DirectionalLight('#fff6e8', 3);
  sun.position.set(-9, 9, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  const sc = sun.shadow.camera;
  sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  // Soft fill from the sky so shadows never go black
  const hemi = new THREE.HemisphereLight('#dfeefa', '#8a7a5c', 0.35);
  scene.add(hemi);

  // Effect chain
  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: quality === 'high' ? 4 : 0,
  });
  composer.addPass(new RenderPass(scene, camera));

  const tilt = new TiltShiftEffect({
    offset: 0.02, rotation: 0, focusArea: 0.62, feather: 0.38,
    kernelSize: quality === 'high' ? KernelSize.LARGE : KernelSize.MEDIUM,
    resolutionScale: 0.5,
  });
  const bloom = new BloomEffect({
    luminanceThreshold: 0.82, luminanceSmoothing: 0.25, intensity: 0.55, mipmapBlur: true, radius: 0.7,
  });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  const hue = new HueSaturationEffect({ saturation: 0.0 });
  const bc = new BrightnessContrastEffect({ brightness: 0.02, contrast: 0.06 });
  const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.38 });

  // two effect chains; only one is on. 'low' skips the tilt-shift blur.
  const passHigh = new EffectPass(camera, tilt, bloom, tone, hue, bc, vignette);
  const passLow = new EffectPass(camera, bloom, tone, hue, vignette);
  composer.addPass(passHigh);
  composer.addPass(passLow);
  let current = '';
  function setQuality(q) {
    if (q === current) return;
    current = q;
    const high = q !== 'low';
    passHigh.enabled = high;
    passLow.enabled = !high;
    passHigh.renderToScreen = high;
    passLow.renderToScreen = !high;
    composer.multisampling = high ? 4 : 0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 2 : 1.25));
    const size = high ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    // updateStyle false: never write a pixel width onto the canvas. The canvas is
    // sized by CSS (inset 0, 100%); a written width froze it at the portrait width
    // after turning a phone or tablet to landscape.
    const cur = renderer.getSize(new THREE.Vector2());
    composer.setSize(cur.x, cur.y, false);
  }
  setQuality(quality);

  // preload every time-of-day light so blending never waits
  Object.values(SKIES).forEach((s) => env(s.env).catch(() => {})); // the rest load in the background
  const ca = new THREE.Color(), cb = new THREE.Color();
  // smoothly mix two times of day (u: 0 = a, 1 = b)
  function blend(a, b, u) {
    const A = SKIES[a], B = SKIES[b];
    const mix = (k, out) => out.copy(ca.set(A[k]).lerp(cb.set(B[k]), u));
    mix('top', sky.top.value); mix('horizon', sky.horizon.value); mix('low', sky.low.value); mix('sun', sun.color);
    sun.intensity = A.sunI + (B.sunI - A.sunI) * u;
    hemi.intensity = A.hemi + (B.hemi - A.hemi) * u;
    sun.position.set(...A.sunPos.map((v, i) => v + (B.sunPos[i] - v) * u));
    const near = u < 0.5 ? A : B;
    scene.environment = envCache[near.env] || envCache[(u < 0.5 ? B : A).env] || scene.environment;
    // dip the image light around the swap so the change is not noticed
    const dip = 1 - 0.35 * Math.sin(Math.PI * u);
    scene.environmentIntensity = (A.envI + (B.envI - A.envI) * u) * dip;
    for (const m of cloudMats) {
      mix('cloud', m.color); mix('cloudE', m.emissive);
      m.emissiveIntensity = A.cloudEI + (B.cloudEI - A.cloudEI) * u;
    }
  }
  const cloudMats = [];

  async function setTime(name) {
    const s = SKIES[name];
    sky.top.value.set(s.top);
    sky.horizon.value.set(s.horizon);
    sky.low.value.set(s.low);
    sun.color.set(s.sun);
    sun.intensity = s.sunI;
    scene.environment = await env(s.env);
    scene.environmentIntensity = s.envI;
  }
  await setTime('morning');

  return {
    composer, sun, hemi, sky, setTime, blend, setQuality, cloudMats,
    get quality() { return current; },
    setSize(w, h) { composer.setSize(w, h, false); },
    // keep the play area sharp on every screen: yMin..yMax in clip space (-1 bottom, 1 top).
    // Only what lies outside (sky, cloud sea, the island's underside) gets the lens blur.
    setFocus(yMin, yMax) {
      const half = Math.max(0.1, (yMax - yMin) / 2 + 0.04);
      tilt.offset = (yMin + yMax) / 2;
      tilt.feather = 0.35;
      tilt.focusArea = half + tilt.feather;
    },
    render(dt) { composer.render(dt); },
  };
}
