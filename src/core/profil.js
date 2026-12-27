// Choix de la version selon l'appareil : mini < lite < low < high < ultra (Économe, Allégée, Fluide, Détaillée, Ultra).
// Aucun navigateur ne dit la memoire libre. Chrome, Edge et Android donnent la memoire installee, arrondie (navigator.deviceMemory) ; Safari et Firefox ne donnent rien.
// D'ou deux temps : une estimation au depart, puis un temoin. Si la page a ete tuee pendant qu'elle tournait, la visite suivante descend d'un cran.
export const NIVEAUX = ['mini', 'lite', 'low', 'high', 'ultra'], NOMS = { mini: 'Économe', lite: 'Allégée', low: 'Fluide', high: 'Détaillée', ultra: 'Ultra' };
const rang = p => NIVEAUX.indexOf(p), connu = p => NIVEAUX.includes(p), min = (a, b) => rang(a) < rang(b) ? a : b;
export const dessous = p => NIVEAUX[rang(p) - 1] || null;
/** iPhone d'au plus 4 Go (jusqu'aux 11, SE, 12 mini et 13 mini), reconnus a la taille de l'ecran en points */
const PETITS = new Set(['320x568', '375x667', '414x736', '375x812', '414x896']);
/** estimation d'apres l'appareil. a : { mobile, ios, memoire (Go ou undefined), chrome (version ou 0), carte (nom ou ''), ecran: [l, h] } */
export function estimer(a) {
  const m = a.memoire;
  if (a.mobile) return m ? m <= 4 ? 'mini' : 'lite' : a.ios && PETITS.has([...a.ecran].sort((x, y) => x - y).join('x')) ? 'mini' : 'lite';
  if (m <= 2) return 'mini';
  if (m <= 4 || /swiftshader|llvmpipe|software|basic render/i.test(a.carte)) return 'lite';   // sans carte graphique, les images sont en memoire vive
  if (/intel.*\b(hd|uhd|iris)\b|mali|adreno/i.test(a.carte)) return 'low';                    // puce graphique integree : lente, et elle puise dans la memoire vive
  return m === 8 && a.chrome >= 150 ? 'low' : 'high';                                        // les anciens Chrome plafonnent a 8 : la valeur n'y prouve rien
}
/** decision complete. url et choix : version demandee (adresse, reglage garde) ; plafond : posee apres un arret */
export function decider({ appareil, url, choix, plafond }) {
  const libre = connu(url) ? url : connu(choix) ? choix : null, haut = appareil.mobile ? 'lite' : 'ultra';   // un lien envoye depuis un ordinateur ne charge pas la version complete sur un telephone
  const p = min(libre || estimer(appareil), haut); return connu(plafond) && rang(plafond) < rang(p) ? { profil: plafond, auto: !libre, retenu: true } : { profil: p, auto: !libre, retenu: false };
}
/** le plafond ne vaut que pour la carte graphique qui a lache : sur une machine a deux cartes, changer de carte refait un essai */
export const plafondDe = (garde, carte) => garde && connu(garde.p) && garde.carte === carte ? garde.p : null;
/** plafond apres une visite interrompue ; temoin : { p, t, carte } laisse par la page qui n'a pas pu se fermer */
export const apresArret = (temoin, now) => temoin && connu(temoin.p) && now - temoin.t < 864e5 ? dessous(temoin.p) || 'mini' : null;

// ---------- navigateur
const web = typeof window !== 'undefined', Q = new URLSearchParams(web ? location.search : '');
const garde = { get(k) { try { return JSON.parse(localStorage.getItem('cg.' + k)); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem('cg.' + k) : localStorage.setItem('cg.' + k, JSON.stringify(v)); } catch { /* stockage refuse */ } } };
function lire() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), mobile = ios || /Android/i.test(ua) || matchMedia('(pointer: coarse)').matches; let carte = '';
  if (!mobile) try { const g = document.createElement('canvas').getContext('webgl', { powerPreference: 'high-performance' }), e = g.getExtension('WEBGL_debug_renderer_info'); carte = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* inconnue */ }
  return { ios, mobile, carte, memoire: navigator.deviceMemory, chrome: +(/Chrom(?:e|ium)\/(\d+)/.exec(ua)?.[1] || 0), ecran: [screen.width, screen.height] };
}
function demarrer() {
  if (!web) return { profil: 'high', auto: true, retenu: false, arret: false, mobile: false, carte: '' };
  const appareil = lire(), carte = appareil.carte, force = Q.get('lite'), t = garde.get('essai'), a = apresArret(t, Date.now()); garde.set('essai', null);   // ?lite=1 : essayer la version telephone sur ordinateur ; ?lite=0 : l'inverse
  if (force === '0') appareil.mobile = false; if (a) garde.set('plafond', { p: a, carte: t.carte });
  return { ...decider({ appareil, url: force && force !== '0' ? 'lite' : Q.get('quality'), choix: garde.get('qualite'), plafond: plafondDe(garde.get('plafond'), carte) }), arret: !!a, mobile: appareil.mobile, carte };
}
/** { profil, auto, retenu (plafonne apres un arret), arret (la visite precedente vient de s'interrompre), mobile } */
export const ETAT = demarrer();
/** reglage de l'utilisateur ('auto' : laisser choisir). Il leve le plafond : on refait un essai */
export const choisir = p => { garde.set('qualite', connu(p) ? p : null); garde.set('plafond', null); };
/** manque de memoire constate : prochain chargement un cran plus bas. false s'il n'y a rien en dessous */
export const descendre = () => { const p = dessous(ETAT.profil); if (p) garde.set('plafond', { p, carte: ETAT.carte }); return !!p; };
/** temoin pose tant que la page est a l'ecran. Une fermeture normale, un changement d'onglet ou d'application le retire ; un arret brutal le laisse. */
export function veiller() {
  let on = true; const pose = () => garde.set('essai', on && document.visibilityState === 'visible' ? { p: ETAT.profil, t: Date.now(), carte: ETAT.carte } : null), leve = () => garde.set('essai', null);
  document.addEventListener('visibilitychange', pose); addEventListener('pagehide', leve); addEventListener('pageshow', pose); pose();
  return { /** ordinateur : une minute apres le depart, un arret ne vient plus du chargement */ pret() { if (!ETAT.mobile) setTimeout(() => { on = false; leve(); }, 6e4); }, fin() { on = false; leve(); } };
}
