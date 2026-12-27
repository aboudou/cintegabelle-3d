// Decoupe un maillage en paquets voisins pour ne dessiner que ce qui est dans le champ. Les sommets restent partages : ni copie, ni difference a l'image.
import * as THREE from 'three';
/** rend les morceaux (memes materiau et attributs, un index chacun), d'au plus `max` triangles : coupes successives en deux moities egales, selon la plus grande longueur au sol. Paquets equilibres, donc peu d'appels. */
export function decouper(m, max) {
  const g = m.geometry, I = g.index?.array, P = g.attributes.position.array, n = I ? I.length / 3 : 0; if (n <= max) return [m];
  const C = [0, 2].map(e => { const c = new Float32Array(n); for (let k = 0; k < n; k++) c[k] = P[I[k * 3] * 3 + e] + P[I[k * 3 + 1] * 3 + e] + P[I[k * 3 + 2] * 3 + e]; return c; }), out = [], v = new THREE.Vector3();
  const couper = L => { if (L.length > max) { const [a, b] = C.map(c => { let lo = 1e9, hi = -1e9; for (const k of L) { if (c[k] < lo) lo = c[k]; if (c[k] > hi) hi = c[k]; } return hi - lo; }), c = a > b ? C[0] : C[1]; L.sort((p, q) => c[p] - c[q]); const h = L.length >> 1; couper(L.subarray(0, h)); couper(L.subarray(h)); return; }
    L.sort(); const t = new I.constructor(L.length * 3), b = new THREE.Box3(); L.forEach((k, j) => { for (let e = 0; e < 3; e++) { const i = t[j * 3 + e] = I[k * 3 + e]; b.expandByPoint(v.fromArray(P, i * 3)); } });
    const q = new THREE.BufferGeometry(); for (const a in g.attributes) q.setAttribute(a, g.attributes[a]); q.setIndex(new THREE.BufferAttribute(t, 1)); q.boundingBox = b; q.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
    const o = new THREE.Mesh(q, m.material); o.name = m.name; o.castShadow = m.castShadow; o.receiveShadow = m.receiveShadow; o.renderOrder = m.renderOrder; o.customDepthMaterial = m.customDepthMaterial; o.position.copy(m.position); o.updateMatrix(); o.matrixAutoUpdate = m.matrixAutoUpdate; out.push(o); };
  couper(Uint32Array.from({ length: n }, (_, k) => k)); return out;
}
