import { LITE, MINI } from '../core/lite.js';
import { customCollision } from '../world/buildings_custom.js';
// Plan du village dessine en canvas : fond vectoriel en metres (Path2D) + etiquettes a l'echelle de l'ecran.
const FONT = 'system-ui,-apple-system,"Segoe UI",sans-serif';
export const KINDS = { public: '#2f5597', shop: '#a34416', school: '#6b4a94', sight: '#8a2432', leisure: '#2f6d3f' };
const NAT = { 'Bois': '#cfdcb6', 'Forêt fermée de feuillus': '#cfdcb6', 'Verger': '#dfe6c4', 'Vigne': '#e2dfc0' };
const wayClass = r => r.nature === 'Sentier' || r.nature === 'Escalier' || r.nature === 'Chemin' ? 'path' : r.importance <= 3 || /^D/.test(r.num || '') ? 'main' : 'street';

export function makeMap(ctx, names, spots) {
  const { data } = ctx, H = data.meta.coreHalf, near = r => r.some(p => Math.abs(p[0]) < H + 60 && Math.abs(p[1]) < H + 60);
  const poly = list => { const p = new Path2D(); for (const rings of list) for (const r of rings) { r.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); } return p; };
  const water = poly(data.water.filter(w => near(w.rings[0])).map(w => w.rings)), builds = poly([...data.buildings, ...customCollision(data.custom || {}).filter(q => q.id.includes('_a'))].map(b => [b.ring, ...b.holes]));
  const green = {}; for (const v of data.vegetation) if (near(v.rings[0])) (green[NAT[v.nature] || '#d7e0c0'] ||= []).push(v.rings); for (const k in green) green[k] = poly(green[k]);
  const ways = { path: new Path2D(), street: new Path2D(), main: new Path2D(), deck: new Path2D() };
  for (const r of data.roads) { const p = ways[r.bridge ? 'deck' : wayClass(r)]; r.pts.forEach((q, i) => i ? p.lineTo(q[0], q[2]) : p.moveTo(q[0], q[2])); }
  // Chaines continues par nom de voie, pour poser une etiquette par rue
  const streets = new Map();
  for (const r of data.roads) if (r.name) (streets.get(names.get(r.name)) || streets.set(names.get(r.name), { name: names.get(r.name), rank: 9, segs: [] }).get(names.get(r.name))).segs.push(r);
  for (const s of streets.values()) {
    s.rank = Math.min(...s.segs.map(r => r.importance)); const left = s.segs.map(r => ({ a: r.a, b: r.b, p: r.pts.map(q => [q[0], q[2]]) })); s.chains = [];
    while (left.length) { const c = left.pop(); for (let hit = true; hit;) { hit = false; for (let i = 0; i < left.length; i++) { const o = left[i]; let p = null;
      if (o.a === c.b) { p = c.p.concat(o.p.slice(1)); c.b = o.b; } else if (o.b === c.b) { p = c.p.concat(o.p.slice().reverse().slice(1)); c.b = o.a; } else if (o.b === c.a) { p = o.p.concat(c.p.slice(1)); c.a = o.a; } else if (o.a === c.a) { p = o.p.slice().reverse().concat(c.p.slice(1)); c.a = o.b; }
      if (p) { c.p = p; left.splice(i, 1); hit = true; break; } } } s.chains.push(c.p); }
    s.chains.sort((a, b) => b.length - a.length); const c = s.chains[0]; s.mid = c[c.length >> 1]; delete s.segs;
  }
  const order = [...streets.values()].sort((a, b) => a.rank - b.rank || b.chains[0].length - a.chains[0].length);

  /** fond de plan ; (cx, cz) au centre, k pixels par metre */
  const base = (g, w, h, cx, cz, k) => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#efe9db'; g.fillRect(0, 0, w, h); g.setTransform(k, 0, 0, k, w / 2 - cx * k, h / 2 - cz * k); g.lineJoin = g.lineCap = 'round';
    for (const c in green) { g.fillStyle = c; g.fill(green[c], 'evenodd'); } g.fillStyle = '#9fc6d8'; g.fill(water, 'evenodd');
    const px = 1 / k, W = (m, min) => Math.max(m, min * px), line = (p, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.stroke(p); };
    g.setLineDash([3, 3.5]); line(ways.path, '#a08c6c', W(1.2, 1)); g.setLineDash([]);
    line(ways.street, '#c6b898', W(6.2, 2.2)); line(ways.main, '#b98f55', W(8, 3.4)); line(ways.street, '#fff', W(5, 1.4)); line(ways.main, '#fbe3a9', W(6.6, 2.4));
    g.lineCap = 'butt'; line(ways.deck, '#6f5a38', W(9, 4)); line(ways.deck, '#fbe3a9', W(6.6, 2.4));
    g.fillStyle = '#d2a386'; g.fill(builds, 'evenodd'); if (k > .7) line(builds, '#a97658', .8 * px);
    g.strokeStyle = 'rgba(80,60,40,.35)'; g.lineWidth = 2 * px; g.strokeRect(-H, -H, 2 * H, 2 * H);
  };
  /** etiquettes (rues, puis lieux) sans chevauchement ; s = pixels canvas par pixel CSS */
  const labels = (g, w, h, cx, cz, k, s) => {
    g.setTransform(1, 0, 0, 1, 0, 0); const X = x => (x - cx) * k + w / 2, Y = z => (z - cz) * k + h / 2, boxes = [];
    const free = c => c.every(([x, y, r]) => boxes.every(([a, b, q]) => Math.hypot(a - x, b - y) > r + q)), text = (t, x, y, c) => { g.lineWidth = 3.2 * s; g.strokeStyle = 'rgba(250,246,236,.95)'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); };
    g.lineJoin = 'round'; g.textBaseline = 'middle';
    const dots = spots.map(p => ({ p, x: X(p.x), y: Y(p.z) })).filter(d => d.x > 0 && d.y > 0 && d.x < w && d.y < h);
    for (const d of dots) { boxes.push([d.x, d.y, 6 * s]); g.fillStyle = KINDS[d.p.kind]; g.strokeStyle = '#fff'; g.lineWidth = 1.5 * s; g.beginPath(); g.arc(d.x, d.y, 4.6 * s, 0, 7); g.fill(); g.stroke(); }
    const zoom = k / s; g.textAlign = 'left';
    if (zoom > .45) for (const d of dots) { const f = 12 * s; g.font = `600 ${f}px ${FONT}`; const tw = g.measureText(d.p.name).width;
      for (const [tx, ty] of [[d.x + 9 * s, d.y], [d.x - 9 * s - tw, d.y], [d.x - tw / 2, d.y - 13 * s], [d.x - tw / 2, d.y + 13 * s]]) { const c = []; for (let q = 0; q <= tw; q += f * .8) c.push([tx + q, ty, f * .55]); if (tx < 4 || tx + tw > w - 4 || !free(c)) continue; boxes.push(...c); text(d.p.name, tx, ty, KINDS[d.p.kind]); break; } }
    g.textAlign = 'center';
    for (const st of order) { if (zoom < .6 && st.rank > 4 || zoom < 1 && st.rank > 5) continue; const f = (st.rank <= 3 ? 12.5 : 11.5) * s; g.font = `500 ${f}px ${FONT}`; const tw = g.measureText(st.name).width; let best = null;
      for (const c of st.chains) { const S = c.map(p => [X(p[0]), Y(p[1])]);
        for (let m = 1; m < S.length - 1; m += 2) { if (S[m][0] < 0 || S[m][1] < 0 || S[m][0] > w || S[m][1] > h) continue; let i = m, j = m, la = 0, lb = 0; while (i > 0 && la < tw / 2) { la += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]); i--; } while (j < S.length - 1 && lb < tw / 2) { lb += Math.hypot(S[j][0] - S[j + 1][0], S[j][1] - S[j + 1][1]); j++; }
          if (la + lb < tw * .8) continue; const dx = S[j][0] - S[i][0], dy = S[j][1] - S[i][1], straight = Math.hypot(dx, dy) / (la + lb); if (straight < .965) continue;
          const x = (S[i][0] + S[j][0]) / 2, y = (S[i][1] + S[j][1]) / 2, score = straight * 20 - Math.hypot(x - w / 2, y - h / 2) / w; if (best && score <= best.score) continue; let a = Math.atan2(dy, dx); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
          const cs = []; for (let q = -tw / 2; q <= tw / 2; q += f * .8) cs.push([x + q * Math.cos(a), y + q * Math.sin(a), f * .55]); if (cs.some(q => q[0] < 0 || q[1] < 0 || q[0] > w || q[1] > h) || !free(cs)) continue; best = { x, y, a, score, cs }; } }
      if (best) { boxes.push(...best.cs); g.save(); g.translate(best.x, best.y); g.rotate(best.a); text(st.name, 0, 0, '#3d3325'); g.restore(); } }
  };
  const arrow = (g, x, y, yaw, s) => { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(x, y); g.rotate(yaw); const c = g.createLinearGradient(0, 0, 0, -34 * s); c.addColorStop(0, 'rgba(20,70,160,.45)'); c.addColorStop(1, 'rgba(20,70,160,0)'); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 34 * s, -Math.PI / 2 - .5, -Math.PI / 2 + .5); g.fill();
    g.beginPath(); g.moveTo(0, -9 * s); g.lineTo(6.5 * s, 7 * s); g.lineTo(0, 3.5 * s); g.lineTo(-6.5 * s, 7 * s); g.closePath(); g.fillStyle = '#1746a0'; g.strokeStyle = '#fff'; g.lineWidth = 2 * s; g.lineJoin = 'round'; g.stroke(); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0); };
  return { base, labels, arrow, streets: order };
}

/** Mini-carte : fond rendu une seule fois, puis simple recopie d'un carre autour du promeneur. */
export function makeMini(map, H, canvas) {
  const K = MINI ? .6 : LITE ? 1 : 1.5, sheet = document.createElement('canvas'); sheet.width = sheet.height = 2 * H * K; map.base(sheet.getContext('2d'), sheet.width, sheet.height, 0, 0, K); let last = '';
  return (x, z, yaw) => {
    const s = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * s); if (!w) return; const key = [x.toFixed(1), z.toFixed(1), yaw.toFixed(2), w].join(); if (key === last) return; last = key;
    if (canvas.width !== w) canvas.width = canvas.height = w; const g = canvas.getContext('2d'), span = 170 * K; g.fillStyle = '#e4dcc9'; g.fillRect(0, 0, w, w); g.imageSmoothingQuality = 'high';
    g.drawImage(sheet, (x + H) * K - span / 2, (z + H) * K - span / 2, span, span, 0, 0, w, w); map.arrow(g, w / 2, w / 2, yaw, s);
  };
}

/** Grande carte : glisser, molette, pincer, clic. onPick(x, z, lieu|null) */
export function makeBig(map, H, canvas, spots, onPick) {
  let cx = 0, cz = 0, k = 1, me = null, raf = 0; const pts = new Map(); let moved = 0, gap = 0;
  const s = () => Math.min(devicePixelRatio || 1, 2), draw = () => { raf = 0; const q = s(), w = Math.round(canvas.clientWidth * q), h = Math.round(canvas.clientHeight * q); if (!w) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } const g = canvas.getContext('2d');
    map.base(g, w, h, cx, cz, k * q); map.labels(g, w, h, cx, cz, k * q, q); if (me) map.arrow(g, (me.x - cx) * k * q + w / 2, (me.z - cz) * k * q + h / 2, me.yaw, q * 1.25); };
  const ask = () => { raf ||= requestAnimationFrame(draw); }, min = () => Math.min(canvas.clientWidth, canvas.clientHeight) / (2 * H) * .95;
  const fix = () => { k = Math.min(6, Math.max(min(), k)); cx = Math.max(-H, Math.min(H, cx)); cz = Math.max(-H, Math.min(H, cz)); ask(); };
  const zoom = (f, px = canvas.clientWidth / 2, py = canvas.clientHeight / 2) => { const ox = px - canvas.clientWidth / 2, oy = py - canvas.clientHeight / 2, o = k; k = Math.min(6, Math.max(min(), k * f)); cx += ox / o - ox / k; cz += oy / o - oy / k; fix(); };
  const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, spread = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const world = (px, py) => [(px - canvas.clientWidth / 2) / k + cx, (py - canvas.clientHeight / 2) / k + cz], spotAt = (px, py, r) => { let b = null, bd = r; for (const p of spots) { const d = Math.hypot((p.x - cx) * k + canvas.clientWidth / 2 - px, (p.z - cz) * k + canvas.clientHeight / 2 - py); if (d < bd) { bd = d; b = p; } } return b; };
  canvas.addEventListener('pointerdown', e => { if (e.button) return; try { canvas.setPointerCapture(e.pointerId); } catch { /* pointeur deja relache */ } if (!pts.size) moved = 0; pts.set(e.pointerId, at(e)); if (pts.size === 2) gap = spread(); });
  canvas.addEventListener('pointermove', e => { const o = pts.get(e.pointerId), p = at(e); if (!o) { canvas.style.cursor = spotAt(...p, 12) ? 'pointer' : 'crosshair'; return; }
    if (pts.size === 1) { moved += Math.abs(p[0] - o[0]) + Math.abs(p[1] - o[1]); if (moved > 5) { cx -= (p[0] - o[0]) / k; cz -= (p[1] - o[1]) / k; fix(); } pts.set(e.pointerId, p); }
    else { pts.set(e.pointerId, p); moved = 99; const [a, b] = [...pts.values()], n = spread(); if (gap) zoom(n / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = n; } });
  const end = e => { const had = pts.delete(e.pointerId); if (had && e.type === 'pointerup' && !pts.size && moved <= 5) { const p = at(e), sp = spotAt(...p, e.pointerType === 'mouse' ? 12 : 20); onPick(...(sp ? [sp.x, sp.z, sp] : [...world(...p), null])); } };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * .003), ...at(e)); }, { passive: false });
  new ResizeObserver(() => ask()).observe(canvas);
  return { zoom, open(x, z, yaw) { me = { x, z, yaw }; cx = x; cz = z; k = Math.max(min(), 1.25); fix(); }, toScreen: (x, z) => [(x - cx) * k + canvas.clientWidth / 2, (z - cz) * k + canvas.clientHeight / 2] };
}
