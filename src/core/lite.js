// Profil telephone : iOS ferme la page au-dela d'environ 1 Go. Les copies en memoire sont donc rendues des que la carte graphique a recu les donnees.
import * as THREE from 'three';
const web = typeof window !== 'undefined', ua = web ? navigator.userAgent : '', Q = new URLSearchParams(web ? location.search : '');   // hors navigateur : controles automatiques
/** telephone ou tablette (un iPad se presente comme un Mac tactile). ?lite=1 pour l'essayer sur ordinateur */
export const LITE = web && (Q.has('lite') ? Q.get('lite') !== '0' : /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || matchMedia('(pointer: coarse)').matches);
/** texture dont l'image source ne resservira pas : liberee apres l'envoi */
export const jetable = t => { if (LITE) t.onUpdate = () => { t.onUpdate = null; const d = t.source.data; if (!d) return; if (d.close) d.close(); else if (d.getContext) d.width = d.height = 1; else if (d.data) d.data = null; }; return t; };
/** geometries fixes : tableau vide apres l'envoi (count, itemSize et le type sont conserves). Les tampons animes (DynamicDraw, instances) sont gardes.
    La boite et la sphere englobantes sont retenues avant, pour les geometries qui partagent ces positions et les demandent plus tard. */
if (LITE) {
  const B = THREE.BufferAttribute.prototype, G = THREE.BufferGeometry.prototype, { computeBoundingSphere: cs, computeBoundingBox: cb } = G;
  B.onUploadCallback = function () { if (this.usage !== THREE.StaticDrawUsage || this.isInstancedBufferAttribute || this.array.byteLength <= 4096) return;
    if (this.itemSize >= 3 && !this.isUint32BufferAttribute && !this.boite) { const b = this.boite = new THREE.Box3().setFromBufferAttribute(this), c = b.getCenter(new THREE.Vector3()), v = new THREE.Vector3(); let r = 0; for (let i = 0; i < this.count; i++) r = Math.max(r, c.distanceToSquared(v.fromBufferAttribute(this, i))); this.sphere = new THREE.Sphere(c, Math.sqrt(r)); }
    this.array = new this.array.constructor(0); };
  const vide = g => { const p = g.attributes.position; return p?.boite && !p.array.length ? p : null; };
  G.computeBoundingSphere = function () { const p = vide(this); if (p) this.boundingSphere = p.sphere.clone(); else cs.call(this); };
  G.computeBoundingBox = function () { const p = vide(this); if (p) this.boundingBox = p.boite.clone(); else cb.call(this); };
}
