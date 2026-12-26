// Moulin du Calvaire, d'apres une photo de reference ; cotes et orientation relevees sur le LiDAR et la vue aerienne IGN.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Block, L, M, hex } from './buildings_mesh.js';
export const WINDMILL = 'BATIMENT0000000348056624';
const CX = 41.2, CZ = -40.6, R0 = 3.05, R1 = 2.42, HT = 6.5, HC = 2.85, CAP = 231, DOOR = 153, SPAN = 5.9;   // axe des ailes et porte : caps en degres (0 = nord)
const rad = Math.PI / 180, rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(4211);
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const plaster = () => canvas(2048, 512, (g, w, h) => {
  g.fillStyle = '#cfc4ab'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { const x = rng() * w, y = rng() * h, r = 8 + rng() * 60, a = .02 + rng() * .05; g.fillStyle = rng() < .5 ? `rgba(150,135,105,${a})` : `rgba(236,228,208,${a})`; for (const d of [-w, 0, w]) { g.beginPath(); g.ellipse(x + d, y, r, r * (.4 + rng()), 0, 0, 7); g.fill(); } }
  for (let i = 0; i < 46; i++) { const x = rng() * w, l = h * (.15 + rng() * .55), k = 3 + rng() * 12, q = g.createLinearGradient(0, 0, 0, l), a = .1 + rng() * .22; q.addColorStop(0, `rgba(74,66,50,${a})`); q.addColorStop(1, 'rgba(74,66,50,0)'); g.fillStyle = q; g.fillRect(x, 0, k, l); }
  const b = g.createLinearGradient(0, h * .86, 0, h); b.addColorStop(0, 'rgba(96,98,70,0)'); b.addColorStop(1, 'rgba(86,92,62,.42)'); g.fillStyle = b; g.fillRect(0, h * .86, w, h);
  const im = g.getImageData(0, 0, w, h), d = im.data; for (let i = 0; i < d.length; i += 4) { const n = (rng() - .5) * 16; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(im, 0, 0); });
const planks = () => canvas(1024, 512, (g, w, h) => { const n = 40, k = w / n; for (let i = 0; i < n; i++) { const v = 62 + rng() * 34; g.fillStyle = `rgb(${v + 8},${v},${v - 6})`; g.fillRect(i * k, 0, k, h); for (let j = 0; j < 14; j++) { g.fillStyle = `rgba(${rng() < .5 ? '25,20,18' : '150,140,130'},${.05 + rng() * .12})`; g.fillRect(i * k + rng() * k, 0, 1 + rng() * 2, h); } g.fillStyle = 'rgba(14,11,10,.75)'; g.fillRect(i * k, 0, 2, h); } });
export async function create(ctx) {
  const { scene, uniforms } = ctx, base = ctx.groundHeight(CX, CZ) - .02, root = new THREE.Group(); root.name = 'moulin'; root.position.set(CX, base, CZ);
  const dir = c => [Math.sin(c * rad), -Math.cos(c * rad)], rAt = y => R0 + (R1 - R0) * y / HT, tilt = Math.atan((R0 - R1) / HT);
  const wallM = new THREE.MeshStandardMaterial({ map: plaster(), roughness: .94 }), woodM = new THREE.MeshStandardMaterial({ map: planks(), roughness: .85 }), darkM = new THREE.MeshStandardMaterial({ color: 0x4a423b, roughness: .8 }), doorM = new THREE.MeshStandardMaterial({ color: 0x4c5057, roughness: .7 }), brickM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
  // materiau HD des facades quand il existe : memes volumes, matieres photographiees (enduit ancien, planches, bois peint, terre cuite)
  const hd = ctx.modules.buildings?.detailMaterial && ctx.modules.buildings.material, K = hd && new Block(), LAY = hd && new Map([[wallM, [L.ENDUIT_OLD, hex(0xd9cfb8)]], [woodM, [L.BOIS, hex(0x5d564f)]], [darkM, [L.BOISL, hex(0x55493f)]], [doorM, [L.BOISL, hex(0x585d66)]], [brickM, [L.GRATTE, null]]]);
  const bake = (geo, m) => { const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, [lay, col] = LAY.get(m); for (let i = 0; i < p.count; i += 3) { const at = K.n; for (let k = i; k < i + 3; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), nx = n.getX(k), ny = n.getY(k), nz = n.getZ(k); let u, v; if (lay === L.ENDUIT_OLD || (lay === L.BOIS && y > HT - .2 && Math.hypot(x, z) < R1 + .6)) { let a = Math.atan2(x, z); const a0 = Math.atan2(p.getX(i) + p.getX(i + 1) + p.getX(i + 2), p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)); if (a - a0 > Math.PI) a -= 2 * Math.PI; else if (a0 - a > Math.PI) a += 2 * Math.PI; if (Math.hypot(x, z) < .1) a = a0; u = a * (lay === L.BOIS ? 1.9 : 2.75); v = -y; } else { const h = Math.hypot(nx, nz); if (h > .3) { u = (x * nz - z * nx) / h; v = -y; } else { u = x; v = z; } }
        K.mat(lay, c ? [c.getX(k), c.getY(k), c.getZ(k)].map(q => Math.min(255, Math.pow(q, 1 / 2.2) * 255)) : col, .41); K.v(x + CX, y + base, z + CZ, nx, ny, nz, u * M, v * M, lay === L.ENDUIT_OLD ? y : 200, lay === L.ENDUIT_OLD ? HT - y : 200); } K.t(at, at + 1, at + 2); } };
  const add = (geos, m) => { const o = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], m); o.castShadow = o.receiveShadow = true; if (hd) bake(o.geometry, m); else root.add(o); return o; };
  // tour : fut legerement tronconique, prolonge sous le sol
  const g0 = rAt(-1); add([new THREE.CylinderGeometry(R1, g0, HT + 1, 72, 1, true).translate(0, (HT - 1) / 2, 0)], wallM);
  // calotte : cone de planches, avant-corps de l'arbre, sabliere
  const cone = new THREE.CylinderGeometry(.05, R1 + .22, HC, 40, 1, false).translate(0, HT + HC / 2 - .05, 0), F = new THREE.Matrix4().makeRotationY(Math.PI - CAP * rad);   // +z local -> cap des ailes
  const nose = new THREE.BufferGeometry(), w = 1.02, y0 = HT + .02, y1 = HT + 2.25, zf = R1 + .3, P = [[-w, y0, 0], [w, y0, 0], [0, y1, 0], [-w, y0, zf], [w, y0, zf], [0, y1, zf]], pos = [], uv = [], tri = (...i) => i.forEach(k => { pos.push(...P[k]); uv.push((P[k][0] + P[k][2]) * .16, P[k][1] * .25); });
  tri(3, 4, 5); tri(1, 2, 5); tri(1, 5, 4); tri(0, 3, 5); tri(0, 5, 2); tri(0, 1, 4); tri(0, 4, 3); nose.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); nose.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); nose.computeVertexNormals(); nose.applyMatrix4(F);
  add([cone.toNonIndexed(), nose], woodM).material.side = THREE.DoubleSide;
  const dark = [new THREE.CylinderGeometry(R1 + .13, R1 + .1, .16, 48).translate(0, HT + .02, 0)];
  // elements plaques sur le fut : u = abscisse le long du mur (m), a partir d'un cap
  const place = (geo, cap, u, y, out = 0) => { const r = rAt(y), a = cap * rad + u / r, m = new THREE.Matrix4().makeRotationY(Math.PI - a).multiply(new THREE.Matrix4().makeRotationX(-tilt)); m.setPosition(Math.sin(a) * (r + out), y, -Math.cos(a) * (r + out)); return geo.applyMatrix4(m); };
  const bricks = [], brick = (cap, u, y, bw, bh, rot = 0, out = .02) => { const g = new THREE.BoxGeometry(bw - .012, bh - .012, .1); if (rot) g.rotateZ(rot); const v = .8 + rng() * .35, n = g.attributes.position.count, c = new Float32Array(n * 3), k = rng(); for (let i = 0; i < n; i++) c.set([.5 * v, (.2 + k * .05) * v, (.11 + k * .04) * v], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); bricks.push(place(g, cap, u, y, out)); };
  const panels = [], opening = (cap, yb, ow, oh, mat) => {   // baie a arc surbaisse, encadree de brique
    const rise = .2, h2 = ow / 2, R = (h2 * h2 + rise * rise) / (2 * rise), sh = new THREE.Shape(); sh.moveTo(-h2, 0); sh.lineTo(h2, 0); sh.lineTo(h2, oh - rise); for (let i = 1; i < 10; i++) { const x = h2 - ow * i / 10; sh.lineTo(x, oh - R + Math.sqrt(R * R - x * x)); } sh.lineTo(-h2, oh - rise);
    mat.push(place(new THREE.ExtrudeGeometry(sh, { depth: .05, bevelEnabled: false }).translate(0, -oh / 2, -.02), cap, 0, yb + oh / 2, 0));
    for (let y = yb + .035, i = 0; y < yb + oh - rise + .04; y += .07, i++) for (const s of [-1, 1]) { const l = i % 6 < 3 ? .34 : .24; brick(cap, s * (h2 + l / 2), y, l, .07); }
    const a0 = Math.asin(h2 / R), n = Math.round(2 * a0 * (R + .12) / .075); for (let i = 0; i <= n; i++) { const a = -a0 * 1.12 + 2.24 * a0 * i / n; brick(cap, Math.sin(a) * (R + .13), yb + oh - R + Math.cos(a) * (R + .13), .07, .26, -a, .035); } };
  opening(DOOR, .02, .92, 2.2, panels); opening(DOOR + 4, 4.35, .62, 1.2, dark);
  // ailes : 4 volants a barreaux, arbre incline de 8 degres
  const hub = new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeRotationX(-8 * rad).setPosition(0, HT + .92, 0)), sail = [], shaft = new THREE.CylinderGeometry(.17, .17, 3.4, 12).rotateX(Math.PI / 2).translate(0, 0, 1.75), Z = 3.25;
  dark.push(shaft.applyMatrix4(hub), new THREE.BoxGeometry(.52, .52, .5).rotateZ(39 * rad).translate(0, 0, Z).applyMatrix4(hub));
  for (let b = 0; b < 4; b++) { const T = new THREE.Matrix4().multiplyMatrices(hub, new THREE.Matrix4().makeRotationZ((-39 + b * 90) * rad)), dz = Z + (b % 2 ? .1 : -.1), box = (x, y, z, sx, sy, sz, ry = 0) => { const g = new THREE.BoxGeometry(sx, sy, sz); if (ry) g.rotateY(ry); sail.push(g.translate(x, y, z).applyMatrix4(T)); };
    const spar = new THREE.CylinderGeometry(.075, .13, SPAN, 4).rotateY(Math.PI / 4).translate(0, SPAN / 2, dz); sail.push(spar.applyMatrix4(T));
    const A = -.82, B = 1.08, tw = y => (14 - 10 * (y / SPAN)) * rad, ys = Array.from({ length: 15 }, (_, i) => 1.25 + i * (SPAN - 1.35) / 14);
    for (const y of ys) { const c = Math.cos(tw(y)), s = Math.sin(tw(y)), m = (A + B) / 2; box(m * c, y, dz + .09 - m * s, B - A, .04, .045, tw(y)); }
    for (const e of [A, B]) for (let i = 1; i < ys.length; i++) { const p = [ys[i - 1], ys[i]].map(y => new THREE.Vector3(e * Math.cos(tw(y)), y, dz + .09 - e * Math.sin(tw(y)))), d = p[1].clone().sub(p[0]), g = new THREE.BoxGeometry(.04, d.length() + .03, .04); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate(...p[0].clone().add(p[1]).multiplyScalar(.5).toArray()); sail.push(g.applyMatrix4(T)); } }
  add([...dark.map(g => g.index ? g.toNonIndexed() : g), ...sail.map(g => g.index ? g.toNonIndexed() : g)], darkM); add(panels, doorM); add(bricks, brickM);
  if (hd) { const o = K.mesh(hd); o.name = 'moulin'; scene.add(o); return { group: root, mesh: o, stats: { tris: K.m / 3 } }; }
  scene.add(root); let tris = 0; root.traverse(o => { if (o.isMesh) tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  return { group: root, stats: { tris } };
}
