// Versions Allégée et Économe (choix : profil.js). iOS ferme la page au-dela d'environ 1 Go. Les copies en memoire sont donc rendues des que la carte graphique a recu les donnees.
import * as THREE from 'three';
import { ETAT } from './profil.js';
/** version allegee (telephone, tablette, petit ordinateur) ; MINI : la plus legere, sans habitants, textures encore reduites. ?lite=1 ou ?quality=mini pour les essayer */
export const MINI = ETAT.profil === 'mini', LITE = MINI || ETAT.profil === 'lite';
/** texture dont l'image source ne resservira pas : liberee apres l'envoi */
const attente = new Set();
export const jetable = t => { if (LITE) attente.add(t).size && (t.onUpdate = () => { t.onUpdate = null; attente.delete(t); const d = t.source.data; if (!d) return; if (d.close) d.close(); else if (d.getContext) d.width = d.height = 1; else if (d.data) d.data = null; }); return t; };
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
/** envoie tout de suite a la carte graphique les textures et geometries deja pretes. Sans cela, tout le village attendrait la premiere image en memoire vive :
    c'est la pointe du chargement, celle qui fait fermer la page. Un triangle hors champ par geometrie suffit : three envoie alors tous ses tableaux. */
let E = null; const fait = new WeakSet();
export function verser(renderer, scene) {
  if (!LITE) return; for (const t of [...attente]) if (t.version > 0) renderer.initTexture(t); attente.clear();
  E ||= { s: new THREE.Scene(), c: new THREE.Camera(), t: new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), m: new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4( 2., 2., 2., 1. ); }', fragmentShader: 'void main() { gl_FragColor = vec4( 0. ); }', depthTest: false, depthWrite: false }) };
  const fixe = a => a && !a.isInterleavedBufferAttribute && !a.isInstancedBufferAttribute && a.usage === THREE.StaticDrawUsage;
  scene.traverse(o => { const g = o.geometry; if (!o.isMesh || !g?.attributes?.position || fait.has(g)) return; fait.add(g); let q = g; const L = Object.entries(g.attributes).filter(([, a]) => fixe(a)); if (![...L.map(l => l[1]), g.index].some(a => a?.array?.byteLength > 4096)) return;
    if (g.isInstancedBufferGeometry || L.length < Object.keys(g.attributes).length) { q = new THREE.BufferGeometry(); for (const [k, a] of L) q.attributes[k] = a; q.index = g.index; if (!q.attributes.position) return; }
    const m = new THREE.Mesh(q, E.m); m.frustumCulled = false; m.matrixAutoUpdate = false; E.s.add(m); });
  if (!E.s.children.length) return; const r = renderer.getRenderTarget(), a = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(E.t); renderer.render(E.s, E.c); renderer.setRenderTarget(r); renderer.shadowMap.autoUpdate = a; E.s.clear();
}
