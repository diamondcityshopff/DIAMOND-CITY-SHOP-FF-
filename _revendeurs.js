// Moteur « DCS ONLINE Connect » : comptes revendeurs prépayés, commandes (livrées par Kora sur TON solde Kora), recharge par Jèko.
// Fichier interne (le « _ » le rend invisible depuis internet). Redis : mêmes variables que le reste du site.
// Variables Vercel : KORA_API_KEY (déjà là) · JEKO_API_KEY, JEKO_API_KEY_ID, JEKO_STORE_ID · JEKO_WEBHOOK_SECRET (facultatif) · RV_PCT (facultatif, marge en %, défaut 4) · RV_FRAIS (facultatif, frais de recharge en %, défaut 4) · RV_JEUX (facultatif, défaut « free fire »)
const crypto = require('crypto');
const { redis } = require('./admin-commandes.js');

const KORA = 'https://koratopup.com/api/v1';
const JEKO = 'https://api.jeko.africa/partner_api';
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const alea = (n) => crypto.randomBytes(n).toString('hex');
const pepper = () => process.env.RV_PEPPER || 'dcs-rv-code';
const hCode = (c) => crypto.createHmac('sha256', pepper()).update(String(c)).digest('hex');
const SES_TTL = 30 * 24 * 3600;
const lireJson = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
const MOYENS = ['orange', 'mtn', 'wave', 'moov', 'djamo'];
const EUROPE = /free\s*fire\s*europe/i;
const EUROPE_OUVERTURE = () => Date.parse(process.env.EUROPE_OUVERTURE || '2026-12-19T21:00:00Z');
const erreur = (http, code, message, plus) => ({ http, body: { error: { code, message, ...(plus || {}) } } });

// ---------- Kora (la vraie clé ne sort jamais d'ici) ----------
async function kora(chemin, opt = {}) {
  const r = await fetch(KORA + chemin, { method: opt.method || 'GET', headers: { 'X-API-Key': process.env.KORA_API_KEY, 'Content-Type': 'application/json' }, body: opt.body ? JSON.stringify(opt.body) : undefined, signal: AbortSignal.timeout(opt.ms || 25000) });
  let d = null; try { d = await r.json(); } catch (e) { /* vide */ }
  return { s: r.status, d: d || {} };
}

// ---------- Prix ----------
async function pourcentage() {
  const brut = await redis(['HGET', 'dcs:rv:cfg', 'pct']);
  const v = brut === null || brut === undefined || brut === '' ? NaN : Number(brut);
  return Number.isFinite(v) && v >= 0 && v <= 200 ? v : (Number(process.env.RV_PCT) || 4);
}
// Frais de recharge du solde : payés par le revendeur EN PLUS du montant crédité (ils couvrent les frais que toi tu paies pour recharger Kora).
async function fraisPct() {
  const brut = await redis(['HGET', 'dcs:rv:cfg', 'frais']);
  const v = brut === null || brut === undefined || brut === '' ? NaN : Number(brut);
  return Number.isFinite(v) && v >= 0 && v <= 30 ? v : (Number.isFinite(Number(process.env.RV_FRAIS)) && process.env.RV_FRAIS ? Number(process.env.RV_FRAIS) : 4);
}
const pauseInfo = async () => { const P = await etatPause(); return { paused: P.pause, pause_message: P.pause ? P.msg : null }; };
const PAUSE_MSG = 'Mise à jour en cours : les recharges reprennent très bientôt. Ton espace et ton solde sont en sécurité, rien n’est perdu.';
// ⏸️ Pause des recharges revendeurs (mise à jour / réapprovisionnement) : l'espace reste ouvert, seules les commandes sont suspendues
async function etatPause() {
  const on = String((await redis(['HGET', 'dcs:rv:cfg', 'pause'])) || '') === '1';
  const m = String((await redis(['HGET', 'dcs:rv:cfg', 'pausemsg'])) || '').trim();
  return { pause: on, msg: m || PAUSE_MSG };
}
const calculFrais = (montant, pct) => Math.ceil(montant * pct / 100);
// Suspension : définitive (jusqu'à réactivation) ou temporaire (date de fin, la levée est automatique)
const suspendu = (c) => !!c && !!c.bloque && (!c.jusqu || Date.now() < Date.parse(c.jusqu));
const prixRevendeur = (cout, pct) => Math.ceil((cout * (1 + pct / 100)) / 10) * 10;
let cacheProduits = { t: 0, l: [] };
// Marge propre à un revendeur (compte.pct) : si elle existe elle remplace la marge globale, sinon on garde la globale.
const pctPerso = (c) => (c && c.pct !== undefined && c.pct !== null && Number.isFinite(Number(c.pct)) && Number(c.pct) >= 0 && Number(c.pct) <= 200 ? Number(c.pct) : null);
async function pctDe(compte) { const v = pctPerso(compte); return v === null ? await pourcentage() : v; }
async function produits(compte) {
  const pct = await pctDe(compte);
  const avecPrix = (l) => l.map((x) => ({ ...x, price: prixRevendeur(x.cout, pct) }));
  if (Date.now() - cacheProduits.t < 60000 && cacheProduits.l.length) return avecPrix(cacheProduits.l);
  const { s, d } = await kora('/products');
  if (s !== 200 || !Array.isArray(d.products)) throw new Error('produits ' + s);
  const jeux = new RegExp(process.env.RV_JEUX || 'free\\s*fire', 'i');
  const ouvert = Date.now() >= EUROPE_OUVERTURE();
  const l = d.products.filter((p) => jeux.test(p.game || '') && (ouvert || !EUROPE.test([p.game, p.name].join(' ')))).map((p) => ({
    id: 'p_' + sha(p.id).slice(0, 12), kora_id: p.id, game: p.game, name: p.name, cout: p.price, currency: 'XOF',
  }));
  cacheProduits = { t: Date.now(), l };
  return avecPrix(l);
}
const publicProduit = (p) => ({ id: p.id, game: p.game, name: p.name, price: p.price, currency: p.currency });

// ---------- Comptes ----------
async function compteParCle(cle) {
  if (!/^dcs_live_[a-f0-9]{32}$/.test(String(cle || ''))) return null;
  const id = await redis(['HGET', 'dcs:rv:index', sha(cle)]);
  if (!id) return null;
  return lireJson(await redis(['HGET', 'dcs:rv:comptes', id]));
}
// ---------- Code d'accès personnel + sessions (le revendeur n'a plus besoin de coller sa clé API) ----------
async function compteParSession(tok) {
  if (!/^dcs_ses_[a-f0-9]{48}$/.test(String(tok || ''))) return null;
  const id = await redis(['GET', 'dcs:rv:ses:' + sha(tok)]);
  if (!id) return null;
  return lireJson(await redis(['HGET', 'dcs:rv:comptes', id]));
}
const compteAuth = (tok) => (String(tok || '').startsWith('dcs_ses_') ? compteParSession(tok) : compteParCle(tok));
function verifierCode(code) {
  code = String(code || '').trim();
  if (code.length < 4 || code.length > 24) return 'Ton code doit faire entre 4 et 24 caractères.';
  if (!/^[A-Za-z0-9._@#!$*+=-]+$/.test(code)) return 'Utilise seulement des lettres, chiffres et . _ - @ # ! $ * + =';
  if (/^(.)\1+$/.test(code)) return 'Code trop simple : choisis-en un plus difficile à deviner.';
  if (/^\d+$/.test(code) && code.length < 6) return 'Un code 100 % chiffres doit faire au moins 6 chiffres (ou ajoute des lettres).';
  return '';
}
async function definirCode(compte, code) {
  const err = verifierCode(code); if (err) return erreur(400, 'invalid_code', err);
  code = String(code).trim(); const h = hCode(code);
  const pris = await redis(['HGET', 'dcs:rv:codes', h]);
  if (pris && pris !== compte.id) return erreur(409, 'code_taken', 'Ce code est déjà utilisé par quelqu’un d’autre : choisis-en un autre.');
  await redis(['HSET', 'dcs:rv:codes', h, compte.id]);
  const c = lireJson(await redis(['HGET', 'dcs:rv:comptes', compte.id])) || compte;
  if (c.codeH && c.codeH !== h) await redis(['HDEL', 'dcs:rv:codes', c.codeH]);
  c.codeH = h; c.codeDate = new Date().toISOString(); await redis(['HSET', 'dcs:rv:comptes', c.id, JSON.stringify(c)]);
  return { http: 200, body: { ok: true, has_code: true } };
}
async function retirerCode(id) { // supprime le code ET ferme toutes les sessions ouvertes du compte
  const c = lireJson(await redis(['HGET', 'dcs:rv:comptes', id]));
  if (c && c.codeH) { await redis(['HDEL', 'dcs:rv:codes', c.codeH]); delete c.codeH; delete c.codeDate; await redis(['HSET', 'dcs:rv:comptes', id, JSON.stringify(c)]); }
  const l = (await redis(['SMEMBERS', 'dcs:rv:sesl:' + id])) || [];
  for (const h of l) await redis(['DEL', 'dcs:rv:ses:' + h]);
  await redis(['DEL', 'dcs:rv:sesl:' + id]);
}
async function connexionCode(code, ip) {
  const kf = 'dcs:rv:lgf:' + sha(ip + '|lg').slice(0, 16);
  if ((Number(await redis(['GET', kf])) || 0) >= 8) return erreur(429, 'rate_limited', 'Trop d’essais. Réessaie dans 15 minutes.');
  const h = String(code || '').trim() ? hCode(String(code).trim()) : '';
  const id = h ? await redis(['HGET', 'dcs:rv:codes', h]) : null;
  const c = id ? lireJson(await redis(['HGET', 'dcs:rv:comptes', id])) : null;
  if (!c || c.codeH !== h) {
    const n = Number(await redis(['INCR', kf])); if (n === 1) await redis(['EXPIRE', kf, '900']);
    await new Promise((ok) => setTimeout(ok, 600));
    return erreur(401, 'invalid_code', 'Code incorrect.');
  }
  await redis(['DEL', kf]);
  const tok = 'dcs_ses_' + alea(24), hs = sha(tok);
  await redis(['SET', 'dcs:rv:ses:' + hs, c.id, 'EX', String(SES_TTL)]); await redis(['SADD', 'dcs:rv:sesl:' + c.id, hs]);
  return { http: 200, body: { session: tok, name: c.nom, expires_in: SES_TTL } };
}
async function deconnexion(tok) {
  if (!/^dcs_ses_[a-f0-9]{48}$/.test(String(tok || ''))) return;
  const hs = sha(tok), id = await redis(['GET', 'dcs:rv:ses:' + hs]);
  await redis(['DEL', 'dcs:rv:ses:' + hs]); if (id) await redis(['SREM', 'dcs:rv:sesl:' + id, hs]);
}
const solde = async (id) => Number(await redis(['HGET', 'dcs:rv:solde', id])) || 0;
async function inscrire({ nom, whatsapp, ip }) {
  nom = String(nom || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
  const wa = String(whatsapp || '').replace(/[^\d+]/g, '');
  if (nom.length < 2) return erreur(400, 'invalid_request', 'Indique ton nom (2 caractères minimum).');
  if (!/^\+?\d{8,16}$/.test(wa)) return erreur(400, 'invalid_request', 'Numéro WhatsApp invalide (avec l’indicatif).');
  const k = 'dcs:rv:ins:' + sha(ip + '|rv').slice(0, 16);
  const n = Number(await redis(['INCR', k])); if (n === 1) await redis(['EXPIRE', k, '3600']);
  if (n > 5) return erreur(429, 'rate_limited', 'Trop de créations depuis ce réseau, réessaie plus tard.');
  const id = alea(4), cle = 'dcs_live_' + alea(16);
  const compte = { id, nom, whatsapp: wa, prefixe: cle.slice(0, 13), date: new Date().toISOString(), bloque: false };
  await redis(['HSET', 'dcs:rv:comptes', id, JSON.stringify(compte)]);
  await redis(['HSET', 'dcs:rv:index', sha(cle), id]);
  return { http: 201, body: { compte: { id, nom }, api_key: cle, message: 'Garde cette clé : elle ne sera plus jamais affichée.' } };
}
async function nouvelleCle(id) {
  const c = lireJson(await redis(['HGET', 'dcs:rv:comptes', id])); if (!c) return null;
  const anciens = Object.entries(Object.fromEntries(((arr) => { const o = []; for (let i = 0; i + 1 < arr.length; i += 2) o.push([arr[i], arr[i + 1]]); return o; })(await redis(['HGETALL', 'dcs:rv:index'])))).filter(([, v]) => v === id).map(([k]) => k);
  for (const h of anciens) await redis(['HDEL', 'dcs:rv:index', h]);
  const cle = 'dcs_live_' + alea(16);
  c.prefixe = cle.slice(0, 13); await redis(['HSET', 'dcs:rv:comptes', id, JSON.stringify(c)]); await redis(['HSET', 'dcs:rv:index', sha(cle), id]);
  return cle;
}
async function limite(id) { // 120 appels / minute / clé
  const k = 'dcs:rv:rl:' + id + ':' + Math.floor(Date.now() / 60000);
  const n = Number(await redis(['INCR', k])); if (n === 1) await redis(['EXPIRE', k, '90']);
  return n > 120;
}

// ---------- Commandes ----------
const LUA_DEBIT = "local b=tonumber(redis.call('HGET',KEYS[1],ARGV[1]) or '0'); local p=tonumber(ARGV[2]); if b<p then return -1 end; return redis.call('HINCRBY',KEYS[1],ARGV[1],-p)";
const clePublique = (c) => ({
  id: c.id, reference: c.reference, status: c.status === 'init' ? 'processing' : c.status,
  product: { id: c.produit.id, name: c.produit.name }, player_id: c.player_id, player_name: c.player_name || null, price: c.price, currency: 'XOF',
  message: c.status === 'delivered' ? 'Recharge livrée.' : c.status === 'failed' ? 'Livraison impossible : montant rendu sur ton solde.' : 'Livraison en cours.',
  created_at: c.created, delivered_at: c.delivered || null,
});
const cleCmd = (rid, ref) => rid + ':' + ref;
async function enregistrer(c) { await redis(['HSET', 'dcs:rv:cmd', cleCmd(c.rid, c.reference), JSON.stringify(c)]); }
async function rembourser(c) {
  if (Number(await redis(['HSETNX', 'dcs:rv:rembourse', cleCmd(c.rid, c.reference), '1']))) await redis(['HINCRBY', 'dcs:rv:solde', c.rid, String(c.price)]);
  c.status = 'failed'; await enregistrer(c);
}
async function livree(c, ordre) {
  c.status = 'delivered'; c.delivered = (ordre && ordre.delivered_at) || new Date().toISOString(); if (ordre && ordre.player_name) c.player_name = ordre.player_name;
  await enregistrer(c);
  if (Number(await redis(['HSETNX', 'dcs:rv:livre', cleCmd(c.rid, c.reference), '1']))) { // statistiques, une seule fois
    await redis(['HINCRBY', 'dcs:rv:stat:' + c.rid, 'n', '1']); await redis(['HINCRBY', 'dcs:rv:stat:' + c.rid, 'depense', String(c.price)]); await redis(['HINCRBY', 'dcs:rv:stat:' + c.rid, 'marge', String(c.price - c.cout)]);
  }
}
const ordreKora = (d) => (d && (d.order || (Array.isArray(d.orders) ? d.orders[0] : null) || (Array.isArray(d) ? d[0] : null) || (d.status ? d : null))) || null;
async function actualiser(c) {
  if (c.status !== 'processing' && c.status !== 'init') return c;
  try {
    const { s, d } = await kora('/orders?reference=' + encodeURIComponent(c.koraRef), { ms: 15000 });
    const o = s === 200 ? ordreKora(d) : null;
    if (o && o.status === 'delivered') await livree(c, o);
    else if (o && o.status === 'failed') await rembourser(c);
    else if (!o && (s === 404 || s === 200) && Date.now() - Date.parse(c.created) > 180000) await rembourser(c); // jamais arrivée chez Kora : on rend le montant
  } catch (e) { /* réessai à la prochaine lecture */ }
  return c;
}
async function commander(compte, { product_id, player_id, reference }) {
  if (suspendu(compte)) return erreur(403, 'account_suspended', 'Compte suspendu, contacte le support.');
  const liste = await produits(compte);
  const p = liste.find((x) => x.id === product_id);
  if (!p) return erreur(404, 'product_not_found', 'Article inconnu : utilise les id de GET /products.');
  player_id = String(player_id || '');
  if (!/^[A-Za-z0-9_-]{4,30}$/.test(player_id)) return erreur(400, 'invalid_request', 'player_id invalide (4 à 30 lettres, chiffres, _ ou -).');
  reference = reference == null || reference === '' ? 'O' + Date.now().toString(36) + alea(2) : String(reference);
  if (!/^[A-Za-z0-9_.:-]{1,40}$/.test(reference)) return erreur(400, 'invalid_request', 'reference invalide (40 caractères max : lettres, chiffres, _ . : -).');
  const k = cleCmd(compte.id, reference);
  const existant = lireJson(await redis(['HGET', 'dcs:rv:cmd', k]));
  if (existant) { const c = await actualiser(existant); return { http: 200, body: { order: clePublique(c), balance: await solde(compte.id), duplicate: true } }; }
  const c = { id: 'o_' + alea(8), rid: compte.id, reference, koraRef: ('RV-' + compte.id + '-' + reference).slice(0, 64), produit: { id: p.id, name: p.game + ' — ' + p.name }, player_id, player_name: null, price: p.price, cout: p.cout, status: 'init', created: new Date().toISOString() };
  if (!Number(await redis(['HSETNX', 'dcs:rv:cmd', k, JSON.stringify(c)]))) { const e = lireJson(await redis(['HGET', 'dcs:rv:cmd', k])); return { http: 200, body: { order: clePublique(e), balance: await solde(compte.id), duplicate: true } }; }
  const reste = Number(await redis(['EVAL', LUA_DEBIT, '1', 'dcs:rv:solde', compte.id, String(c.price)]));
  if (reste < 0) { await redis(['HDEL', 'dcs:rv:cmd', k]); return erreur(402, 'insufficient_balance', 'Solde insuffisant. Recharge ton compte.', { price: c.price }); }
  await redis(['HSET', 'dcs:rv:oid', c.id, k]); await redis(['LPUSH', 'dcs:rv:h:' + compte.id, k]); await redis(['LTRIM', 'dcs:rv:h:' + compte.id, '0', '299']);
  c.status = 'processing'; await enregistrer(c);
  try {
    const r = await kora('/orders', { method: 'POST', ms: 50000, body: { product_id: p.kora_id, player_id, reference: c.koraRef } });
    const code = r.d.error && r.d.error.code;
    if (r.s === 200 || r.s === 201) {
      const o = r.d.order || {};
      if (o.status === 'delivered') await livree(c, o); else if (o.status === 'failed') await rembourser(c);
    } else if (r.s === 422 || code === 'invalid_player') { await rembourser(c); return erreur(422, 'invalid_player', 'Ce joueur n’existe pas. Rien n’est débité.'); }
    else if (r.s === 400 || r.s === 404) { await rembourser(c); console.error('RV : Kora refuse la commande : ' + JSON.stringify(r.d)); return erreur(400, 'invalid_request', 'Commande refusée.'); }
    else if (r.s === 402 || code === 'insufficient_balance' || r.s === 403) { await rembourser(c); console.error('RV : SOLDE KORA INSUFFISANT ou compte Kora bloqué'); return erreur(503, 'service_unavailable', 'Service momentanément indisponible, réessaie plus tard. Rien n’est débité.'); }
    // 429 / 5xx : statut inconnu, on garde « processing » ; la lecture suivante tranche (même référence côté Kora = jamais de doublon)
  } catch (e) { console.error('RV : appel Kora incertain : ' + e.message); }
  return { http: 201, body: { order: clePublique(c), balance: await solde(compte.id) } };
}
async function commande(compte, id) {
  const k = await redis(['HGET', 'dcs:rv:oid', id]);
  if (!k || k.split(':')[0] !== compte.id) return null;
  const c = lireJson(await redis(['HGET', 'dcs:rv:cmd', k])); return c ? actualiser(c) : null;
}
async function parReference(compte, ref) {
  const c = lireJson(await redis(['HGET', 'dcs:rv:cmd', cleCmd(compte.id, String(ref))])); return c ? actualiser(c) : null;
}
function resetCache() { cacheProduits = { t: 0, l: [] }; }
async function historique(compte, n = 50) {
  const ks = (await redis(['LRANGE', 'dcs:rv:h:' + compte.id, '0', String(n - 1)])) || [];
  if (!ks.length) return [];
  const bruts = await redis(['HMGET', 'dcs:rv:cmd', ...ks]);
  const cs = (bruts || []).map(lireJson).filter(Boolean);
  await Promise.all(cs.slice(0, 10).map(actualiser));
  return cs.map(clePublique);
}
async function verifierJoueur(player_id, product_id) {
  const liste = await produits(); const p = liste.find((x) => x.id === product_id) || liste[0];
  if (!p || !/^[A-Za-z0-9_-]{4,30}$/.test(String(player_id || ''))) return erreur(400, 'invalid_request', 'Champ manquant ou mal formé.');
  const r = await kora('/check-player', { method: 'POST', ms: 20000, body: { product_id: p.kora_id, player_id: String(player_id) } });
  if (r.s === 422 || (r.d.error && r.d.error.code === 'invalid_player')) return { http: 200, body: { player_id, checked: true, valid: false, player_name: null } };
  if (r.d.error) return { http: 200, body: { player_id, checked: false, valid: null, player_name: null } };
  return { http: 200, body: { player_id, checked: !!r.d.checked, valid: r.d.valid, player_name: r.d.player_name || null } };
}

// ---------- Recharge du solde (Jèko) ----------
const jekoEnTetes = () => ({ 'X-API-KEY': process.env.JEKO_API_KEY, 'X-API-KEY-ID': process.env.JEKO_API_KEY_ID, 'Content-Type': 'application/json' });
const jekoPret = () => !!(process.env.JEKO_API_KEY && process.env.JEKO_API_KEY_ID && process.env.JEKO_STORE_ID);
async function creerRecharge(compte, { montant, moyen, origine }) {
  montant = Number(montant);
  if (!jekoPret()) return erreur(503, 'service_unavailable', 'Recharge automatique pas encore activée.');
  if (suspendu(compte)) return erreur(403, 'account_suspended', 'Compte suspendu.');
  if (!Number.isInteger(montant) || montant < 1000 || montant > 500000) return erreur(400, 'invalid_request', 'Montant : entre 1 000 et 500 000 F.');
  if (!MOYENS.includes(moyen)) return erreur(400, 'invalid_request', 'Moyen de paiement invalide.');
  const ref = 'DCSR-' + compte.id + '-' + Date.now().toString(36);
  const frais = calculFrais(montant, await fraisPct()), total = montant + frais;
  const rec = { reference: ref, rid: compte.id, montant, frais, total, moyen, statut: 'attente', date: new Date().toISOString() };
  const r = await fetch(JEKO + '/payment_requests', { method: 'POST', headers: jekoEnTetes(), signal: AbortSignal.timeout(20000), body: JSON.stringify({
    storeId: process.env.JEKO_STORE_ID, amountCents: total * 100, currency: 'XOF', reference: ref,
    paymentDetails: { type: 'redirect', data: { paymentMethod: moyen, successUrl: origine + '/revendeur.html?rech=' + ref, errorUrl: origine + '/revendeur.html?rech=' + ref + '&echec=1' } },
  }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.redirectUrl) { console.error('JEKO : création refusée ' + r.status + ' ' + JSON.stringify(d).slice(0, 300)); return erreur(502, 'payment_unavailable', 'Le paiement est momentanément indisponible, réessaie dans un instant.'); }
  rec.jekoId = d.id; await redis(['HSET', 'dcs:rv:rech', ref, JSON.stringify(rec)]); await redis(['HSET', 'dcs:rv:jekoid', String(d.id), ref]);
  await redis(['LPUSH', 'dcs:rv:rh:' + compte.id, ref]); await redis(['LTRIM', 'dcs:rv:rh:' + compte.id, '0', '49']);
  return { http: 201, body: { reference: ref, payment_url: d.redirectUrl, amount: montant, fee: frais, total } };
}
// Jèko dit « payé » = on le revérifie toujours nous-mêmes auprès de Jèko avant de créditer (jamais sur la foi d'un retour navigateur ou d'un message reçu).
async function verifierRecharge(ref) {
  const rec = lireJson(await redis(['HGET', 'dcs:rv:rech', ref]));
  if (!rec) return null;
  if (rec.statut !== 'attente' || !rec.jekoId) return rec;
  try {
    const r = await fetch(JEKO + '/payment_requests/' + encodeURIComponent(rec.jekoId), { headers: jekoEnTetes(), signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && (!d.reference || d.reference === ref)) {
      if (d.status === 'success') {
        if (Number(await redis(['HSETNX', 'dcs:rv:creditee', ref, '1']))) await redis(['HINCRBY', 'dcs:rv:solde', rec.rid, String(rec.montant)]);
        rec.statut = 'credite'; rec.dateCredit = new Date().toISOString(); await redis(['HSET', 'dcs:rv:rech', ref, JSON.stringify(rec)]);
      } else if (d.status === 'error') { rec.statut = 'echec'; await redis(['HSET', 'dcs:rv:rech', ref, JSON.stringify(rec)]); }
    }
  } catch (e) { console.error('JEKO : vérification : ' + e.message); }
  return rec;
}
async function recharges(compte) {
  const refs = (await redis(['LRANGE', 'dcs:rv:rh:' + compte.id, '0', '14'])) || [];
  const out = [];
  for (const ref of refs) { const r = await verifierRecharge(ref); if (r) out.push({ reference: r.reference, montant: r.montant, frais: r.frais || 0, total: r.total || r.montant, moyen: r.moyen, statut: r.statut, date: r.date }); }
  return out;
}

// ---------- Retraits (le revendeur réclame l'argent non utilisé de son solde ; tu paies à la main puis tu valides) ----------
const RETRAIT_MIN = 1000;
const retraitPublic = (x) => ({ id: x.id, amount: x.montant, method: x.moyen, number: x.numero, status: x.statut === 'paye' ? 'paid' : x.statut === 'refuse' ? 'refused' : 'pending', note: x.note || null, created_at: x.date, processed_at: x.dateTraitement || null });
async function retraitsDe(compte, n = 10) {
  const ids = (await redis(['LRANGE', 'dcs:rv:retl:' + compte.id, '0', String(n - 1)])) || [], out = [];
  for (const id of ids) { const x = lireJson(await redis(['HGET', 'dcs:rv:ret', id])); if (x) out.push(x); }
  return out;
}
async function demanderRetrait(compte, { amount, method, number }) {
  if (suspendu(compte)) return erreur(403, 'account_suspended', 'Compte suspendu : retrait impossible pour le moment.');
  const montant = Number(amount), moyen = String(method || '').toLowerCase(), numero = String(number || '').replace(/[\s.-]/g, '');
  if (!Number.isInteger(montant) || montant < RETRAIT_MIN) return erreur(400, 'invalid_request', 'Montant minimum du retrait : ' + RETRAIT_MIN + ' F.');
  if (!MOYENS.includes(moyen)) return erreur(400, 'invalid_request', 'Choisis le moyen de réception.');
  if (!/^\+?\d{8,16}$/.test(numero)) return erreur(400, 'invalid_request', 'Numéro invalide (avec l’indicatif, ex. +225…).');
  if (montant > await solde(compte.id)) return erreur(402, 'insufficient_balance', 'Montant supérieur à ton solde.');
  const id = 'w_' + alea(6);
  if (!Number(await redis(['HSETNX', 'dcs:rv:retatt', compte.id, id]))) return erreur(409, 'withdrawal_pending', 'Tu as déjà une demande de retrait en attente : attends qu’elle soit traitée.');
  const reste = Number(await redis(['EVAL', LUA_DEBIT, '1', 'dcs:rv:solde', compte.id, String(montant)]));
  if (reste < 0) { await redis(['HDEL', 'dcs:rv:retatt', compte.id]); return erreur(402, 'insufficient_balance', 'Montant supérieur à ton solde.'); }
  const x = { id, rid: compte.id, nom: compte.nom, whatsapp: compte.whatsapp, montant, moyen, numero, statut: 'attente', date: new Date().toISOString() };
  await redis(['HSET', 'dcs:rv:ret', id, JSON.stringify(x)]);
  await redis(['LPUSH', 'dcs:rv:retl:' + compte.id, id]); await redis(['LTRIM', 'dcs:rv:retl:' + compte.id, '0', '29']);
  await redis(['LPUSH', 'dcs:rv:retall', id]); await redis(['LTRIM', 'dcs:rv:retall', '0', '199']);
  return { http: 201, body: { withdrawal: retraitPublic(x), balance: reste } };
}
// Traitement par le fondateur : une seule fois par demande (verrou), le montant est déjà retiré du solde à la demande.
async function traiterRetrait(id, paye, note) {
  const x = lireJson(await redis(['HGET', 'dcs:rv:ret', id])); if (!x) return { http: 404, body: { erreur: 'introuvable' } };
  if (x.statut !== 'attente') return { http: 200, body: { erreur: 'deja' } };
  if (!Number(await redis(['HSETNX', 'dcs:rv:retfini', id, '1']))) return { http: 200, body: { erreur: 'deja' } };
  if (!paye) await redis(['HINCRBY', 'dcs:rv:solde', x.rid, String(x.montant)]);
  x.statut = paye ? 'paye' : 'refuse'; x.dateTraitement = new Date().toISOString(); if (note) x.note = String(note).replace(/[\u0000-\u001f]/g, ' ').slice(0, 120);
  await redis(['HSET', 'dcs:rv:ret', id, JSON.stringify(x)]); await redis(['HDEL', 'dcs:rv:retatt', x.rid]);
  return { http: 200, body: { ok: true, statut: x.statut } };
}
async function supprimerCompte(id, forcer) {
  const c = lireJson(await redis(['HGET', 'dcs:rv:comptes', id])); if (!c) return { http: 400, body: { erreur: 'donnees' } };
  if (await redis(['HGET', 'dcs:rv:retatt', id])) return { http: 200, body: { erreur: 'retrait_en_attente' } };
  const bal = await solde(id); if (bal > 0 && !forcer) return { http: 200, body: { erreur: 'solde', solde: bal } };
  const arr = (await redis(['HGETALL', 'dcs:rv:index'])) || [];
  for (let i = 0; i + 1 < arr.length; i += 2) if (arr[i + 1] === id) await redis(['HDEL', 'dcs:rv:index', arr[i]]); // la clé API cesse de marcher tout de suite
  await retirerCode(id);
  await redis(['HDEL', 'dcs:rv:comptes', id]); await redis(['HDEL', 'dcs:rv:solde', id]); await redis(['DEL', 'dcs:rv:stat:' + id]);
  await redis(['LPUSH', 'dcs:rv:log', JSON.stringify({ ts: new Date().toISOString(), id, montant: 0, note: 'COMPTE SUPPRIMÉ : ' + c.nom + ' (solde perdu : ' + bal + ' F)' })]);
  return { http: 200, body: { ok: true } };
}


// ================= Routes =================
const clef = (req) => { const h = req.headers || {}; const a = String(h['x-api-key'] || h['x-session'] || '').trim(); if (a) return a; const m = /^Bearer\s+(\S+)/i.exec(String(h.authorization || '')); return m ? m[1] : ''; };
const ipDe = (req) => String((req.headers || {})['x-forwarded-for'] || '').split(',')[0].trim() || 'inconnue';
const envoyer = (res, r) => res.status(r.http).json(r.body);

// Public : /api/admin-commandes?f=v1&r=<route>   (en-tête X-API-Key)
async function v1(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const r = String((req.query || {}).r || ''), q = req.query || {}, b = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    if (r === 'signup') { if (req.method !== 'POST') return res.status(405).end(); return envoyer(res, await inscrire({ nom: b.nom, whatsapp: b.whatsapp, ip: ipDe(req) })); }
    if (r === 'login') { if (req.method !== 'POST') return res.status(405).end(); return envoyer(res, await connexionCode(b.code, ipDe(req))); }
    const compte = await compteAuth(clef(req));
    if (!compte) { await new Promise((ok) => setTimeout(ok, 400)); return envoyer(res, erreur(401, 'invalid_api_key', 'Clé API invalide ou absente (en-tête X-API-Key).')); }
    if (await limite(compte.id)) return envoyer(res, erreur(429, 'rate_limited', 'Trop d’appels : 120 par minute maximum.'));
    const GET = req.method === 'GET', POST = req.method === 'POST';
    if (r === 'balance' && GET) { const P = await etatPause(); return res.status(200).json({ balance: await solde(compte.id), currency: 'XOF', paused: P.pause, pause_message: P.pause ? P.msg : null }); }
    if (r === 'products' && GET) { const P = await etatPause(); return res.status(200).json({ products: (await produits(compte)).map(publicProduit), paused: P.pause, pause_message: P.pause ? P.msg : null }); }
    if (r === 'check-player' && POST) return envoyer(res, await verifierJoueur(b.player_id, b.product_id));
    if (r === 'account' && GET) {
      const st = (await redis(['HGETALL', 'dcs:rv:stat:' + compte.id])) || []; const o = {}; for (let i = 0; i + 1 < st.length; i += 2) o[st[i]] = Number(st[i + 1]) || 0;
      return res.status(200).json({ id: compte.id, name: compte.nom, key_prefix: compte.prefixe, has_code: !!compte.codeH, ...(await pauseInfo()), suspended: suspendu(compte), suspended_until: suspendu(compte) ? (compte.jusqu || null) : null, topup_fee_percent: await fraisPct(), withdrawal_minimum: RETRAIT_MIN, balance: await solde(compte.id), currency: 'XOF', delivered_orders: o.n || 0, total_spent: o.depense || 0, topup_enabled: jekoPret() });
    }
    if (r === 'set-code' && POST) return envoyer(res, await definirCode(compte, b.code));
    if (r === 'logout' && POST) { await deconnexion(clef(req)); return res.status(200).json({ ok: true }); }
    if (r === 'rotate-key' && POST) { const cle = await nouvelleCle(compte.id); return res.status(200).json({ api_key: cle, message: 'Ancienne clé désactivée. Garde celle-ci : elle ne sera plus affichée.' }); }
    if (r === 'orders') {
      if (POST) {
        { const P = await etatPause(); if (P.pause) return envoyer(res, erreur(503, 'service_paused', P.msg)); }
        if (b.test === true) {
          const p = (await produits(compte)).find((x) => x.id === b.product_id);
          if (!p) return envoyer(res, erreur(404, 'product_not_found', 'Article inconnu : utilise les id de /products.'));
          if (!/^[A-Za-z0-9_-]{4,30}$/.test(String(b.player_id || ''))) return envoyer(res, erreur(400, 'invalid_request', 'player_id invalide.'));
          const bal = await solde(compte.id);
          if (bal < p.price) return envoyer(res, erreur(402, 'insufficient_balance', 'Solde insuffisant (essai).', { price: p.price }));
          return res.status(200).json({ test: true, ok: true, price: p.price, balance: bal });
        }
        return envoyer(res, await commander(compte, b));
      }
      if (GET && q.id) { const c = await commande(compte, String(q.id)); return c ? res.status(200).json({ order: clePublique(c) }) : envoyer(res, erreur(404, 'order_not_found', 'Commande introuvable.')); }
      if (GET && q.reference) { const c = await parReference(compte, q.reference); return c ? res.status(200).json({ order: clePublique(c) }) : envoyer(res, erreur(404, 'order_not_found', 'Commande introuvable.')); }
      if (GET) return res.status(200).json({ orders: await historique(compte, 50) });
    }
    if (r === 'withdrawals') {
      if (POST) return envoyer(res, await demanderRetrait(compte, { amount: b.amount, method: b.method, number: b.number }));
      if (GET) { const l = await retraitsDe(compte, 10); return res.status(200).json({ balance: await solde(compte.id), minimum: RETRAIT_MIN, pending: l.some((x) => x.statut === 'attente'), withdrawals: l.map(retraitPublic) }); }
    }
    if (r === 'topups') {
      if (POST) return envoyer(res, await creerRecharge(compte, { montant: b.amount, moyen: b.method, origine: 'https://' + req.headers.host }));
      if (GET && q.reference) { const rec = await verifierRecharge(String(q.reference)); return rec && rec.rid === compte.id ? res.status(200).json({ topup: { reference: rec.reference, amount: rec.montant, fee: rec.frais || 0, total: rec.total || rec.montant, method: rec.moyen, status: rec.statut === 'credite' ? 'credited' : rec.statut === 'echec' ? 'failed' : 'pending' }, balance: await solde(compte.id) }) : envoyer(res, erreur(404, 'not_found', 'Recharge introuvable.')); }
      if (GET) return res.status(200).json({ topups: (await recharges(compte)).map((x) => ({ reference: x.reference, amount: x.montant, fee: x.frais, total: x.total, method: x.moyen, status: x.statut === 'credite' ? 'credited' : x.statut === 'echec' ? 'failed' : 'pending', date: x.date })) });
    }
    return envoyer(res, erreur(404, 'not_found', 'Route inconnue.'));
  } catch (e) {
    console.error('RV v1 : ' + e.message);
    return envoyer(res, erreur(500, 'server_error', 'Erreur temporaire, réessaie. Une commande avec la même reference ne sera jamais livrée deux fois.'));
  }
}

// Admin (fondateur) : /api/admin-commandes?f=rvadmin   POST {code, action, ...}
async function admin(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const { administrateurs, empreinte } = require('./admin-commandes.js');
  const liste = administrateurs(); if (!liste.length) return res.status(500).json({ erreur: 'config' });
  const b = req.body || {}, fourni = empreinte(b.code || '');
  const a = liste.find((x) => crypto.timingSafeEqual(fourni, empreinte(x.code)));
  if (!a) { await new Promise((ok) => setTimeout(ok, 800)); return res.status(401).json({ erreur: 'code' }); }
  if (!a.fondateur) return res.status(403).json({ erreur: 'fondateur' });
  try {
    const act = b.action;
    if (act === 'liste') {
      const plat = (await redis(['HGETALL', 'dcs:rv:comptes'])) || [], soldes = (await redis(['HGETALL', 'dcs:rv:solde'])) || [];
      const S = {}; for (let i = 0; i + 1 < soldes.length; i += 2) S[soldes[i]] = Number(soldes[i + 1]) || 0;
      const out = [];
      for (let i = 0; i + 1 < plat.length; i += 2) {
        const c = lireJson(plat[i + 1]); if (!c) continue;
        const st = (await redis(['HGETALL', 'dcs:rv:stat:' + c.id])) || []; const o = {}; for (let k = 0; k + 1 < st.length; k += 2) o[st[k]] = Number(st[k + 1]) || 0;
        out.push({ id: c.id, nom: c.nom, whatsapp: c.whatsapp, date: c.date, pct: pctPerso(c), code: !!c.codeH, bloque: suspendu(c), jusqu: suspendu(c) ? (c.jusqu || null) : null, prefixe: c.prefixe, solde: S[c.id] || 0, livrees: o.n || 0, depense: o.depense || 0, marge: o.marge || 0 });
      }
      out.sort((x, y) => (y.date > x.date ? 1 : -1));
      let kb = null; try { const k = await kora('/balance', { ms: 12000 }); kb = k.s === 200 ? k.d.balance : null; } catch (e) { /* ignoré */ }
      const PZ = await etatPause();
      return res.status(200).json({ comptes: out, pct: await pourcentage(), frais: await fraisPct(), kora: kb, jeko: jekoPret(), pause: PZ.pause, pause_msg: (await redis(['HGET', 'dcs:rv:cfg', 'pausemsg'])) || '' });
    }
    if (act === 'new_key') { // le revendeur a perdu sa clé ET son code : nouvelle clé (affichée une seule fois) + ancien code et connexions supprimés
      const id = String(b.id || ''); const cle = await nouvelleCle(id);
      if (!cle) return res.status(404).json({ erreur: 'introuvable' });
      await retirerCode(id); return res.status(200).json({ ok: true, api_key: cle });
    }
    if (act === 'reset_code') { const id = String(b.id || ''); if (!lireJson(await redis(['HGET', 'dcs:rv:comptes', id]))) return res.status(404).json({ erreur: 'introuvable' }); await retirerCode(id); return res.status(200).json({ ok: true }); }
    if (act === 'credit') {
      const id = String(b.id || ''), m = Number(b.montant);
      if (!lireJson(await redis(['HGET', 'dcs:rv:comptes', id])) || !Number.isInteger(m) || m < 100 || m > 5000000) return res.status(400).json({ erreur: 'donnees' });
      const nouveau = await redis(['HINCRBY', 'dcs:rv:solde', id, String(m)]);
      await redis(['LPUSH', 'dcs:rv:log', JSON.stringify({ ts: new Date().toISOString(), admin: a.nom, id, montant: m, note: String(b.note || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 80) })]); await redis(['LTRIM', 'dcs:rv:log', '0', '299']);
      return res.status(200).json({ ok: true, solde: Number(nouveau) });
    }
    if (act === 'bloquer') {
      const id = String(b.id || ''), c = lireJson(await redis(['HGET', 'dcs:rv:comptes', id])); if (!c) return res.status(400).json({ erreur: 'donnees' });
      c.bloque = !!b.bloque; const j = Number(b.jours);
      if (c.bloque && Number.isFinite(j) && j > 0 && j <= 365) c.jusqu = new Date(Date.now() + j * 86400000).toISOString(); else delete c.jusqu;
      await redis(['HSET', 'dcs:rv:comptes', id, JSON.stringify(c)]); return res.status(200).json({ ok: true, bloque: c.bloque, jusqu: c.jusqu || null });
    }
    if (act === 'pct_revendeur') {
      const id = String(b.id || ''), c = lireJson(await redis(['HGET', 'dcs:rv:comptes', id])); if (!c) return res.status(400).json({ erreur: 'donnees' });
      if (b.pct === null || b.pct === '' || b.pct === undefined) delete c.pct; // retour à la marge globale
      else { const v = Number(b.pct); if (!Number.isFinite(v) || v < 0 || v > 200) return res.status(400).json({ erreur: 'donnees' }); c.pct = Math.round(v * 100) / 100; }
      await redis(['HSET', 'dcs:rv:comptes', id, JSON.stringify(c)]);
      return res.status(200).json({ ok: true, pct: pctPerso(c), effectif: await pctDe(c) });
    }
    if (act === 'supprimer') { const r = await supprimerCompte(String(b.id || ''), b.forcer === true); return res.status(r.http).json(r.body); }
    if (act === 'pause') {
      const on = b.on === true; const m = String(b.message || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
      await redis(['HSET', 'dcs:rv:cfg', 'pause', on ? '1' : '0']); await redis(['HSET', 'dcs:rv:cfg', 'pausemsg', m]);
      return res.status(200).json({ ok: true, pause: on, message: m || PAUSE_MSG });
    }
    if (act === 'frais') {
      const v = Number(b.frais); if (!Number.isFinite(v) || v < 0 || v > 30) return res.status(400).json({ erreur: 'donnees' });
      await redis(['HSET', 'dcs:rv:cfg', 'frais', String(v)]); return res.status(200).json({ ok: true, frais: v });
    }
    if (act === 'retraits') {
      const ids = (await redis(['LRANGE', 'dcs:rv:retall', '0', '59'])) || [], out = [];
      for (const id of ids) { const x = lireJson(await redis(['HGET', 'dcs:rv:ret', id])); if (x) out.push(x); }
      return res.status(200).json({ retraits: out });
    }
    if (act === 'retrait_supprimer' || act === 'retrait_supprimer_tout') { // vide l'historique : seulement les retraits déjà payés ou refusés
      const ids = act === 'retrait_supprimer' ? [String(b.id || '')] : ((await redis(['LRANGE', 'dcs:rv:retall', '0', '199'])) || []);
      let n = 0;
      for (const id of ids) {
        const x = lireJson(await redis(['HGET', 'dcs:rv:ret', id])); if (!x || x.statut === 'attente') continue;
        await redis(['HDEL', 'dcs:rv:ret', id]); await redis(['LREM', 'dcs:rv:retall', '0', id]); if (x.rid) await redis(['LREM', 'dcs:rv:retl:' + x.rid, '0', id]); n++;
      }
      return res.status(200).json({ ok: true, n });
    }
    if (act === 'retrait_payer' || act === 'retrait_refuser') { const r = await traiterRetrait(String(b.id || ''), act === 'retrait_payer', b.note); return res.status(r.http).json(r.body); }
    if (act === 'pct') {
      const v = Number(b.pct); if (!Number.isFinite(v) || v < 0 || v > 200) return res.status(400).json({ erreur: 'donnees' });
      await redis(['HSET', 'dcs:rv:cfg', 'pct', String(v)]); resetCache(); return res.status(200).json({ ok: true, pct: v });
    }
    if (act === 'detail') {
      const id = String(b.id || ''), c = lireJson(await redis(['HGET', 'dcs:rv:comptes', id])); if (!c) return res.status(400).json({ erreur: 'donnees' });
      const logs = ((await redis(['LRANGE', 'dcs:rv:log', '0', '299'])) || []).map(lireJson).filter((x) => x && x.id === id).slice(0, 15);
      return res.status(200).json({ commandes: await historique({ id }, 30), credits: logs, solde: await solde(id) });
    }
    return res.status(400).json({ erreur: 'action' });
  } catch (e) { console.error('RV admin : ' + e.message); return res.status(200).json({ erreur: 'indisponible' }); }
}

// Jèko prévient « paiement fait » : on ne fait JAMAIS confiance au message, on revérifie auprès de Jèko puis on crédite une seule fois.
async function hook(req, res) {
  try {
    const b = req.body || {}, d = b.data || b;
    let ref = d.reference || b.reference || null;
    if (!ref && (d.id || b.id)) ref = await redis(['HGET', 'dcs:rv:jekoid', String(d.id || b.id)]);
    if (ref && /^DCSR-[a-f0-9]{8}-[a-z0-9]+$/.test(String(ref))) await verifierRecharge(String(ref));
  } catch (e) { console.error('RV hook : ' + e.message); }
  return res.status(200).json({ ok: true });
}

module.exports = { definirCode, connexionCode, compteAuth, retirerCode, pctDe, pctPerso, demanderRetrait, traiterRetrait, supprimerCompte, retraitsDe, fraisPct, calculFrais, suspendu, v1, admin, hook, kora, produits, publicProduit, pourcentage, prixRevendeur, compteParCle, solde, inscrire, nouvelleCle, limite, commander, commande, parReference, historique, verifierJoueur, creerRecharge, verifierRecharge, recharges, jekoPret, erreur, sha, lireJson, MOYENS };
