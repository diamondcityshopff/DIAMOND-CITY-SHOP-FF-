// Moteur « DCS ONLINE Connect » : comptes revendeurs prépayés, commandes (livrées par Kora sur TON solde Kora), recharge par Jèko.
// Fichier interne (le « _ » le rend invisible depuis internet). Redis : mêmes variables que le reste du site.
// Variables Vercel : KORA_API_KEY (déjà là) · JEKO_API_KEY, JEKO_API_KEY_ID, JEKO_STORE_ID · JEKO_WEBHOOK_SECRET (facultatif) · RV_PCT (facultatif, marge en %, défaut 4) · RV_JEUX (facultatif, défaut « free fire »)
const crypto = require('crypto');
const { redis } = require('./admin-commandes.js');

const KORA = 'https://koratopup.com/api/v1';
const JEKO = 'https://api.jeko.africa/partner_api';
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const alea = (n) => crypto.randomBytes(n).toString('hex');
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
const prixRevendeur = (cout, pct) => Math.ceil((cout * (1 + pct / 100)) / 10) * 10;
let cacheProduits = { t: 0, l: [] };
async function produits() {
  if (Date.now() - cacheProduits.t < 60000 && cacheProduits.l.length) return cacheProduits.l;
  const { s, d } = await kora('/products');
  if (s !== 200 || !Array.isArray(d.products)) throw new Error('produits ' + s);
  const jeux = new RegExp(process.env.RV_JEUX || 'free\\s*fire', 'i');
  const ouvert = Date.now() >= EUROPE_OUVERTURE();
  const pct = await pourcentage();
  const l = d.products.filter((p) => jeux.test(p.game || '') && (ouvert || !EUROPE.test([p.game, p.name].join(' ')))).map((p) => ({
    id: 'p_' + sha(p.id).slice(0, 12), kora_id: p.id, game: p.game, name: p.name, cout: p.price, price: prixRevendeur(p.price, pct), currency: 'XOF',
  }));
  cacheProduits = { t: Date.now(), l };
  return l;
}
const publicProduit = (p) => ({ id: p.id, game: p.game, name: p.name, price: p.price, currency: p.currency });

// ---------- Comptes ----------
async function compteParCle(cle) {
  if (!/^dcs_live_[a-f0-9]{32}$/.test(String(cle || ''))) return null;
  const id = await redis(['HGET', 'dcs:rv:index', sha(cle)]);
  if (!id) return null;
  return lireJson(await redis(['HGET', 'dcs:rv:comptes', id]));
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
  if (compte.bloque) return erreur(403, 'account_suspended', 'Compte suspendu, contacte le support.');
  const liste = await produits();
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
  if (compte.bloque) return erreur(403, 'account_suspended', 'Compte suspendu.');
  if (!Number.isInteger(montant) || montant < 1000 || montant > 500000) return erreur(400, 'invalid_request', 'Montant : entre 1 000 et 500 000 F.');
  if (!MOYENS.includes(moyen)) return erreur(400, 'invalid_request', 'Moyen de paiement invalide.');
  const ref = 'DCSR-' + compte.id + '-' + Date.now().toString(36);
  const rec = { reference: ref, rid: compte.id, montant, moyen, statut: 'attente', date: new Date().toISOString() };
  const r = await fetch(JEKO + '/payment_requests', { method: 'POST', headers: jekoEnTetes(), signal: AbortSignal.timeout(20000), body: JSON.stringify({
    storeId: process.env.JEKO_STORE_ID, amountCents: montant * 100, currency: 'XOF', reference: ref,
    paymentDetails: { type: 'redirect', data: { paymentMethod: moyen, successUrl: origine + '/revendeur.html?rech=' + ref, errorUrl: origine + '/revendeur.html?rech=' + ref + '&echec=1' } },
  }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.redirectUrl) { console.error('JEKO : création refusée ' + r.status + ' ' + JSON.stringify(d).slice(0, 300)); return erreur(502, 'payment_unavailable', 'Le paiement est momentanément indisponible, réessaie dans un instant.'); }
  rec.jekoId = d.id; await redis(['HSET', 'dcs:rv:rech', ref, JSON.stringify(rec)]); await redis(['HSET', 'dcs:rv:jekoid', String(d.id), ref]);
  await redis(['LPUSH', 'dcs:rv:rh:' + compte.id, ref]); await redis(['LTRIM', 'dcs:rv:rh:' + compte.id, '0', '49']);
  return { http: 201, body: { reference: ref, payment_url: d.redirectUrl, amount: montant } };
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
  for (const ref of refs) { const r = await verifierRecharge(ref); if (r) out.push({ reference: r.reference, montant: r.montant, moyen: r.moyen, statut: r.statut, date: r.date }); }
  return out;
}


// ================= Routes =================
const clef = (req) => { const h = req.headers || {}; const a = String(h['x-api-key'] || '').trim(); if (a) return a; const m = /^Bearer\s+(\S+)/i.exec(String(h.authorization || '')); return m ? m[1] : ''; };
const ipDe = (req) => String((req.headers || {})['x-forwarded-for'] || '').split(',')[0].trim() || 'inconnue';
const envoyer = (res, r) => res.status(r.http).json(r.body);

// Public : /api/admin-commandes?f=v1&r=<route>   (en-tête X-API-Key)
async function v1(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const r = String((req.query || {}).r || ''), q = req.query || {}, b = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    if (r === 'signup') { if (req.method !== 'POST') return res.status(405).end(); return envoyer(res, await inscrire({ nom: b.nom, whatsapp: b.whatsapp, ip: ipDe(req) })); }
    const compte = await compteParCle(clef(req));
    if (!compte) { await new Promise((ok) => setTimeout(ok, 400)); return envoyer(res, erreur(401, 'invalid_api_key', 'Clé API invalide ou absente (en-tête X-API-Key).')); }
    if (await limite(compte.id)) return envoyer(res, erreur(429, 'rate_limited', 'Trop d’appels : 120 par minute maximum.'));
    const GET = req.method === 'GET', POST = req.method === 'POST';
    if (r === 'balance' && GET) return res.status(200).json({ balance: await solde(compte.id), currency: 'XOF' });
    if (r === 'products' && GET) return res.status(200).json({ products: (await produits()).map(publicProduit) });
    if (r === 'check-player' && POST) return envoyer(res, await verifierJoueur(b.player_id, b.product_id));
    if (r === 'account' && GET) {
      const st = (await redis(['HGETALL', 'dcs:rv:stat:' + compte.id])) || []; const o = {}; for (let i = 0; i + 1 < st.length; i += 2) o[st[i]] = Number(st[i + 1]) || 0;
      return res.status(200).json({ id: compte.id, name: compte.nom, key_prefix: compte.prefixe, suspended: !!compte.bloque, balance: await solde(compte.id), currency: 'XOF', delivered_orders: o.n || 0, total_spent: o.depense || 0, topup_enabled: jekoPret() });
    }
    if (r === 'rotate-key' && POST) { const cle = await nouvelleCle(compte.id); return res.status(200).json({ api_key: cle, message: 'Ancienne clé désactivée. Garde celle-ci : elle ne sera plus affichée.' }); }
    if (r === 'orders') {
      if (POST) {
        if (b.test === true) {
          const p = (await produits()).find((x) => x.id === b.product_id);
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
    if (r === 'topups') {
      if (POST) return envoyer(res, await creerRecharge(compte, { montant: b.amount, moyen: b.method, origine: 'https://' + req.headers.host }));
      if (GET && q.reference) { const rec = await verifierRecharge(String(q.reference)); return rec && rec.rid === compte.id ? res.status(200).json({ topup: { reference: rec.reference, amount: rec.montant, method: rec.moyen, status: rec.statut === 'credite' ? 'credited' : rec.statut === 'echec' ? 'failed' : 'pending' }, balance: await solde(compte.id) }) : envoyer(res, erreur(404, 'not_found', 'Recharge introuvable.')); }
      if (GET) return res.status(200).json({ topups: (await recharges(compte)).map((x) => ({ reference: x.reference, amount: x.montant, method: x.moyen, status: x.statut === 'credite' ? 'credited' : x.statut === 'echec' ? 'failed' : 'pending', date: x.date })) });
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
        out.push({ id: c.id, nom: c.nom, whatsapp: c.whatsapp, date: c.date, bloque: !!c.bloque, prefixe: c.prefixe, solde: S[c.id] || 0, livrees: o.n || 0, depense: o.depense || 0, marge: o.marge || 0 });
      }
      out.sort((x, y) => (y.date > x.date ? 1 : -1));
      let kb = null; try { const k = await kora('/balance', { ms: 12000 }); kb = k.s === 200 ? k.d.balance : null; } catch (e) { /* ignoré */ }
      return res.status(200).json({ comptes: out, pct: await pourcentage(), kora: kb, jeko: jekoPret() });
    }
    if (act === 'credit') {
      const id = String(b.id || ''), m = Number(b.montant);
      if (!lireJson(await redis(['HGET', 'dcs:rv:comptes', id])) || !Number.isInteger(m) || m < 100 || m > 5000000) return res.status(400).json({ erreur: 'donnees' });
      const nouveau = await redis(['HINCRBY', 'dcs:rv:solde', id, String(m)]);
      await redis(['LPUSH', 'dcs:rv:log', JSON.stringify({ ts: new Date().toISOString(), admin: a.nom, id, montant: m, note: String(b.note || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 80) })]); await redis(['LTRIM', 'dcs:rv:log', '0', '299']);
      return res.status(200).json({ ok: true, solde: Number(nouveau) });
    }
    if (act === 'bloquer') {
      const id = String(b.id || ''), c = lireJson(await redis(['HGET', 'dcs:rv:comptes', id])); if (!c) return res.status(400).json({ erreur: 'donnees' });
      c.bloque = !!b.bloque; await redis(['HSET', 'dcs:rv:comptes', id, JSON.stringify(c)]); return res.status(200).json({ ok: true, bloque: c.bloque });
    }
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

module.exports = { v1, admin, hook, kora, produits, publicProduit, pourcentage, prixRevendeur, compteParCle, solde, inscrire, nouvelleCle, limite, commander, commande, parReference, historique, verifierJoueur, creerRecharge, verifierRecharge, recharges, jekoPret, erreur, sha, lireJson, MOYENS };
