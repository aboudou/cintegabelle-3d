// Remise au propre des noms de voies de la BD TOPO (abreviations, casse, accents).
const TYPES = { R: 'Rue', CHE: 'Chemin', AV: 'Avenue', BD: 'Boulevard', IMP: 'Impasse', PL: 'Place', PAS: 'Passage', RES: 'Résidence', SQ: 'Square', LOT: 'Lotissement', RTE: 'Route', ALL: 'Allée', COTE: 'Côte', QUA: 'Quartier' };
const ACCENTS = { francois: 'François', marechal: 'Maréchal', general: 'Général', theodore: 'Théodore', jaures: 'Jaurès', leon: 'Léon', ecoles: 'Écoles', ecole: 'École', pyrenees: 'Pyrénées', emile: 'Émile', elie: 'Élie', laourede: 'Laourède', frederic: 'Frédéric', cote: 'Côte', republique: 'République', liberte: 'Liberté', cite: 'Cité', eglise: 'Église', presbytere: 'Presbytère', chateau: 'Château', residence: 'Résidence', allee: 'Allée', escoussieres: 'Escoussières' };
const SMALL = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'au', 'aux', 'en', 'sur']);
export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-'’\s]+/g, ' ').trim();
const cap = w => ACCENTS[fold(w)] || w.charAt(0).toLocaleUpperCase('fr') + w.slice(1).toLocaleLowerCase('fr');
export function cleanStreet(raw) {
  if (!raw) return '';
  const w = raw.trim().split(/\s+/); if (TYPES[w[0]]) w[0] = TYPES[w[0]];
  return w.map((t, i) => {
    const l = t.toLocaleLowerCase('fr'), m = /^([dl])['’](.+)$/i.exec(t);
    if (m) return m[1].toLowerCase() + '’' + m[2].split('-').map(cap).join('-');
    return i && SMALL.has(l) ? l : t.split('-').map(cap).join('-');
  }).join(' ').replace(/^Lieu Dit/, 'Lieu-dit');
}
/** table nom brut -> nom propre ; OSM, bien accentue, a priorite quand les deux noms sont les memes aux accents pres */
export function streetNames(roads, osm) {
  const good = new Map(); for (const o of osm) if (o.tags.highway && o.tags.name) good.set(fold(o.tags.name), o.tags.name.replace(/'/g, '’'));
  const out = new Map(); for (const r of roads) if (r.name && !out.has(r.name)) { const c = cleanStreet(r.name); out.set(r.name, good.get(fold(c)) || c); }
  return out;
}
const SHOP = { convenience: 'supérette', bakery: 'boulangerie', butcher: 'boucherie' };
const KIND = t => t.amenity === 'townhall' || t.amenity === 'police' || t.amenity === 'fire_station' || t.amenity === 'post_office' ? 'public' : t.shop || t.amenity === 'bank' || t.amenity === 'pharmacy' ? 'shop' : t.amenity === 'school' ? 'school' : t.amenity === 'place_of_worship' || t.historic || t.building === 'windmill' || t.tourism ? 'sight' : t.leisure || t.amenity === 'cinema' || t.amenity === 'community_centre' || t.building ? 'leisure' : null;
/** lieux nommes d'OSM utiles au promeneur : { name, kind, x, z, ring? } */
export function places(osm) {
  const out = [];
  for (const o of osm) { const t = o.tags; if (!t.name || t.highway || t.waterway || t.power || t.place || t.landuse === 'allotments' || t.amenity === 'parking' || t.amenity === 'toilets') continue;
    const kind = KIND(t); if (!kind) continue; let name = t.name.replace(/'/g, '’');
    if (t.amenity === 'post_office') name = 'La Poste'; else if (t.amenity === 'townhall') name = 'Mairie'; else if (t.amenity === 'police') name = 'Gendarmerie'; else if (t.amenity === 'fire_station') name = 'Pompiers';
    else if (SHOP[t.shop] && !fold(name).includes(fold(SHOP[t.shop]))) name += ` (${SHOP[t.shop]})`; if (name === 'La Boulangerie (boulangerie)') name = 'La Boulangerie';
    name = name.replace(' de Cintegabelle', '').replace(/^École (maternelle|élémentaire) publique.*/, 'École $1').replace(/^École primaire privée.*/i, 'Calandreta').replace(/^Foyer d’accueil.*/, 'Foyer Les Hauts de Laurède').replace(' Georges BOUFFIL', '').replace(' Dauzats et Marty', '');
    const p = o.pts, x = (Math.min(...p.map(q => q[0])) + Math.max(...p.map(q => q[0]))) / 2, z = (Math.min(...p.map(q => q[1])) + Math.max(...p.map(q => q[1]))) / 2;
    if (Math.abs(x) < 990 && Math.abs(z) < 990) out.push({ name, kind, x, z }); }
  return out;
}
