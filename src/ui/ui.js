// Interface : accueil, rue courante, heure et saison, carte, visites, « voir en vrai », reglages, credits.
import './ui.css';
import { localToWgs, sunTimes } from './geo.js';
import { streetNames, places, fold } from './names.js';
import { makeMap, makeMini, makeBig } from './map.js';
import { makeVisits } from './visits.js';
import { NIVEAUX, NOMS } from '../core/profil.js';

const GITHUB = 'https://github.com/aboudou/cintegabelle-3d';
const CREDITS = '© IGN – LiDAR HD, BD TOPO, BD ORTHO, PCRS (Licence Ouverte 2.0) ; © contributeurs OpenStreetMap (ODbL)';
const I = { clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.4 2"/>', map: '<path d="M9 4 3.5 6.2v13.6L9 17.6l6 2.4 5.5-2.2V4.2L15 6.4 9 4zM9 4v13.6M15 6.4V20"/>', eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>', bird: '<path d="M2.5 9.5c4-2.6 7-1.6 9.5 3 2.5-4.6 5.5-5.6 9.5-3"/><path d="M8 18.5h8"/>', walk: '<circle cx="13" cy="4.6" r="1.8"/><path d="m8 21 3-6.2-1.2-5.3L6.6 11v3.2M11 14.8l3.6 2.4L15.6 21M9.8 9.5l3-1.2 2 3.2 3 1"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', photo: '<path d="M4 8h3.4l1.4-2.2h6.4L16.6 8H20v10.5H4z"/><circle cx="12" cy="13" r="3.2"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', up: '<path d="m6 14.5 6-6 6 6"/>', down: '<path d="m6 9.5 6 6 6-6"/>' };
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${n === 'cyber' ? ANNEE : I[n]}</svg>`;
const hm = h => { const m = Math.floor(h * 60 + 1e-6) % 1440; return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const dayText = d => new Date(Date.UTC(2026, 0, d)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const store = { get(k, d) { try { const v = localStorage.getItem('cg.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('cg.' + k, JSON.stringify(v)); } catch { /* stockage refuse */ } } };
const ANNEE = '<path d="M13 2.8 5.5 13.2H11l-1.2 8L18 10.4h-5.6z"/>';
const WEATHERS = [['Dégagé', 'clair'], ['Nuageux', 'nuageux'], ['Brouillard', 'brouillard'], ['Pluie récente', 'mouille']];
const SEASONS = [['Printemps', 110], ['Été', 172], ['Automne', 288], ['Hiver', 355]], seasonOf = d => d < 79 || d >= 355 ? 3 : d < 172 ? 0 : d < 265 ? 1 : 2;

export async function create(ctx) {
  const { time, data, events, params } = ctx, P = ctx.modules.player, H = data.meta.coreHalf, root = document.getElementById('ui'), html = document.documentElement;
  const names = streetNames(data.roads, data.osm), spots = places(data.osm), map = makeMap(ctx, names, spots), visits = P && makeVisits(ctx);
  const box = document.createElement('div'); box.className = 'cg'; const seg = (id, label, opts) => `<div class="cg-seg" role="group" aria-label="${label}" data-seg="${id}">${opts.map(([t, v, sub]) => `<button type="button" data-v="${v}">${t}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
  const check = (id, label) => `<label class="cg-check"><span>${label}</span><input type="checkbox" role="switch" id="cg-${id}"></label>`;
  box.innerHTML = `
  <div class="cg-hud">
    <p class="cg-credit">${CREDITS}</p>
    <div class="cg-plaque" id="cg-street"></div>
    <button type="button" class="cg-mini" aria-label="Ouvrir la carte du village"><canvas></canvas><b aria-hidden="true">N</b></button>
    <div class="cg-alt" hidden><button type="button" data-hold="up" aria-label="Monter">${icon('up')}</button><button type="button" data-hold="down" aria-label="Descendre">${icon('down')}</button></div>
    <nav class="cg-bar" aria-label="Commandes">
      <button type="button" id="cg-b-time" aria-expanded="false" aria-controls="cg-time">${icon('clock')}<span>15 h 00</span></button>
      <button type="button" id="cg-b-map">${icon('map')}<span>Carte</span></button>
      <button type="button" id="cg-b-fly">${icon('bird')}<span>Survoler</span></button>
      <button type="button" id="cg-b-cyber" aria-pressed="false" title="Touche N">${icon('cyber')}<span>2077</span></button>
      <a id="cg-b-real" target="_blank" rel="noopener noreferrer" href="#" title="Ouvrir Street View au même endroit, dans un nouvel onglet">${icon('eye')}<span>Voir en vrai</span></a>
      <button type="button" id="cg-b-photo" class="cg-wide" title="Touche H">${icon('photo')}<span>Photo</span></button>
      <button type="button" id="cg-b-set" aria-expanded="false" aria-controls="cg-set">${icon('gear')}<span>Réglages</span></button>
    </nav>
    <section class="cg-panel" id="cg-time" role="dialog" aria-label="Heure et saison" hidden>
      <header><h2 id="cg-clock"></h2><p id="cg-date"></p><button type="button" class="cg-x" aria-label="Fermer">${icon('close')}</button></header>
      <div class="cg-day"><input type="range" id="cg-hour" min="0" max="1439" step="1" aria-label="Heure de la journée"><i data-sun="rise"></i><i data-sun="set"></i></div>
      <div class="cg-row cg-short"><button type="button" data-go="dawn">Aube</button><button type="button" data-go="noon">Midi</button><button type="button" data-go="dusk">Soir</button><button type="button" data-go="night">Nuit</button><button type="button" data-go="now">Heure réelle</button></div>
      <h3>Le temps passe</h3>${seg('speed', 'Défilement du temps', [['Arrêté', 0], ['Lentement', 1, '1 h par minute'], ['Vite', 10, '1 h en 6 s']])}
      <h3>Saison</h3>${seg('season', 'Saison', SEASONS)}
      <h3>Temps</h3>${seg('weather', 'Temps', WEATHERS)}
    </section>
    <section class="cg-panel" id="cg-set" role="dialog" aria-label="Réglages" hidden>
      <header><h2>Réglages</h2><button type="button" class="cg-x" aria-label="Fermer">${icon('close')}</button></header>
      <div data-need="qual"><h3>Qualité de l’image</h3>${seg('quality', 'Qualité de l’image', [['Automatique', 'auto'], ...NIVEAUX.filter(p => !ctx.profil?.mobile || p === 'mini' || p === 'lite').map(p => [NOMS[p], p])])}<p class="cg-note" id="cg-qnote"></p></div>
      <div data-need="cars"><h3>Voitures</h3>${seg('cars', 'Densité des voitures', [['Aucune', 0], ['Peu', .35], ['Normal', 1]])}</div>
      <div data-need="folk"><h3>Habitants</h3>${seg('folk', 'Densité des habitants', [['Aucun', 0], ['Peu', .35], ['Normal', 1]])}</div>
      <div class="cg-checks">${check('sound', 'Son')}${check('bob', 'Balancement de la marche')}${check('invert', 'Inverser le sens du glissé')}</div>
      <button type="button" class="cg-line" id="cg-hide">Masquer l’interface pour une photo</button>
      <h3>Commandes</h3><dl class="cg-keys" id="cg-keys"></dl><p class="cg-src">${CREDITS}</p>
      <a class="cg-line" id="cg-git" href="${GITHUB}" target="_blank" rel="noopener noreferrer">Voir le projet sur GitHub<small>Code, sources des données, signaler une erreur</small></a>
    </section>
  </div>
  <div class="cg-map" role="dialog" aria-modal="true" aria-label="Carte de Cintegabelle" hidden>
    <canvas aria-label="Plan du village. Cliquez pour vous y rendre."></canvas>
    <aside><header><h2>Où aller ?</h2><button type="button" class="cg-x" aria-label="Fermer la carte">${icon('close')}</button></header>
      <p class="cg-tip">Cliquez sur le plan, ou choisissez un lieu.</p><input type="search" id="cg-find" placeholder="Rue ou lieu" aria-label="Chercher une rue ou un lieu" autocomplete="off" spellcheck="false"><div class="cg-list" aria-live="polite"></div></aside>
    <div class="cg-zoom"><button type="button" data-z="1.5" aria-label="Agrandir">${icon('plus')}</button><button type="button" data-z=".6667" aria-label="Réduire">${icon('minus')}</button></div><p class="cg-credit">${CREDITS}</p>
  </div>
  <div class="cg-intro" role="dialog" aria-modal="true" aria-labelledby="cg-title" hidden><div><h1 id="cg-title">Cintegabelle</h1><p class="cg-lead">Promenez-vous dans les rues du village, à l’heure qu’il vous plaît.</p><p class="cg-how" id="cg-how"></p><div class="cg-gos"><button type="button" class="cg-go">Se promener</button><button type="button" class="cg-go cg-go2" id="cg-go2">Se promener en 2077</button></div></div><p class="cg-credit">${CREDITS}</p></div>
  <div class="cg-toast" role="status"></div>`;
  root.append(box);
  const $ = s => box.querySelector(s), $$ = s => [...box.querySelectorAll(s)], hud = $('.cg-hud'), panels = { time: $('#cg-time'), set: $('#cg-set') }, mapEl = $('.cg-map'), intro = $('.cg-intro');
  const press = (id, v) => { for (const b of $$(`[data-seg="${id}"] button`)) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  const onSeg = (id, f) => $(`[data-seg="${id}"]`).addEventListener('click', e => { const b = e.target.closest('button'); if (b) f(b.dataset.v); });
  // Un bouton active a la souris ne doit pas garder le focus (sinon Espace le relance au lieu de sauter)
  box.addEventListener('click', e => { if (e.detail > 0) e.target.closest('button,a')?.blur(); }); box.addEventListener('pointerup', e => { if (e.target.type === 'range') e.target.blur(); });

  let toastT = 0; const toastEl = $('.cg-toast'), toast = (t, ms = 3200) => { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), ms); };

  // ---------- panneaux, carte, accueil, mode photo ----------
  let photo = false; const modal = () => !mapEl.hidden || !intro.hidden;
  const syncModal = () => { hud.inert = modal(); if (P) P.enabled = !modal(); };
  const opener = { time: $('#cg-b-time'), set: $('#cg-b-set') };
  const panel = (n, kb) => { if (P?.locked) document.exitPointerLock(); for (const k in panels) { const on = k === n && panels[k].hidden; if (!on && !panels[k].hidden && kb && k !== n) opener[k].focus(); panels[k].hidden = !on; opener[k].setAttribute('aria-expanded', String(on)); if (on) { if (k === 'time') paintTime(true); else paintSet(); if (kb) panels[k].querySelector('input,.cg-seg button').focus(); } } };
  const closePanels = () => { for (const k in panels) if (!panels[k].hidden) { const back = panels[k].contains(document.activeElement); panels[k].hidden = true; opener[k].setAttribute('aria-expanded', 'false'); if (back) opener[k].focus(); return true; } return false; };
  for (const k in opener) opener[k].addEventListener('click', e => panel(k, e.detail === 0));
  for (const k in panels) panels[k].querySelector('.cg-x').addEventListener('click', closePanels);
  const setPhoto = on => { photo = on; if (on) closePanels(); html.classList.toggle('cg-photo', on); hud.inert = on || modal(); if (on) toast(html.classList.contains('cg-touch') ? 'Touchez l’écran pour revenir' : 'H ou Échap pour revenir', 2200); else toastEl.classList.remove('on'); };
  $('#cg-b-photo').addEventListener('click', () => setPhoto(true)); $('#cg-hide').addEventListener('click', () => setPhoto(true));
  events.addEventListener('player:tap', () => { if (photo) setPhoto(false); else if (html.classList.contains('cg-touch')) closePanels(); });

  let big = null;
  const go = (x, z, yaw, pitch) => { closeMap(); P?.teleport(x, z, yaw, pitch || 0); refreshStreet(); };
  const toSpot = s => { const v = visits.viewSpot(s); go(v.x, v.z, v.yaw, v.pitch); };
  const openMap = kb => { closePanels(); mapEl.hidden = false; syncModal(); big ||= makeBig(map, H, mapEl.querySelector('canvas'), spots, (x, z, s) => { if (s) toSpot(s); else { const [a, b] = P.nav.nearest(x, z); go(a, b, visits.yawAt(a, b)); } }); big.open(P.position.x, P.position.z, P.yaw); $('#cg-find').value = ''; list(''); if (kb) $('#cg-find').focus(); };
  const closeMap = () => { if (mapEl.hidden) return false; if (mapEl.contains(document.activeElement)) document.activeElement.blur(); mapEl.hidden = true; syncModal(); return true; };
  const list = q => {
    const f = fold(q), out = [], add = (t, sub, run) => out.push([t, sub, run]);
    if (!f) for (const v of visits.LIST) add(v.name, '', () => { const r = visits.resolve(v); go(r.x, r.z, r.yaw, r.pitch); });
    else { for (const s of spots) if (fold(s.name).includes(f)) add(s.name, 'lieu', () => toSpot(s)); for (const s of [...map.streets].sort((a, b) => a.name.localeCompare(b.name, 'fr'))) if (fold(s.name).includes(f)) add(s.name, 'rue', () => { const [x, z] = P.nav.nearest(...s.mid); go(x, z, visits.yawAt(x, z)); }); }
    const el = $('.cg-list'); el.replaceChildren(...out.slice(0, 14).map(([t, sub, run]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (sub) { const i = document.createElement('small'); i.textContent = sub; b.append(' ', i); } b.addEventListener('click', run); return b; }));
    if (!out.length) el.textContent = 'Aucune rue ni lieu de ce nom.';
  };
  $('#cg-find').addEventListener('input', e => list(e.target.value)); $('#cg-find').addEventListener('keydown', e => { if (e.key === 'Enter') $('.cg-list button')?.click(); });
  mapEl.querySelector('.cg-x').addEventListener('click', closeMap); for (const b of $$('.cg-zoom button')) b.addEventListener('click', () => big?.zoom(+b.dataset.z));
  $('#cg-b-map').addEventListener('click', e => openMap(e.detail === 0)); $('.cg-mini').addEventListener('click', e => openMap(e.detail === 0));
  if (!P) for (const s of ['#cg-b-map', '#cg-b-fly', '.cg-mini', '#cg-b-real']) $(s).hidden = true;

  // ---------- survol ----------
  const paintMode = () => { const f = P?.mode === 'fly'; $('#cg-b-fly').innerHTML = icon(f ? 'walk' : 'bird') + `<span>${f ? 'Atterrir' : 'Survoler'}</span>`; $('.cg-alt').hidden = !f; };
  const toggleFly = () => { if (!P || P.landing) return; const up = P.mode === 'walk'; P.setMode(up ? 'fly' : 'walk'); if (up) toast(html.classList.contains('cg-touch') ? 'Vous survolez le village. « Atterrir » pour marcher.' : 'Vous survolez le village. Espace pour monter, C pour descendre, F pour atterrir.', 4200); };
  $('#cg-b-fly').addEventListener('click', toggleFly); events.addEventListener('player:mode', paintMode); paintMode();
  for (const b of $$('[data-hold]')) { const set = v => P?.hold(b.dataset.hold, v); b.addEventListener('pointerdown', () => set(true)); for (const n of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(n, () => set(false)); b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') set(true); }); b.addEventListener('keyup', () => set(false)); b.addEventListener('contextmenu', e => e.preventDefault()); }
  events.addEventListener('player:lock', e => { html.classList.toggle('cg-locked', e.detail); if (e.detail) toast('Bougez la souris pour regarder. Échap pour retrouver le curseur.'); });
  events.addEventListener('player:lockrefused', () => toast('Maintenez le bouton de la souris et glissez pour regarder.'));

  // ---------- heure ----------
  const slider = $('#cg-hour'), REAL = 1 / 60; let sun = sunTimes(time.day, data.meta), sunDay = -1, shown = '';
  const parisNow = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date()).map(q => [q.type, +q.value])); return { h: p.hour + p.minute / 60 + p.second / 3600, d: Math.min(365, Math.round((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 0)) / 864e5)) }; };
  const paintTime = force => {
    const t = hm(time.hours), key = t + time.day + time.speed; if (!force && key === shown) return; shown = key; $('#cg-b-time span').textContent = t; if (panels.time.hidden && !force) return;
    $('#cg-clock').textContent = t; $('#cg-date').textContent = dayText(time.day); if (document.activeElement !== slider || time.speed) slider.value = Math.floor(time.hours * 60 + 1e-6); slider.setAttribute('aria-valuetext', t);
    press('speed', time.speed); press('season', SEASONS[seasonOf(time.day)][1]); $('[data-go=now]').setAttribute('aria-pressed', String(time.speed === REAL));
    if (sunDay !== time.day) { sunDay = time.day; sun = sunTimes(time.day, data.meta); const pc = h => (h / 24 * 100).toFixed(2) + '%', dy = $('.cg-day'); for (const [k, l] of [['rise', 'Lever'], ['set', 'Coucher']]) { const m = $(`[data-sun=${k}]`); m.style.left = pc(sun[k]); m.innerHTML = `<span style="transform:translateX(${sun[k] > 20 ? -78 : -50}%)">${l} ${hm(sun[k])}</span>`; }
      dy.style.setProperty('--sky', `linear-gradient(90deg,#141d3a ${pc(sun.rise - 1.4)},#c9683f ${pc(sun.rise)},#8fc3e8 ${pc(sun.rise + 1.6)},#a9d4f0 ${pc(sun.noon)},#8fc3e8 ${pc(sun.set - 1.8)},#d9743f ${pc(sun.set)},#141d3a ${pc(sun.set + 1.4)})`); }
  };
  const setTime = h => { if (time.speed === REAL) time.speed = 0; time.setHours(h); paintTime(true); };
  slider.addEventListener('input', () => setTime(slider.value / 60));
  $('.cg-short').addEventListener('click', e => { const g = e.target.closest('button')?.dataset.go; if (!g) return; if (g === 'now') { const n = parisNow(); time.speed = REAL; time.setDay(n.d); time.setHours(n.h); paintTime(true); } else { sun = sunTimes(time.day, data.meta); setTime({ dawn: sun.rise - .2, noon: 12, dusk: sun.set - .5, night: Math.min(23.5, sun.set + 2.5) }[g]); } });
  // temps qu'il fait : ciel de l'agent Rendu, sol mouille apres la pluie
  const cyber = () => ctx.modules.cyber, futur = () => !!cyber()?.on; let averse = true;
  const sky = () => ctx.modules.sky; let wetOn = +(params.get('wet') || 0) > 0; const paintSky = () => press('weather', (futur() ? averse : wetOn) ? 'mouille' : sky()?.weather || 'clair');
  onSeg('weather', v => { if (futur()) { averse = v === 'mouille'; cyber().setPluie(averse ? 1 : 0); sky()?.setWeather?.(averse ? 'nuageux' : v); return press('weather', v); } wetOn = v === 'mouille'; sky()?.setWeather?.(wetOn ? 'nuageux' : v); sky()?.setWet?.(wetOn ? .85 : null); press('weather', v); }); paintSky();
  onSeg('speed', v => { time.speed = +v; paintTime(true); }); onSeg('season', v => { if (time.speed === REAL) time.speed = 0; time.setDay(+v); time.setHours(time.hours); paintTime(true); });

  // ---------- mode 2077 ----------
  const bCy = $('#cg-b-cyber'), go2 = $('#cg-go2'), lbl = $('[data-seg=weather] [data-v=mouille]'), pluie0 = lbl.textContent; if (!cyber()) bCy.hidden = go2.hidden = true;
  const paintCyber = () => { const on = futur(); html.classList.toggle('cg-2077', on); bCy.setAttribute('aria-pressed', String(on)); bCy.querySelector('span').textContent = on ? '2026' : '2077'; bCy.setAttribute('aria-label', on ? 'Revenir en 2026' : 'Passer en 2077'); lbl.textContent = on ? 'Pluie' : pluie0; paintSky(); paintTime(true); };
  const passer = async () => { if (!cyber() || bCy.getAttribute('aria-busy') === 'true') return; const on = !futur(); bCy.setAttribute('aria-busy', 'true'); if (on) { toast('Saut vers 2077…', 9000); await new Promise(r => setTimeout(r, 60)); }
    try { averse = true; cyber().setPluie(1); await cyber().set(on); if (!on) sky()?.setWet?.(wetOn ? .85 : null); const u = new URL(location.href); on ? u.searchParams.set('annee', '2077') : u.searchParams.delete('annee'); history.replaceState(null, '', u); toast(on ? 'Cintegabelle, 2077. N pour revenir en 2026.' : 'Retour en 2026.', 3600); if (on && html.classList.contains('cg-touch')) toast('Cintegabelle, 2077.'); } catch (e) { console.error('[cyber]', e); toast('Le mode 2077 n’a pas pu se charger. Vérifiez la connexion, puis réessayez.', 5200); } bCy.removeAttribute('aria-busy'); };
  bCy.addEventListener('click', passer); events.addEventListener('cyber', paintCyber);

  // ---------- lien Street View ----------
  const real = $('#cg-b-real'), aim = () => { if (!P) return; const w = localToWgs(data.meta, P.position.x, P.position.z), h = Math.round(((P.yaw * 180 / Math.PI) % 360 + 360) % 360) % 360; real.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${w.lat.toFixed(6)},${w.lon.toFixed(6)}&heading=${h}`; };
  real.addEventListener('pointerdown', aim); real.addEventListener('click', aim);

  // ---------- rue courante ----------
  const named = data.roads.filter(r => r.name).map(r => { const xs = r.pts.map(p => p[0]), zs = r.pts.map(p => p[2]); return { n: names.get(r.name), pts: r.pts, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; }), plaque = $('#cg-street'); let street = '';
  const refreshStreet = () => {
    if (!P) { plaque.hidden = true; return; } const { x, z, y } = P.position, d = ctx.bridgeHeight(x, z); let best = null, bd = 35;
    if (d !== null && ctx.groundHeight(x, z) < d - 2 && y > d - 1) best = 'Pont sur l’Ariège'; else for (const r of named) { if (x < r.x0 - bd || x > r.x1 + bd || z < r.z0 - bd || z > r.z1 + bd) continue; const keep = r.n === street ? 2.5 : 0; for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))), q = Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) - keep; if (q < bd) { bd = q; best = r.n; } } }
    best ||= 'Cintegabelle'; if (best !== street) { street = best; plaque.textContent = best; }
  };

  // ---------- reglages ----------
  const T = () => ctx.modules.traffic, W = () => ctx.modules.pedestrians, dens = { cars: store.get('cars', 1), folk: store.get('folk', 1) }, apply = (k, m) => { if (dens[k] !== 1) m()?.setDensity?.(dens[k]); }; apply('cars', T); apply('folk', W);
  let sound = false; const E = ctx.profil; if (E.arret) setTimeout(() => toast(`La page s’était arrêtée, sans doute par manque de mémoire. Version ${NOMS[E.profil]} chargée.`, 7000), 1500);
  const paintSet = () => { $('[data-need=cars]').hidden = !T()?.setDensity; $('[data-need=folk]').hidden = !W()?.setDensity; press('quality', E.auto ? 'auto' : E.profil); $('#cg-qnote').textContent = E.retenu ? `Version ${NOMS[E.profil]} : la page s’était arrêtée, sans doute par manque de mémoire. Choisissez une version pour réessayer.` : E.auto ? `Version ${NOMS[E.profil]}, choisie pour cet appareil.` : E.profil === 'mini' ? 'Pour les appareils qui manquent de mémoire : sans habitants, textures simplifiées.' : ''; $('#cg-qnote').hidden = !$('#cg-qnote').textContent; press('cars', dens.cars); press('folk', dens.folk); $('#cg-sound').closest('label').hidden = !T()?.setSound; $('#cg-sound').checked = sound; $('#cg-bob').checked = !!P?.bob; $('#cg-invert').checked = !!P?.invert; };
  onSeg('cars', v => { dens.cars = +v; store.set('cars', +v); T()?.setDensity?.(+v); paintSet(); }); onSeg('folk', v => { dens.folk = +v; store.set('folk', +v); W()?.setDensity?.(+v); paintSet(); });
  $('#cg-sound').addEventListener('change', e => { sound = e.target.checked; T()?.setSound?.(sound); }); $('#cg-bob').addEventListener('change', e => { if (P) P.bob = e.target.checked; }); $('#cg-invert').addEventListener('change', e => { if (P) P.invert = e.target.checked; });
  onSeg('quality', v => { if (v === (E.auto ? 'auto' : E.profil) && !E.retenu) return; ctx.recharger(v); });

  // ---------- touches affichees selon le clavier reel ----------
  const keysText = async () => {
    let m = /^fr\b/i.test(navigator.language) ? ['Z', 'Q', 'S', 'D'] : ['W', 'A', 'S', 'D']; try { const l = await navigator.keyboard?.getLayoutMap?.(); if (l?.size) m = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].map(c => l.get(c).toUpperCase()); } catch { /* API absente ou refusee */ }
    const k = t => `<kbd>${t}</kbd>`, touch = html.classList.contains('cg-touch');
    $('#cg-how').innerHTML = touch ? 'Pouce gauche pour marcher, pouce droit pour regarder.' : `Flèches ou ${m.map(k).join('')} pour marcher, souris glissée pour regarder.`;
    $('#cg-keys').innerHTML = (touch ? [['Marcher', 'pouce gauche'], ['Courir', 'pousser plus loin'], ['Regarder', 'glisser à droite']] : [['Marcher', `flèches ou ${m.map(k).join('')}`], ['Regarder', 'glisser, ou cliquer pour lier la souris'], ['Courir', k('Maj')], ['Sauter', k('Espace')], ['Survoler', k('F')], ['Carte', k('M')], ['Heure', k('T')], ['Photo', k('H')], ['2077', k('N')], ['Zoom', 'molette']]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  };
  keysText();

  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (photo) setPhoto(false); else if (!closeMap()) closePanels(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target?.closest?.('input,select,textarea,[contenteditable="true"]') || !intro.hidden) return;
    const k = e.key.toLowerCase(); if (!mapEl.hidden) { if (k === 'm') closeMap(); return; }
    if (k === 'h') setPhoto(!photo); else if (k === 'n') passer(); else if (k === 'f') toggleFly(); else if (k === 'm' && P) { e.preventDefault(); if (photo) setPhoto(false); openMap(true); } else if (k === 't') { if (photo) setPhoto(false); panel('time', true); }
  });

  if (!params.has('pos')) {
    intro.hidden = false; html.classList.add('cg-welcome'); syncModal(); $('.cg-go').focus({ preventScroll: true, focusVisible: false });
    const partir = () => { intro.classList.add('off'); html.classList.remove('cg-welcome'); setTimeout(() => { intro.hidden = true; syncModal(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280); };
    $('.cg-go').addEventListener('click', partir); go2.addEventListener('click', () => { partir(); if (!futur()) passer(); }); if (futur()) go2.hidden = true;
  }

  const mini = P && makeMini(map, H, $('.cg-mini canvas')); let a = 0, b = 0; refreshStreet(); aim(); paintTime(true); if (futur()) paintCyber();
  return { toast, openMap, closeMap, setPhoto, places: spots, streets: map.streets, names,
    update(dt) { if (photo) return; a += dt; b += dt; if (a > .05) { a = 0; if (P && mapEl.hidden) mini(P.position.x, P.position.z, P.yaw); } if (b > .25) { b = 0; refreshStreet(); aim(); paintTime(); } } };
}
