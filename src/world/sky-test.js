// Decor d'essai (?skytest=1) : terrain sombre + volumes de batiments brique / enduit clair, pour regler la lumiere sans les autres modules.
import * as THREE from 'three';
export function buildTest(ctx) {
  const { scene, data, groundHeight } = ctx, N = 351, g = new THREE.PlaneGeometry(1400, 1400, N - 1, N - 1).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5a584f, roughness: .95 })); m.receiveShadow = true; scene.add(m);
  const cols = [0xb5694a, 0xe3d5bb, 0xd8c3a0, 0xa85f45, 0xeee6d6].map(c => new THREE.Color(c)), mats = [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 })];
  for (const [n, b] of data.buildings.entries()) { const s = new THREE.Shape(b.ring.map(q => new THREE.Vector2(q[0], -q[1]))); const e = new THREE.ExtrudeGeometry(s, { depth: b.h + 1, bevelEnabled: false }).rotateX(-Math.PI / 2); e.translate(0, b.gmin - 1, 0);
    const c = cols[n % 5], a = new Float32Array(e.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) c.toArray(a, i); e.setAttribute('color', new THREE.BufferAttribute(a, 3)); const o = new THREE.Mesh(e, mats[0]); o.castShadow = o.receiveShadow = true; scene.add(o); }
}
