import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Деталь модели: форма, цвет, место, поворот, масштаб. */
export function part(g: THREE.BufferGeometry, color: string, p: [number, number, number], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) {
  const q = g.index ? g.toNonIndexed() : g.clone();
  q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
  q.deleteAttribute('uv');
  q.computeVertexNormals();
  const n = q.getAttribute('position').count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  q.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return q;
}
export const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, r: [number, number, number] = [0, 0, 0]) => part(new THREE.BoxGeometry(w, h, d), color, [x, y, z], r);
export const cyl = (r1: number, r2: number, h: number, n: number, color: string, x = 0, y = 0, z = 0, r: [number, number, number] = [0, 0, 0]) => part(new THREE.CylinderGeometry(r1, r2, h, n), color, [x, y, z], r);
/** Выпуклый профиль в плоскости XY, вытянутый по Z. */
export function slab(pts: [number, number][], depth: number, color: string, y = 0) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth, bevelEnabled: false });
  g.translate(0, y, -depth / 2);
  return part(g, color, [0, 0, 0]);
}
export const merge = (l: THREE.BufferGeometry[]) => mergeGeometries(l)!;

const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), K = new THREE.Color();

/** Набор одинаковых мелких моделей, который заново заполняется каждый кадр. */
export class Pool {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(scene: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, private max: number, shadow = false) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.setColorAt(0, K.set('#fff'));
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.count = 0;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, color: string | THREE.Color = '#fff') {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz)));
    this.mesh.setColorAt(this.n++, K.set(color));
  }
  end() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
}
