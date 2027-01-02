// Catalogue des jeux vendus sur LO SHOP en plus de Free Fire (Free Fire garde sa logique dans creer-paiement.js).
// Le SERVEUR décide des prix et des recettes : le navigateur ne peut rien changer.
// Référence de commande : DCS-P<pack>-<hex> (PUBG) · DCS-D<pack>-<hex> (Delta Force) · DCS-<pack>-<hex> (Free Fire).
const JEUX = {
  pubg: {
    id: 'pubg', pre: 'P', nom: 'PUBG Mobile', unite: 'UC', kora: /pubg/i, idRegex: /^[0-9]{5,20}$/,
    prix: { 60: 850, 120: 1600, 325: 3600, 385: 4300, 660: 6650, 720: 7300, 985: 9900, 1320: 13300, 1800: 16100, 2460: 22800 },
    // combinés : le client voit UN pack et paie UNE fois ; le 1er morceau est payé par le lien Kora, les suivants sont commandés un par un
    recettes: { 120: [60, 60], 385: [325, 60], 720: [660, 60], 985: [660, 325], 1320: [660, 660], 2460: [1800, 660] },
  },
  delta: {
    id: 'delta', pre: 'D', nom: 'Delta Force', unite: 'Coins', kora: /delta/i, idRegex: /^[0-9]{5,20}$/,
    prix: { 60: 850, 120: 1600, 300: 3600, 360: 4300, 420: 4900, 480: 5600, 680: 7900, 740: 8600, 980: 11300, 1280: 14700, 1680: 19300, 1960: 22400, 3280: 37600, 6480: 73700 },
    recettes: { 120: [60, 60], 360: [300, 60], 480: [420, 60], 740: [680, 60], 980: [680, 300], 1960: [1280, 680] },
  },
};
const FREEFIRE = { id: 'freefire', pre: '', nom: 'Free Fire', unite: 'Diamants', recettes: { 341: [231, 110], 462: [231, 231], 693: [231, 231, 231], 814: [583, 231], 1045: [583, 231, 231], 1771: [1188, 583] } };

// « 1 320 UC » -> 1320 ; « 60 Coins » -> 60 (prend le nombre collé à l'unité, sinon le premier nombre du nom)
function nombre(nom) {
  const s = String(nom == null ? '' : nom);
  const num = '(\\d{1,3}(?:[ \\u00a0.,]\\d{3})+|\\d+)';
  const m = new RegExp(num + '\\s*(?:uc|coins?|cr[eé]dits?|diamonds?|diamants?)', 'i').exec(s) || new RegExp(num).exec(s);
  return m ? Number(m[1].replace(/[ \u00a0.,]/g, '')) : NaN;
}
// article Kora d'un jeu pour un nombre d'UC / Coins donné
const produit = (liste, cfg, n) => (liste || []).find((p) => cfg.kora.test(String(p.game || '')) && nombre(p.name) === Number(n))
  || (liste || []).find((p) => cfg.kora.test(String(p.name || '')) && nombre(p.name) === Number(n)) || null;
// Lecture d'une référence : jeu, pack, base (référence de la commande payée)
function lireRef(ref) {
  const m = /^(DCS-([PD]?)(\d+)-[a-f0-9]+)(?:-(\d+)(?:-r(\d+))?)?$/.exec(String(ref || ''));
  if (!m) return null;
  return { base: m[1], jeu: m[2] === 'P' ? 'pubg' : m[2] === 'D' ? 'delta' : 'freefire', pack: Number(m[3]), partie: m[4] ? Number(m[4]) : 1, essai: m[5] ? Number(m[5]) : 1 };
}
const recettesDe = (jeu) => (jeu === 'pubg' || jeu === 'delta' ? JEUX[jeu].recettes : FREEFIRE.recettes);
const libelle = (jeu, pack) => jeu === 'pubg' || jeu === 'delta' ? Number(pack).toLocaleString('fr-FR') + ' ' + JEUX[jeu].unite : Number(pack) + ' Diamants';
module.exports = { JEUX, FREEFIRE, nombre, produit, lireRef, recettesDe, libelle };
