/* LO SHOP : écran « Le site est en pause » plein écran (fournisseur en pause ou pause manuelle du fondateur).
   Le client le voit dès qu'il arrive, avant de perdre du temps à saisir son ID. Il se referme tout seul quand tout reprend. */
(function(){
  if (window.__loPause) return; window.__loPause = 1;
  var WA = "https://wa.me/2250544530596?text=" + encodeURIComponent("Bonjour LO SHOP, quand les recharges reprennent-elles ?");
  var CANAL = "https://whatsapp.com/channel/0029VbAGXVcFCCobjh3EA10N";
  var box = null, vu = false;
  var css = '#loPause{position:fixed;inset:0;z-index:2147483000;overflow-y:auto;-webkit-overflow-scrolling:touch;background:radial-gradient(120% 70% at 50% 0%,#1a2350 0%,#0b1020 45%,#05070d 100%);color:#fff;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:none}'
  + '#loPause.on{display:block}#loPause .lp{max-width:460px;margin:0 auto;padding:26px 20px 40px;text-align:center}'
  + '#loPause .lg{display:block;margin:6px auto 0;width:88px;height:88px;border-radius:24px;box-shadow:0 10px 36px #000a,0 0 0 1px #ffffff1c}'
  + '#loPause .nm{margin:10px 0 0;font-weight:900;letter-spacing:.06em;font-size:20px}#loPause .nm span{color:#FFC400}'
  + '#loPause .bd{display:inline-flex;align-items:center;gap:9px;margin:24px 0 0;padding:10px 18px;border-radius:99px;border:1px solid #4b57c9;background:#151d4a;color:#aab3ff;font-weight:800;font-size:13px;letter-spacing:.1em}'
  + '#loPause .bd i{width:10px;height:10px;border-radius:50%;background:#7b86ff;box-shadow:0 0 0 0 #7b86ff;animation:lpP 1.6s infinite}@keyframes lpP{70%{box-shadow:0 0 0 10px #7b86ff00}100%{box-shadow:0 0 0 0 #7b86ff00}}'
  + '#loPause h1{margin:16px 0 0;font-size:30px;line-height:1.15;font-weight:900}#loPause h1 b{background:linear-gradient(90deg,#9aa4ff,#6aa8ff);-webkit-background-clip:text;background-clip:text;color:transparent}'
  + '#loPause .tx{margin:14px 0 0;color:#aeb7cf;font-size:16px;line-height:1.55}#loPause .tx b{color:#fff}'
  + '#loPause .cd{margin:12px 0 0;padding:15px 16px;border-radius:18px;border:1px solid #2b3568;background:#0f1733cc;text-align:left;font-size:15.5px;line-height:1.5}'
  + '#loPause a.bt{display:flex;align-items:center;justify-content:center;gap:10px;margin:14px 0 0;padding:16px;border-radius:16px;text-decoration:none;font-weight:900;font-size:16px;color:#05200f;background:#25D366}'
  + '#loPause a.b2{background:#10172f;color:#fff;border:1px solid #2b3568;font-weight:800;font-size:15px}'
  + '#loPause .ft{margin:18px 0 0;color:#7e89aa;font-size:13px}';
  function monter(){
    if (box) return box;
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    box = document.createElement("div"); box.id = "loPause"; box.setAttribute("role", "alertdialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Le site est en pause");
    box.innerHTML = '<div class="lp"><img class="lg" src="/logo-96.png" width="88" height="88" alt="LO SHOP">'
      + '<div class="nm">LO <span>SHOP</span></div>'
      + '<div class="bd"><i></i>PAUSE TEMPORAIRE</div>'
      + '<h1>Le site fait <b>une courte pause</b></h1>'
      + '<p class="tx">Nous réapprovisionnons nos stocks. Pendant ce temps, les recharges sont suspendues : <b>nous préférons ne pas encaisser l’argent des clients</b> tant que nous ne pouvons pas livrer.</p>'
      + '<div class="cd">✅ <b>Déjà payé ?</b> Ta commande sera livrée, rien n’est perdu.</div>'
      + '<div class="cd">🚀 <b>Retour dans quelques heures.</b> Cette page se rouvre toute seule dès que c’est prêt.</div>'
      + '<a class="bt" href="' + WA + '" target="_blank" rel="noopener">💬 Écrire au support</a>'
      + '<a class="bt b2" href="' + CANAL + '" target="_blank" rel="noopener">📣 Rejoindre la communauté WhatsApp</a>'
      + '<p class="ft">Merci de ta patience 💛</p></div>';
    document.body.appendChild(box); return box;
  }
  function montrer(){ monter().classList.add("on"); document.documentElement.style.overflow = "hidden"; vu = true; }
  function cacher(){ if (box) box.classList.remove("on"); document.documentElement.style.overflow = ""; if (vu) location.reload(); }
  async function test(){
    try { var d = await (await fetch("/api/admin-commandes?f=pause", {cache:"no-store"})).json(); if (d && d.pause) montrer(); else if (vu) cacher(); } catch(e){}
  }
  window.loPause = { montrer: montrer, verifier: test };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", test); else test();
  setInterval(test, 45000);
  document.addEventListener("visibilitychange", function(){ if (!document.hidden) test(); });
})();
