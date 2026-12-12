import * as THREE from 'three';

// The camera never moves by the baby's hand. It sits at a fixed angle and
// pulls back or in until every key point of the island is on screen:
// iPad (4:3), iPhone Duo unfolded (near square), iPhone / Duo folded.
const TARGET = new THREE.Vector3(0, 0.1, 0);
const PITCH = THREE.MathUtils.degToRad(22); // looking down
const MARGIN = 0.9; // keep points inside 90% of the frame

// rim, tree top, a peek of the underside
const KEY_POINTS = [];
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  KEY_POINTS.push(new THREE.Vector3(Math.cos(a) * 6.0, 0.2, Math.sin(a) * 6.0));
}
KEY_POINTS.push(new THREE.Vector3(0.15, 3.9, -3.7), new THREE.Vector3(0, -2.6, 0.5));

const v = new THREE.Vector3();
function fits(camera) {
  camera.updateMatrixWorld();
  for (const p of KEY_POINTS) {
    v.copy(p).project(camera);
    if (Math.abs(v.x) > MARGIN || Math.abs(v.y) > MARGIN) return false;
  }
  return true;
}

function place(camera, dist) {
  camera.position.set(TARGET.x, TARGET.y + Math.sin(PITCH) * dist, TARGET.z + Math.cos(PITCH) * dist);
  camera.lookAt(TARGET);
  camera.updateProjectionMatrix();
}

export function fitCamera(camera, aspect) {
  camera.aspect = aspect;
  camera.fov = aspect < 1 ? 40 : 30;
  camera.near = 0.5;
  camera.far = 400;
  let dist = 10;
  place(camera, dist);
  while (!fits(camera) && dist < 80) { dist += 0.25; place(camera, dist); }
  return dist;
}

export const CAMERA_TARGET = TARGET;
