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
  morning: { top: '#9cc7ea', horizon: '#f7dcc8', low: '#fdf1e6', sun: '#ffe2c2', sunI: 2.4, env: 'blouberg_sunrise_2_1k.hdr', envI: 0.9 },
  day: { top: '#5d9fe0', horizon: '#b9dcf3', low: '#e3f0f9', sun: '#fff1dc', sunI: 3.6, env: 'spruit_sunrise_1k.hdr', envI: 0.62 },
  sunset: { top: '#8a8fc9', horizon: '#f6b98f', low: '#fbe0cf', sun: '#ffb07a', sunI: 2.2, env: 'venice_sunset_1k.hdr', envI: 0.8 },
  night: { top: '#1d2a4a', horizon: '#3e4f7a', low: '#55658c', sun: '#a9c0ff', sunI: 0.5, env: 'moonless_golf_1k.hdr', envI: 0.35 },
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
  const envCache = {};
  async function env(name) {
    if (!envCache[name]) {
      const hdr = await loader.loadAsync(`${BASE}env/${name}`);
      envCache[name] = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
    }
    return envCache[name];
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

  const effects = quality === 'low'
    ? [bloom, tone, hue, vignette]
    : [tilt, bloom, tone, hue, bc, vignette];
  composer.addPass(new EffectPass(camera, ...effects));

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
  await setTime('day');

  return {
    composer, sun, hemi, sky, setTime,
    setSize(w, h) { composer.setSize(w, h); },
    render(dt) { composer.render(dt); },
  };
}
