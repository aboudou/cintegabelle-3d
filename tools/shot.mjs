// node tools/shot.mjs <port> <prefixe> "<query1>" "<query2>" ...  -> shots/<prefixe>_N.png  (vues en parallele, + erreurs console, FPS, draw calls)
import { chromium } from 'playwright-core'; import { mkdirSync } from 'node:fs';
const [port, prefix, ...qs] = process.argv.slice(2); mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }), headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let i = 0; const next = async () => { while (i < qs.length) { const n = i++, pg = await b.newPage({ viewport: { width: 1280, height: 720 } }), log = [];
  pg.on('console', m => ['error', 'warning'].includes(m.type()) && log.push(m.text().slice(0, 400))); pg.on('pageerror', e => log.push('PAGEERROR ' + e.message));
  try { await pg.goto(`http://localhost:${port}/?${qs[n]}`); await pg.waitForFunction('window.__ready', null, { timeout: 60000 }); await pg.waitForTimeout(1500); await pg.screenshot({ path: `shots/${prefix}_${n}.png` });
    const s = await pg.evaluate(async () => { const r = __app.renderer, t = performance.now(); let f = 0; await new Promise(k => { const g = () => { f++; performance.now() - t > 1500 ? k() : requestAnimationFrame(g); }; g(); }); return { fps: Math.round(f / (performance.now() - t) * 1000), calls: r.info.render.calls, tris: r.info.render.triangles, tex: r.info.memory.textures, gpu: r.getContext().getParameter(r.getContext().RENDERER) }; });
    console.log(`shots/${prefix}_${n}.png`, qs[n], JSON.stringify(s), log.length ? '\n  ' + [...new Set(log)].slice(0, 12).join('\n  ') : ''); }
  catch (e) { console.log('ECHEC', qs[n], e.message.slice(0, 300), log.slice(0, 10)); } await pg.close(); } };
await Promise.all([next(), next(), next()]); await b.close();
