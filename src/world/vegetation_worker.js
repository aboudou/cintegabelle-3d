// Fabrique les geometries d'arbres hors du fil principal.
import { SPECS, SEED, buildTree, hedgeSegment } from './vegetation_grow.js';
const bufs = o => { const s = []; const w = v => { if (ArrayBuffer.isView(v)) s.push(v.buffer); else if (v && typeof v === 'object') Object.values(v).forEach(w); }; w(o); return s; };
self.onmessage = ({ data: m }) => { const r = m.hedge ? hedgeSegment(...m.hedge) : buildTree(SPECS[m.i], SEED(m.i)); self.postMessage({ id: m.id, r }, bufs(r)); };
