// Packs combinés : le client paie UNE fois, on recharge le MÊME ID joueur morceau par morceau.
// Règles : jamais deux fois le même morceau (Kora est la source de vérité), un morceau qui échoue est recommandé automatiquement
// (nouvelle référence -r2, -r3...), et si une partie est déjà livrée on ne rembourse pas tout : on continue jusqu'au bout.
const KORA = 'https://koratopup.com/api/v1';
const { JEUX, produit, lireRef, recettesDe } = require('./_jeux.js');
const MAX_ESSAIS = 6;                 // essais par morceau (réf. -2, -2-r2, ... -2-r6)
const PERMANENT = /invalid_player|player_not_found|product_not_found|product_unavailable/i; // inutile de recommencer tout de suite
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const redisAu = () => { try { return require('./admin-commandes.js'); } catch (e) { return null; } };
const stock = async (cmd) => { const m = redisAu(); if (!m || !m.stockage || !m.stockage()) return null; try { return await m.redis(cmd); } catch (e) { return null; } };

const entetes = () => ({ 'X-API-Key': process.env.KORA_API_KEY, 'Content-Type': 'application/json' });
async function commandeKora(ref) { // renvoie l'objet commande Kora ou null s'il n'existe pas
  const r = await fetch(KORA + '/orders?reference=' + encodeURIComponent(ref), { headers: entetes(), signal: AbortSignal.timeout(15000) });
  if (r.status === 404) return null;
  const d = await r.json().catch(() => ({}));
  return d.order || (Array.isArray(d.orders) ? d.orders[0] : null) || null;
}
const refEssai = (base, partie, essai) => base + '-' + partie + (essai > 1 ? '-r' + essai : '');

// Etat d'un morceau (2, 3...) d'après Kora : { etat:'livre'|'cours'|'a_faire'|'abandon', essai }
async function etatPartie(base, partie) {
  for (let e = 1; e <= MAX_ESSAIS; e++) {
    const o = await commandeKora(refEssai(base, partie, e));
    if (!o) return { etat: 'a_faire', essai: e };                       // jamais envoyé à ce numéro d'essai
    if (o.status === 'delivered') return { etat: 'livre', essai: e };    // déjà livré : on n'y touche plus
    if (o.status !== 'failed') return { etat: 'cours', essai: e };       // en cours chez Kora : on attend
  }
  return { etat: 'abandon', essai: MAX_ESSAIS };                         // 6 échecs : à traiter à la main
}

// Envoie UN morceau (essai donné). Renvoie 'livre' | 'cours' | 'attente' (erreur passagère) | 'abandon'
async function envoyer(base, partie, essai, jeu, pack, uid, liste) {
  const recette = recettesDe(jeu)[pack] || [pack], nb = recette[partie - 1];
  let art = null;
  if (jeu === 'freefire') art = (liste || []).find((p) => p.game === 'Free Fire' && !/free\s*fire\s*europe/i.test(p.game + ' ' + p.name) && String(p.name).replace(/\D/g, '') === String(nb));
  else art = produit(liste, JEUX[jeu], nb);
  if (!art) { console.error('À TRAITER À LA MAIN : article Kora ' + nb + ' introuvable (' + base + ', UID ' + uid + ')'); return 'attente'; }
  const r = await fetch(KORA + '/orders', { method: 'POST', headers: entetes(), signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ product_id: art.id, player_id: uid, reference: refEssai(base, partie, essai) }) }).then((x) => x.json()).catch((e) => ({ error: { code: 'reseau', message: e.message } }));
  if (r.error) {
    console.error('COMBINÉ : morceau ' + partie + ' (' + nb + ') non envoyé, essai ' + essai + ' (' + (r.error.code || '?') + ') ' + base + ', UID ' + uid);
    return PERMANENT.test(String(r.error.code)) ? 'abandon' : 'attente';
  }
  console.log('KORA ' + (r.order && r.order.status) + ' : morceau ' + partie + ' (' + nb + '), ' + base + ', UID ' + uid);
  return r.order && r.order.status === 'delivered' ? 'livre' : 'cours';
}

// Livre tous les morceaux restants d'une commande payée, un par un, en recommençant ce qui a échoué.
// opts.essais = nombre de passages dans cet appel (3 par défaut), opts.pause = ms entre deux passages.
async function livrerReste(base, uid, opts = {}) {
  const ref = lireRef(base); if (!ref) return { fini: true };
  const recette = recettesDe(ref.jeu)[ref.pack] || [ref.pack];
  if (recette.length < 2 || !uid) return { fini: true };
  const verrou = await stock(['SET', 'dcs:cb:lock:' + base, '1', 'NX', 'EX', '40']);
  const aVerrou = verrou === 'OK' || verrou === null; // pas de stockage : on continue sans verrou (Kora refuse déjà les doublons de référence)
  if (!aVerrou) return { fini: false, occupe: true };
  try {
    let liste = null;
    for (let passe = 0; passe < (opts.essais || 3); passe++) {
      let toutFini = true, attente = false;
      for (let partie = 2; partie <= recette.length; partie++) {
        const s = await etatPartie(base, partie);
        if (s.etat === 'livre') continue;
        if (s.etat === 'cours') { toutFini = false; break; }                                  // on attend la fin de ce morceau avant le suivant
        if (s.etat === 'abandon') { console.error('À TRAITER À LA MAIN : morceau ' + partie + ' échoué ' + MAX_ESSAIS + ' fois (' + base + ', UID ' + uid + '). NE PAS rembourser tout : le reste est déjà livré.'); await stock(['SADD', 'dcs:cb:alerte', base]); return { fini: false, abandon: true }; }
        if (!liste) { const rl = await fetch(KORA + '/products', { headers: entetes(), signal: AbortSignal.timeout(20000) }).then((x) => x.json()).catch(() => ({})); liste = rl.products || []; }
        const e = await envoyer(base, partie, s.essai, ref.jeu, ref.pack, uid, liste);
        if (e === 'abandon') { await stock(['SADD', 'dcs:cb:alerte', base]); return { fini: false, abandon: true }; }
        if (e === 'attente') attente = true;
        if (e !== 'livre') { toutFini = false; break; }                 // un seul morceau à la fois : on passe au suivant seulement quand celui-ci est livré
      }
      if (toutFini) { await stock(['SREM', 'dcs:cb:pend', base]); await stock(['SREM', 'dcs:cb:alerte', base]); return { fini: true }; }
      await stock(['SADD', 'dcs:cb:pend', base]);
      await stock(['SET', 'dcs:cb:uid:' + base, uid, 'EX', String(30 * 86400)]);
      if (passe + 1 < (opts.essais || 3)) await dormir(opts.pause == null ? 3500 : opts.pause);
      if (!attente && passe + 1 >= (opts.essais || 3)) break;
    }
    return { fini: false };
  } finally { await stock(['DEL', 'dcs:cb:lock:' + base]); }
}

// Balayage (cron quotidien) : reprend toutes les commandes combinées restées à moitié
async function balayage() {
  const m = redisAu(); if (!m || !m.stockage || !m.stockage()) return { n: 0 };
  const bases = (await m.redis(['SMEMBERS', 'dcs:cb:pend'])) || [];
  let n = 0;
  for (const base of bases.slice(0, 20)) {
    const uid = await m.redis(['GET', 'dcs:cb:uid:' + base]);
    const r = await livrerReste(base, uid, { essais: 1 });
    if (r.fini) n++;
  }
  return { n, restant: bases.length - n };
}

// Pour la page de suivi : « livre » seulement si TOUS les morceaux sont livrés (jamais « échec » tant qu'une partie est déjà livrée)
async function statutGlobal(o) {
  const ref = lireRef(o.reference); if (!ref) return null;
  let status = o.status;
  const recette = recettesDe(ref.jeu)[ref.pack] || [ref.pack];
  if (status === 'delivered' && recette.length > 1) {
    let manque = false;
    for (let p = 2; p <= recette.length; p++) { const s = await etatPartie(ref.base, p); if (s.etat !== 'livre') manque = true; }
    if (manque) { status = 'processing'; await Promise.race([livrerReste(ref.base, o.player_id, { essais: 1, pause: 0 }).catch(() => {}), dormir(9000)]); }
  }
  return { ref, status };
}
// « Pseudo vient de recharger 985 UC » : une seule fois par commande livrée (verrou NX), tous jeux confondus.
async function noterLivraison(ref, pseudo) {
  try {
    const p = String(pseudo || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
    if (!ref || !p) return false;
    const ok = await stock(['SET', 'dcs:feedv:' + ref.base, '1', 'NX', 'EX', '604800']);
    if (!ok) return false;
    await stock(['LPUSH', 'dcs:feed', JSON.stringify({ id: 'l' + ref.base.slice(-10), pseudo: p, ts: Date.now(), pack: ref.pack, jeu: ref.jeu })]);
    await stock(['LTRIM', 'dcs:feed', '0', '29']);
    return true;
  } catch (e) { return false; }
}
module.exports = { noterLivraison, livrerReste, balayage, statutGlobal, etatPartie, refEssai, commandeKora, MAX_ESSAIS };
