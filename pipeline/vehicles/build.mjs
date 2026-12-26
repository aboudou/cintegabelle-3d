// node pipeline/vehicles/build.mjs [type...] -> public/models/vehicules/<type>.bin (compresse) + index.json. Tout est genere, aucun modele tiers.
import fs from 'node:fs'; import zlib from 'node:zlib'; import { Out, bakeAO } from './geo.mjs'; import { car } from './car.mjs'; import types from './types.mjs'; import { pack } from './pack.mjs';
let special = {}; try { special = (await import('./special.mjs')).default; } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const DIR = new URL('../../public/models/vehicules/', import.meta.url); fs.mkdirSync(DIR, { recursive: true });
const all = [...Object.keys(types), ...Object.keys(special)], want = process.argv.slice(2).length ? process.argv.slice(2).filter(t => t !== '__index') : all, idxF = new URL('index.json', DIR), TMP = new URL('../cache/vehicules/', import.meta.url); fs.mkdirSync(TMP, { recursive: true });
let total = 0; for (const t of want) {
  const t0 = Date.now(), chunks = [], head = { }; let off = 0; const files = {};
  for (const lod of ['near', 'mid', 'moy', 'low']) {
    const r = types[t] ? car(types[t], lod) : special[t](lod), { out, glass, L, wheels, parts, nBody } = r, full = new Out();
    // occlusion : caisse et habitacle ensemble, roues comme masques ; roues : occlusion propre (elles tournent)
    let ao = null; if (lod !== 'low') { const tmp = new Out(); Object.assign(tmp, { p: out.p.slice(), n: out.n.slice(), r: out.r.slice(), w: out.w.slice(), v: out.v.slice(), g: out.g.slice(), i: out.i.slice() }); for (const q of parts || []) { tmp.set({ w: 0 }); tmp.copy(q.src, p => [q.s * p[0] + q.x, p[1] + q.y, p[2] + q.z], n => [q.s * n[0], n[1], n[2]], q.s < 0); }
      // le conducteur n'est pas toujours la : il ne masque rien
      const keep = []; for (let k = 0; k < tmp.i.length; k += 3) if (tmp.v[tmp.i[k]] < 3) keep.push(tmp.i[k], tmp.i[k + 1], tmp.i[k + 2]); const occ = { ...tmp, i: keep }; ao = Array.from(bakeAO({ p: tmp.p, n: tmp.n, r: out.r, i: occ.i }, 48, 1.1, r => [0, 2, 11, 14, 31].includes(r) ? .045 : .003)); }
    for (const q of parts || []) { out.set({ w: q.id, v: 0 }); const b = out.r.length; out.copy(q.src, p => [q.s * p[0] + q.x, p[1] + q.y, p[2] + q.z], n => [q.s * n[0], n[1], n[2]], q.s < 0); if (ao) for (let i = 0; i < q.src.r.length; i++) ao[b + i] = q.src.ao ? q.src.ao[i] : 1; }
    const sh = o => { for (let i = 2; i < o.p.length; i += 3) o.p[i] -= L / 2; }; sh(out); sh(glass); const E = { }; for (const [k, o, a] of [['corps', out, ao], ['verre', glass, null]]) { if (!o.i.length) continue; const m = pack(o, a), e = E[k] = { n: m.n, t: m.t, big: m.big, off }; for (const b of m.bufs) { const u = Buffer.from(b.buffer, b.byteOffset, b.byteLength), pad = (4 - u.length % 4) % 4; chunks.push(u, Buffer.alloc(pad)); off += u.length + pad; } e.end = off; }
    head[lod] = E; head.wheels ??= wheels; if (wheels.length > head.wheels.length) head.wheels = wheels; head.wheels = head.wheels.map(w => [+w[0].toFixed(4), +w[1].toFixed(4), +w[2].toFixed(4), w[3]]);
    if (lod === 'near') { files.near = Buffer.concat(chunks.splice(0)); off = 0; }
  }
  files.base = Buffer.concat(chunks); head.wheels.forEach(w => { if (!w.c) { w[2] = +(w[2] - (types[t]?.L ?? special[t].L) / 2).toFixed(4); w.c = 1; } }); head.L = types[t]?.L ?? special[t].L; head.W = types[t]?.W ?? special[t].W;
  let sz = 0; for (const k in files) { const z = zlib.gzipSync(files[k], { level: 9 }); fs.writeFileSync(new URL(`${t}_${k}.bin`, DIR), z); sz += z.length; } fs.writeFileSync(new URL(t + '.json', TMP), JSON.stringify(head)); total += sz;
  console.log(t.padEnd(12), ['near', 'mid', 'moy', 'low'].map(l => `${l} ${head[l].corps.t}+${head[l].verre?.t || 0}`).join('  '), `${(sz / 1024).toFixed(0)} Ko`, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
const index = {}; for (const t of all) { const f = new URL(t + '.json', TMP); if (fs.existsSync(f)) index[t] = JSON.parse(fs.readFileSync(f)); } fs.writeFileSync(idxF, JSON.stringify(index)); console.log('total', (total / 1048576).toFixed(2), 'Mo');
