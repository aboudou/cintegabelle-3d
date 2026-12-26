// Ombres : les n0 premieres instances touchent la cascade la plus proche, les autres seulement la suivante ; au-dela, les imposteurs portent l'ombre.
// Instances du feuillage et du bois : listes refaites a chaque image (visibilite, niveau de detail), une pour la camera, une pour l'ombre proche.
import * as THREE from 'three';
const ST = 16, WHITE = new THREE.Color(1, 1, 1);
const attr = (g, name, arr, n, norm) => g.setAttribute(name, new THREE.BufferAttribute(arr, n, norm));
/** tableaux du worker -> attributs three */
export const leafGeometry = d => { const g = new THREE.BufferGeometry(); attr(g, 'position', d.pos, 3); attr(g, 'aOff', d.off, 4, true); attr(g, 'uv', d.uv, 2, true); attr(g, 'aNor', d.nor, 4, true); g.setAttribute('normal', g.attributes.aNor); attr(g, 'aDat', d.dat, 4, true); g.setIndex(new THREE.BufferAttribute(d.pos.length / 3 < 65536 ? new Uint16Array(d.idx) : d.idx, 1)); return g; };
export const woodGeometry = d => { const g = new THREE.BufferGeometry(); attr(g, 'position', d.pos, 3); attr(g, 'aNor', d.nor, 4, true); g.setAttribute('normal', g.attributes.aNor); attr(g, 'uv', d.uv, 2); attr(g, 'aDat', d.dat, 4, true); g.setIndex(new THREE.BufferAttribute(d.pos.length / 3 < 65536 ? new Uint16Array(d.idx) : d.idx, 1)); return g; };
/** un lot = une geometrie de feuilles et/ou de bois, dessinee n fois */
export class Batch {
  constructor(group, mats, leaf, wood, cap, name, cast = false) {
    this.cap = cap; this.n = this.n0 = 0; this.cast = cast; this.meshes = []; this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * ST), ST).setUsage(THREE.DynamicDrawUsage);
    const mk = (src, mat, order, depth) => { if (!src?.index?.count) return; const g = new THREE.InstancedBufferGeometry(); g.index = src.index; Object.assign(g.attributes, src.attributes); ['iA', 'iB', 'iC', 'iD'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4))); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = order; m.name = name; m.visible = false; m.receiveShadow = !cast;
      if (cast) { m.castShadow = true; m.customDepthMaterial = depth; m.onBeforeShadow = (r, o, c, sc) => { g.instanceCount = sc.far > 1500 || sc.right > 340 ? 0 : sc.right < 40 && this.n0 >= 0 ? this.n0 : this.n; }; m.onAfterShadow = () => { g.instanceCount = 0; }; }
      group.add(m); this.meshes.push(m); };
    if (cast) { mk(leaf, mats.none, 0, mats.leaf.depth); mk(wood, mats.none, 0, mats.wood.depth); } else { mk(wood, mats.wood.color, 0); mk(leaf, mats.leaf.pre, 1); mk(leaf, mats.leaf.color, 2); }
  }
  put(x, y, z, yaw, sx, sy, sz, ls, c, h, fade) { if (this.n >= this.cap) return; const a = this.buf.array, o = this.n++ * ST; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = yaw; a[o + 4] = sx; a[o + 5] = sy; a[o + 6] = sz; a[o + 7] = ls; a[o + 8] = c[0]; a[o + 9] = c[1]; a[o + 10] = c[2]; a[o + 11] = h; a[o + 12] = fade; }
  flush() { const n = this.n; if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * ST); this.buf.needsUpdate = true; } for (const m of this.meshes) { m.visible = n > 0; if (!this.cast) m.geometry.instanceCount = n; } }
}
