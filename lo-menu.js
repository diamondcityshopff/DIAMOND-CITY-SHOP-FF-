/* LO SHOP : menu (tiroir à gauche) + panneaux Nos clients fidèles, Avis, Tournoi DCS CUP, Revendeur.
   Chargé par l'accueil (index.html) et par freefire.html. Ne touche à aucun paiement. */
(function(){
  if (window.__loMenu) return; window.__loMenu = 1;
  var WA_CANAL = "https://whatsapp.com/channel/0029VbAGXVcFCCobjh3EA10N";
  var WA_NUM = "2250544530596";
  var REV_URL = "https://diamond-city-shop-ff.vercel.app/revendeur.html";

  var css = ''
  + '.lm-ov{position:fixed;inset:0;z-index:95;background:rgba(3,5,10,.78);display:none;-webkit-overflow-scrolling:touch}.lm-ov.on{display:block}'
  + '.lm-dr{position:absolute;left:0;top:0;bottom:0;width:84%;max-width:340px;background:#0F1626;border-right:1px solid #252C3F;overflow-y:auto;padding:18px 0 30px;transform:translateX(-100%);transition:transform .25s}'
  + '.lm-ov.on .lm-dr{transform:none}'
  + '.lm-top{display:flex;align-items:center;justify-content:space-between;padding:0 18px 6px}.lm-top b{font:900 18px/1 system-ui,sans-serif;letter-spacing:1px;color:#fff}'
  + '.lm-x{background:#1a2133;color:#fff;border:0;width:34px;height:34px;border-radius:50%;font-size:18px;cursor:pointer}'
  + '.lm-sec{padding:18px 20px 6px;font:800 12px/1 system-ui,sans-serif;letter-spacing:1.6px;color:#5E6A86;text-transform:uppercase}'
  + '.lm-it{display:flex;align-items:center;gap:14px;width:100%;background:none;border:0;color:#fff;text-align:left;padding:13px 20px;font:700 16.5px/1.2 system-ui,sans-serif;cursor:pointer;text-decoration:none}'
  + '.lm-it:active{background:#182038}.lm-it .e{width:26px;text-align:center;font-size:20px;flex:none}.lm-it small{margin-left:auto;font:800 10px system-ui;background:#FFC400;color:#1a1100;border-radius:99px;padding:3px 8px}'
  + '.lm-pn{position:fixed;inset:0;z-index:96;background:rgba(3,5,10,.86);display:none;align-items:flex-end;justify-content:center}.lm-pn.on{display:flex}'
  + '.lm-pb{width:100%;max-width:560px;max-height:95vh;overflow:auto;background:#0B0F1A;border:1px solid #252C3F;border-radius:22px 22px 0 0;padding:16px 16px 30px;-webkit-overflow-scrolling:touch}'
  + '.lm-ph{display:flex;align-items:center;gap:10px;margin-bottom:12px;position:sticky;top:-16px;background:#0B0F1A;padding:6px 0;z-index:2}.lm-ph b{flex:1;font:900 17px system-ui,sans-serif;color:#fff}'
  + '.lm-s{color:#A7B1C7;font:14px/1.45 system-ui,sans-serif;margin:0 0 12px}'
  + '.lm-c{background:#10141F;border:1px solid #252C3F;border-radius:18px;padding:14px;margin-bottom:12px;color:#fff;font-family:system-ui,sans-serif}.lm-c h3{margin:0 0 10px;font:800 15px system-ui}'
  + '.lm-rk{display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;margin-bottom:8px;background:#10141F;border:1px solid #252C3F;color:#fff;font-family:system-ui,sans-serif}'
  + '.lm-rk .n{flex:none;width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:900 18px system-ui;background:#1a2133}'
  + '.lm-rk .p{flex:1;min-width:0}.lm-rk .p b{display:block;font-size:15.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lm-rk .p small{color:#A7B1C7;font-size:12px}'
  + '.lm-rk .m{flex:none;font:900 15px system-ui;color:#FFC400}'
  + '.lm-rk.r1{border-color:#ffcf3a;background:linear-gradient(120deg,#3a2a02,#5b4108 50%,#3a2a02)}.lm-rk.r2{border-color:#c9d6e8;background:linear-gradient(120deg,#1d2433,#34405a 50%,#1d2433)}.lm-rk.r3{border-color:#e08a3c;background:linear-gradient(120deg,#2d1706,#54300f 50%,#2d1706)}'
  + '.lm-av{padding:13px;border-radius:16px;margin-bottom:8px;background:#10141F;border:1px solid #252C3F;color:#fff;font-family:system-ui,sans-serif}.lm-av .h{display:flex;align-items:center;gap:8px}.lm-av .h b{font-size:14.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lm-av .st{color:#FFC400;letter-spacing:1px;font-size:14px}.lm-av p{margin:6px 0 4px;font-size:14px;color:#e4e9f5}.lm-av small{color:#8f9ab3;font-size:11.5px}'
  + '.lm-sum{display:flex;align-items:center;gap:12px;background:linear-gradient(135deg,#131a2c,#0e1322);border:1px solid #252C3F;border-radius:18px;padding:14px;margin-bottom:12px;color:#fff;font-family:system-ui,sans-serif}.lm-sum .big{font:900 34px system-ui;color:#FFC400}.lm-sum small{display:block;color:#A7B1C7;font-size:12.5px}'
  + '.lm-pill{display:inline-block;font:900 11px system-ui;letter-spacing:.8px;background:#FFC400;color:#1a1100;border-radius:99px;padding:5px 11px}'
  + '.lm-po{position:relative;border-radius:18px;overflow:hidden;border:1px solid #2a3a66;margin-bottom:12px;background:#050814}.lm-po img{display:block;width:100%;height:auto}.lm-po .lm-pill{position:absolute;left:50%;transform:translateX(-50%);top:3.2%;box-shadow:0 4px 16px #000a;white-space:nowrap}'
  + '.lm-lb{position:fixed;inset:0;z-index:99;background:#000;display:none}.lm-lb.on{display:block}.lm-lbs{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch}.lm-lbs img{display:block;max-width:none;height:auto;cursor:zoom-in}.lm-lbh{position:absolute;left:0;right:0;bottom:14px;text-align:center;color:#fff;font:700 12px system-ui;text-shadow:0 1px 6px #000;pointer-events:none}'
  + '.lm-zoom{position:absolute;right:10px;bottom:10px;background:#000b;color:#fff;font:800 11px system-ui;border-radius:99px;padding:6px 11px}'
  + '.lm-pod{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.lm-pod div{border-radius:14px;padding:12px 6px;text-align:center;border:1px solid #252C3F;background:#0b0f1a}.lm-pod div:nth-child(1){border-color:#ffcf3a}.lm-pod div:nth-child(2){border-color:#c9d6e8}.lm-pod div:nth-child(3){border-color:#e08a3c}.lm-pod .e{font-size:24px}.lm-pod small{display:block;color:#A7B1C7;font-size:11.5px;margin-top:2px}.lm-pod b{display:block;font:900 19px system-ui;color:#fff}.lm-pod i{font-style:normal;font-size:11px;color:#8fd3ff;font-weight:800}'
  + '.lm-gr{display:grid;grid-template-columns:1fr 1fr;gap:8px}.lm-gr div{background:#0b0f1a;border:1px solid #252C3F;border-radius:14px;padding:11px}.lm-gr small{display:block;color:#8f9ab3;font-size:11px;text-transform:uppercase;letter-spacing:.6px}.lm-gr b{display:block;font-size:15px;margin-top:3px;color:#fff}'
  + '.lm-ul{margin:0;padding:0;list-style:none}.lm-ul li{padding:9px 0 9px 28px;position:relative;border-top:1px solid #1b2236;font-size:14px;color:#dfe5f3;line-height:1.4}.lm-ul li:first-child{border-top:0}.lm-ul li:before{content:"✔";position:absolute;left:4px;color:#2FD67B;font-weight:900}'
  + '.lm-btn{display:block;width:100%;box-sizing:border-box;text-align:center;text-decoration:none;border:0;border-radius:14px;padding:15px;font:900 15px system-ui,sans-serif;cursor:pointer;margin-top:8px}.lm-btn.g{background:#25D366;color:#04210f}.lm-btn.y{background:#FFC400;color:#1a1100}'
  + '.lm-st{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid #1b2236}.lm-st:first-of-type{border-top:0}.lm-st .n{flex:none;width:30px;height:30px;border-radius:50%;background:#FFC400;color:#1a1100;font:900 15px system-ui;display:flex;align-items:center;justify-content:center}.lm-st b{display:block;font-size:14.5px;color:#fff}.lm-st small{color:#A7B1C7;font-size:12.5px}'
  + '.lm-pts{flex:none;display:inline-flex;align-items:center;gap:6px;margin-left:8px;border:1px solid #5a4410;background:linear-gradient(180deg,#2a2108,#1a1405);color:#FFC400;border-radius:99px;padding:5px 11px 5px 5px;font:900 13px/1 system-ui,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent}.lm-pts.on{border-color:#FFC400;box-shadow:0 0 12px #ffc40033}.lm-pts svg{display:block;flex:none}'
  + '.lm-hero{text-align:center;padding:22px 14px 18px;border-radius:20px;border:1px solid #5a4410;background:radial-gradient(circle at 50% 0,#4a3507,#14100a 70%);margin-bottom:12px;color:#fff;font-family:system-ui,sans-serif}.lm-hero svg{display:block;margin:0 auto 8px}.lm-hero h3{margin:0 0 6px;font:900 19px/1.2 system-ui}.lm-hero p{margin:0;color:#c9bf9f;font-size:13.5px;line-height:1.45}.lm-hero .big{font:900 40px/1 system-ui;color:#FFC400;margin:4px 0}'
  + '.lm-gb{display:flex;justify-content:center;min-height:44px;margin:6px 0}.lm-msg{text-align:center;font:600 13px system-ui;color:#A7B1C7;margin:6px 0 0}.lm-msg.ko{color:#ff7a7a}';
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  var el = function(t, c, x){ var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  var F = function(n){ return Number(n || 0).toLocaleString("fr-FR") + " F"; };
  var ETOILES = function(n){ n = Math.max(0, Math.min(5, Number(n) || 0)); return "★".repeat(n) + "☆".repeat(5 - n); };
  var DEPUIS = function(d){ var m = Math.max(0, Math.round((Date.now() - new Date(d)) / 60000)); return m < 60 ? "il y a " + Math.max(1, m) + " min" : m < 1440 ? "il y a " + Math.round(m / 60) + " h" : m < 2880 ? "hier" : "il y a " + Math.round(m / 1440) + " jours"; };
  var nbPack = function(n, j){ n = Number(n); return n === 9001 ? "Pass hebdo" : n === 9002 ? "Pass mensuel" : n + (j === "pubg" ? " UC" : j === "delta" ? " Coins" : " 💎"); };
  var lock = function(on){ document.body.style.overflow = on ? "hidden" : ""; };

  /* ---------- Tiroir ---------- */
  var ov = el("div", "lm-ov"); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Menu");
  var dr = el("div", "lm-dr"); ov.appendChild(dr); document.body.appendChild(ov);
  var fermerMenu = function(){ ov.classList.remove("on"); lock(false); };
  var compte = function(){
    if (window.loCompte) return window.loCompte();
    if (document.getElementById("lmCpt")) return;
    var o = document.createElement("div"); o.id = "lmCpt"; o.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:#0b0f19";
    var f = document.createElement("iframe"); f.src = "/freefire.html?compte=1#compte"; f.title = "Mon compte"; f.style.cssText = "border:0;width:100%;height:100%;display:block;background:#0b0f19";
    var fer = function(){ o.remove(); window.removeEventListener("message", ms); document.body.style.overflow = ""; if (window.loPts) window.loPts.rafraichir(); };
    var ms = function(e){ if (e.origin === location.origin && e.data === "lo-close-compte") fer(); };
    window.addEventListener("message", ms); o.appendChild(f); document.body.appendChild(o); document.body.style.overflow = "hidden";
  };
  var MENU = [
    ["Boutique", [
      ["🏠", "Accueil", function(){ location.href = "/"; }],
      ["🎮", "Recharge de jeu", function(){ location.href = "/#jeux"; }],
      ["💎", "Pass abonnement", function(){ if (location.pathname.indexOf("freefire") >= 0 && window.setRegion){ window.setRegion("af"); setTimeout(function(){ if (window.goStep) window.goStep(2); }, 250); } else location.href = "/freefire.html#abos"; }]
    ]],
    ["Mon compte", [
      ["🧾", "Mes achats", compte],
      ["🤝", "Parrainage", compte]
    ]],
    ["Communauté", [
      ["⭐", "Nos clients fidèles", function(){ window.dcsTop(); }],
      ["💬", "Avis clients", function(){ window.dcsAvis(); }],
      ["🏆", "Tournoi DCS CUP", function(){ window.dcsTournoi(); }, "À VENIR"],
      ["📢", "Communauté WhatsApp", function(){ window.open(WA_CANAL, "_blank", "noopener"); }]
    ]],
    ["Pro", [
      ["🔌", "Revendeur (API SERVICE)", function(){ window.dcsRevendeur(); }],
      ["🎧", "Support WhatsApp", function(){ window.open("https://wa.me/" + WA_NUM + "?text=" + encodeURIComponent("Bonjour LO SHOP, j'ai besoin d'aide."), "_blank", "noopener"); }]
    ]]
  ];
  var top = el("div", "lm-top"); var lg = el("b"); var li = document.createElement("img"); li.src = "/logo-96.png"; li.alt = ""; li.width = 34; li.height = 34; li.style.cssText = "vertical-align:middle;margin-right:8px"; lg.append(li, document.createTextNode("LO SHOP")); top.appendChild(lg);
  var x = el("button", "lm-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Fermer"); x.onclick = fermerMenu; top.appendChild(x); dr.appendChild(top);
  MENU.forEach(function(s){
    dr.appendChild(el("div", "lm-sec", s[0]));
    s[1].forEach(function(i){
      var b = el("button", "lm-it"); b.type = "button";
      b.appendChild(el("span", "e", i[0])); b.appendChild(el("span", "", i[1])); if (i[3]) b.appendChild(el("small", "", i[3]));
      b.onclick = function(){ fermerMenu(); setTimeout(i[2], 60); };
      dr.appendChild(b);
    });
  });
  ov.addEventListener("click", function(e){ if (e.target === ov) fermerMenu(); });
  window.loMenu = function(){ ov.classList.add("on"); lock(true); };

  /* ---------- Panneau générique ---------- */
  var pn = el("div", "lm-pn"); pn.setAttribute("role", "dialog"); pn.setAttribute("aria-modal", "true");
  var pb = el("div", "lm-pb"); pn.appendChild(pb); document.body.appendChild(pn);
  var jeton = 0;
  var fermerPn = function(){ pn.classList.remove("on"); lock(false); jeton++; };
  pn.addEventListener("click", function(e){ if (e.target === pn) fermerPn(); });
  document.addEventListener("keydown", function(e){ if (e.key === "Escape"){ fermerPn(); fermerMenu(); } });
  function ouvrirPn(titre){
    pb.textContent = ""; var h = el("div", "lm-ph"); h.appendChild(el("b", "", titre));
    var c = el("button", "lm-x", "×"); c.type = "button"; c.setAttribute("aria-label", "Fermer"); c.onclick = fermerPn; h.appendChild(c); pb.appendChild(h);
    pn.classList.add("on"); lock(true); pb.scrollTop = 0; return ++jeton;
  }


  /* Affiche en plein écran (touche pour passer en très grand, puis fais défiler) */
  var lbx = el("div", "lm-lb"); var lbs = el("div", "lm-lbs"), lbi = document.createElement("img"); lbi.alt = "Affiche DCS CUP"; lbs.appendChild(lbi);
  var lbc = el("button", "lm-x", "×"); lbc.type = "button"; lbc.setAttribute("aria-label", "Fermer l'affiche"); lbc.style.cssText = "position:absolute;right:12px;top:12px;z-index:3;background:#000b;width:42px;height:42px";
  var lbh = el("div", "lm-lbh", "Touche l'affiche pour zoomer"); lbx.append(lbs, lbc, lbh); document.body.appendChild(lbx);
  var lbPn = false;
  function lightbox(src){ lbi.src = src; lbi.style.width = "100%"; lbs.scrollTo(0, 0); lbx.classList.add("on"); }
  lbi.onclick = function(){ var z = lbi.style.width !== "100%"; lbi.style.width = z ? "100%" : "230%"; if (!z) { lbs.scrollLeft = (lbs.scrollWidth - lbs.clientWidth) / 2; } };
  lbc.onclick = function(){ lbx.classList.remove("on"); };
  lbx.addEventListener("click", function(e){ if (e.target === lbx || e.target === lbs) lbx.classList.remove("on"); });

  /* ---------- Nos clients fidèles ---------- */
  window.dcsTop = async function(){
    var mine = ouvrirPn("⭐ Nos clients fidèles"); pb.appendChild(el("p", "lm-s", "Chargement…"));
    var d = null; try { d = await (await fetch("/api/top")).json(); } catch(e){}
    if (mine !== jeton) return; pb.lastChild.remove();
    if (!d || d.erreur || !d.mois){ pb.appendChild(el("p", "lm-s", "Classement indisponible pour le moment, réessaie plus tard.")); return; }
    var m = new Date(d.mois + "-15T12:00:00").toLocaleDateString("fr-FR", {month:"long", year:"numeric"});
    pb.appendChild(el("p", "lm-s", m.charAt(0).toUpperCase() + m.slice(1) + " · Les clients qui ont le plus rechargé ce mois-ci."));
    var l = d.top || [], med = ["🥇", "🥈", "🥉", "4", "5"];
    if (!l.length){ pb.appendChild(el("p", "lm-s", "Personne n'est encore dans le classement ce mois-ci : recharge et prends la 1re place !")); return; }
    l.forEach(function(t, i){
      var r = el("div", "lm-rk" + (i < 3 ? " r" + (i + 1) : "")), n = el("div", "n", med[i] || String(i + 1)), p = el("div", "p");
      p.appendChild(el("b", "", t.pseudo)); p.appendChild(el("small", "", t.nb + " recharge" + (t.nb > 1 ? "s" : "")));
      r.append(n, p, el("div", "m", F(t.depense))); pb.appendChild(r);
    });
  };

  /* ---------- Avis ---------- */
  window.dcsAvis = async function(){
    var mine = ouvrirPn("💬 Avis de nos clients"); pb.appendChild(el("p", "lm-s", "Chargement…"));
    var d = null; try { d = await (await fetch("/api/avis")).json(); } catch(e){}
    if (mine !== jeton) return; pb.lastChild.remove();
    if (!d){ pb.appendChild(el("p", "lm-s", "Avis indisponibles pour le moment, réessaie plus tard.")); return; }
    var a = d.avis || [];
    if (a.length){
      var s = el("div", "lm-sum"), t = el("div"); t.appendChild(el("b", "", ETOILES(Math.round(d.moyenne)))); t.firstChild.style.cssText = "color:#FFC400;letter-spacing:2px;font-size:16px"; t.appendChild(el("small", "", d.total + " avis · ✅ Chaque avis vient d'une recharge livrée"));
      s.append(el("div", "big", String(d.moyenne).replace(".", ",")), t); pb.appendChild(s);
    }
    if (!a.length) pb.appendChild(el("p", "lm-s", "Aucun avis pour le moment."));
    a.forEach(function(v){
      var c = el("div", "lm-av"), h = el("div", "h"); h.append(el("b", "", v.pseudo), el("span", "st", ETOILES(v.note)));
      c.appendChild(h); if (v.texte) c.appendChild(el("p", "", v.texte)); c.appendChild(el("small", "", nbPack(v.pack, v.jeu) + " · " + DEPUIS(v.date)));
      pb.appendChild(c);
    });
  };

  /* ---------- Tournoi DCS CUP ---------- */
  window.dcsTournoi = function(){
    ouvrirPn("🏆 DCS CUP · Free Fire");
    var po = el("div", "lm-po"), im = document.createElement("img"); im.src = "/dcs-cup.webp"; im.alt = "Affiche du tournoi DCS CUP Free Fire"; po.appendChild(im); po.appendChild(el("span", "lm-pill", "🔜 À VENIR")); var lz = el("span", "lm-zoom", "🔍 Touche pour agrandir"); po.appendChild(lz); po.style.cursor = "zoom-in"; po.onclick = function(){ lightbox("/dcs-cup.webp"); }; pb.appendChild(po);
    pb.appendChild(el("p", "lm-s", "Le tournoi arrive très bientôt. La date sera annoncée ici et sur notre WhatsApp."));
    var c1 = el("div", "lm-c"); c1.appendChild(el("h3", "", "🏅 Prix à gagner"));
    var pod = el("div", "lm-pod");
    [["🥇", "1er prix", "2 420"], ["🥈", "2e prix", "1 188"], ["🥉", "3e prix", "583"]].forEach(function(p){ var d = el("div"); d.append(el("span", "e", p[0]), el("small", "", p[1]), el("b", "", p[2]), el("i", "", "DIAMANTS 💎")); pod.appendChild(d); });
    c1.appendChild(pod); pb.appendChild(c1);
    var c2 = el("div", "lm-c"); c2.appendChild(el("h3", "", "ℹ️ Informations")); var gr = el("div", "lm-gr");
    [["Frais d'inscription", "1 200 F"], ["Places", "40 joueurs"], ["Mode", "Solo"], ["Serveur", "MENA"], ["Date du match", "Bientôt"], ["Sponsor", "LO SHOP"]].forEach(function(p){ var d = el("div"); d.append(el("small", "", p[0]), el("b", "", p[1])); gr.appendChild(d); });
    c2.appendChild(gr); pb.appendChild(c2);
    var c3 = el("div", "lm-c"); c3.appendChild(el("h3", "", "📜 Règles")); var ul = el("ul", "lm-ul");
    ["Tournoi en solo", "Munitions limitées", "Pas de hack / triche", "Pas d'équipe / pas d'alliance", "Tout joueur qui triche sera expulsé", "L'ID et le mot de passe seront donnés 5 minutes avant le match", "Entrée limitée, pas de remboursement", "La décision de l'organisateur est finale"].forEach(function(t){ ul.appendChild(el("li", "", t)); });
    c3.appendChild(ul); pb.appendChild(c3);
    var w = el("a", "lm-btn g", "💬 Contacter l'organisateur sur WhatsApp"); w.target = "_blank"; w.rel = "noopener";
    w.href = "https://wa.me/" + WA_NUM + "?text=" + encodeURIComponent("Bonjour, je veux des infos sur la DCS CUP Free Fire."); pb.appendChild(w);
  };

  /* ---------- Revendeur (API SERVICE) ---------- */
  window.dcsRevendeur = function(){
    ouvrirPn("🔌 Revendeur · API SERVICE");
    var c0 = el("div", "lm-c"); c0.style.cssText = "border-color:#c27a00;background:linear-gradient(135deg,#2a1a00,#10141F)";
    var h = el("h3", "", "Tu es fatigué de passer les commandes de tes clients à la main ?"); h.style.fontSize = "18px"; c0.appendChild(h);
    var p = el("p", "lm-s", "Avec DCS ONLINE, tes ventes se font toutes seules."); p.style.cssText = "color:#e8d9b5;margin:0"; c0.appendChild(p); pb.appendChild(c0);
    var c1 = el("div", "lm-c");
    [["Crée ton API en 3 secondes", "Ton espace revendeur et ta clé sont prêts tout de suite."], ["Ton client commande sur ton site", "Tu gardes tes prix, ta marque et tes clients."], ["DCS ONLINE livre automatiquement", "Les diamants arrivent sans te déranger. Zéro commande à la main."]].forEach(function(s, i){
      var r = el("div", "lm-st"), t = el("div"); t.append(el("b", "", s[0]), el("small", "", s[1])); r.append(el("span", "n", String(i + 1)), t); c1.appendChild(r);
    });
    pb.appendChild(c1);
    var b = el("a", "lm-btn y", "🚀 Postuler"); b.href = REV_URL; b.target = "_blank"; b.rel = "noopener"; pb.appendChild(b);
  };


  /* ---------- Points d'achat : compteur dans l'en-tête + tableau de connexion ---------- */
  try { var rf = (new URLSearchParams(location.search).get("ref") || "").toUpperCase(); if (/^[A-Z0-9]{6}$/.test(rf)) localStorage.setItem("lo_ref", rf); } catch(e){}
  var LS = function(k, v){ try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch(e){} return null; };
  var CAPI = "/api/admin-commandes?f=compte";
  var PIECE = function(n){ return '<span aria-hidden="true" style="font-size:' + Math.round(n * .85) + 'px;line-height:1;display:inline-block;filter:drop-shadow(0 1px 3px #0008)">⭐</span>'; };
  var chip = el("button", "lm-pts"); chip.type = "button"; chip.id = "lmPts"; chip.setAttribute("aria-label", "Mes points"); chip.innerHTML = PIECE(24) + "<b>0</b>";
  var hw0 = document.querySelector("header .w"), ancre = document.getElementById("sup");
  if (hw0){ if (ancre && ancre.parentNode === hw0) hw0.insertBefore(chip, ancre); else { chip.style.marginLeft = "auto"; hw0.appendChild(chip); } }
  var nbPts = function(){ return LS("lo_tok") ? Math.max(0, Number(LS("lo_pts")) || 0) : 0; };
  var majChip = function(){ chip.lastChild.textContent = nbPts().toLocaleString("fr-FR"); chip.classList.toggle("on", !!LS("lo_tok")); var bd = document.getElementById("lnBd"); if (bd){ bd.textContent = nbPts().toLocaleString("fr-FR"); bd.hidden = !(LS("lo_tok") && nbPts() > 0); } };
  var rafraichirPts = function(){
    var t = LS("lo_tok"); if (!t){ majChip(); return Promise.resolve(); }
    return fetch(CAPI, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "points", token: t})})
      .then(function(r){ return r.json(); })
      .then(function(d){ if (d.erreur === "session"){ LS("lo_tok", null); LS("lo_pts", null); } else if (typeof d.solde === "number") LS("lo_pts", String(d.solde)); majChip(); })
      .catch(majChip);
  };
  window.loPts = {maj: function(n){ if (typeof n === "number") LS("lo_pts", String(n)); majChip(); }, rafraichir: rafraichirPts};
  majChip(); rafraichirPts();

  var gis = false;
  function boutonGoogle(cont, msg, apres){
    fetch(CAPI).then(function(r){ return r.json(); }).catch(function(){ return null; }).then(function(cfg){
      if (!cfg || !cfg.gid){ msg.textContent = "🔧 La connexion Google sera activée très bientôt."; return; }
      return new Promise(function(ok){
        if (window.google && google.accounts) return ok();
        var sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = ok; sc.onerror = ok; document.head.appendChild(sc);
      }).then(function(){
        if (!window.google || !google.accounts){ msg.className = "lm-msg ko"; msg.textContent = "Impossible de charger Google. Vérifie ta connexion."; return; }
        if (!gis){
          google.accounts.id.initialize({client_id: cfg.gid, callback: function(r){
            msg.className = "lm-msg"; msg.textContent = "Connexion…";
            fetch(CAPI, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({action: "login", credential: r.credential, ref: LS("lo_ref") || undefined})})
              .then(function(x){ return x.json(); })
              .then(function(d){
                if (d.token){ LS("lo_tok", d.token); LS("lo_ref", null); if (d.tableau && d.tableau.points) LS("lo_pts", String(d.tableau.points.solde)); majChip(); apres(); }
                else { msg.className = "lm-msg ko"; msg.textContent = "Connexion refusée. Réessaie."; }
              }).catch(function(){ msg.className = "lm-msg ko"; msg.textContent = "Connexion perdue. Réessaie."; });
          }});
          gis = true;
        }
        google.accounts.id.renderButton(cont, {theme: "filled_blue", size: "large", shape: "pill", text: "continue_with", width: Math.min(300, window.innerWidth - 80)});
      });
    });
  }
  function ouvrirPoints(){
    var id = ouvrirPn("Mes points"); var co = !!LS("lo_tok");
    var h = el("div", "lm-hero"); h.insertAdjacentHTML("beforeend", '<img src="/logo-96.png" width="64" height="64" alt="LO SHOP" style="display:block;margin:0 auto 6px;border-radius:16px;box-shadow:0 4px 18px #0008">');
    if (co){
      h.appendChild(el("p", "", "Ton solde")); h.appendChild(el("div", "big", nbPts().toLocaleString("fr-FR") + " pts"));
      h.appendChild(el("p", "", "= " + nbPts().toLocaleString("fr-FR") + " F de réduction sur ta prochaine recharge"));
    } else {
      h.appendChild(el("h3", "", "Connecte-toi pour profiter de plus d'offres"));
      h.appendChild(el("p", "", "Gagne des points sur chaque recharge de 1 000 F ou plus et paie moins cher la fois suivante."));
    }
    pb.appendChild(h);
    var c = el("div", "lm-c"); c.appendChild(el("h3", "", "Comment ça marche")); var ul = el("ul", "lm-ul");
    ["Chaque recharge de 1 000 F ou plus te rapporte 1 % en points.", "1 point = 1 F de réduction.", "Tu peux payer jusqu'à 20 % d'une commande avec tes points.", "Parraine tes amis : tu gagnes 2 % en argent réel sur chacune de leurs recharges de 1 000 F ou plus (retrait dès 1 500 F).", "Commander sans compte reste toujours possible."].forEach(function(t){ ul.appendChild(el("li", "", t)); });
    c.appendChild(ul); pb.appendChild(c);
    if (co){
      var b1 = el("button", "lm-btn y", "👤 Voir mon compte"); b1.type = "button"; b1.onclick = function(){ fermerPn(); compte(); }; pb.appendChild(b1);
      var b2 = el("a", "lm-btn", "🎮 Recharger maintenant"); b2.href = "/"; b2.style.cssText += ";background:#1a2133;color:#fff"; pb.appendChild(b2);
    } else {
      var pr = el("div", "lm-c"); pr.appendChild(el("h3", "", "🎁 Code parrainage (optionnel)"));
      var ip = el("input"); ip.type = "text"; ip.maxLength = 6; ip.autocapitalize = "characters"; ip.autocomplete = "off"; ip.placeholder = "Code de ton ami (6 caractères)";
      ip.style.cssText = "width:100%;box-sizing:border-box;margin-top:8px;padding:12px;border-radius:12px;border:1px solid #2b3550;background:#0e1422;color:#fff;font-size:16px;font-weight:800;letter-spacing:3px;text-align:center;text-transform:uppercase";
      ip.value = LS("lo_ref") || "";
      var ipm = el("p", "lm-msg"); ipm.style.marginTop = "6px";
      var chk = function(){ var v = ip.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); ip.value = v; if (/^[A-Z0-9]{6}$/.test(v)){ LS("lo_ref", v); ipm.className = "lm-msg"; ipm.textContent = "✅ Code enregistré : il sera appliqué à ta première connexion."; } else { LS("lo_ref", null); ipm.textContent = v ? "Le code fait 6 caractères." : ""; } };
      ip.oninput = chk; pr.append(ip, ipm); if (ip.value) chk();
      pb.appendChild(pr);
      var g = el("div", "lm-gb"), m = el("p", "lm-msg"); pb.append(g, m);
      boutonGoogle(g, m, function(){ if (id !== jeton) return; ouvrirPoints(); });
    }
  }
  try { if (LS("lo_ref") && !LS("lo_tok") && /[?&]ref=/.test(location.search)) setTimeout(ouvrirPoints, 700); } catch(e){}
  chip.onclick = function(){ if (LS("lo_tok")) return compte(); ouvrirPoints(); };

  /* ---------- En-tête : flèche retour + menu ☰ à gauche ---------- */
  var isHub = /^\/(index\.html)?$/.test(location.pathname), isRech = /recharge/.test(location.pathname);
  document.documentElement.classList.add(isRech ? "lo-r" : "lo-n");
  var css2 = ""
  + "header .w{display:flex;align-items:center;gap:10px}header .tj{display:none!important}"
  + ".lm-bk,.lm-mb{flex:none;width:42px;height:42px;padding:0;background:none;border:1px solid #252C3F;border-radius:12px;display:grid;place-items:center;cursor:pointer;color:#fff}"
  + ".lm-bk svg{width:22px;height:22px;stroke:#fff;fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}"
  + ".lm-mb i{display:block;width:20px;height:2px;background:#fff;border-radius:2px;box-shadow:0 -6px 0 #fff,0 6px 0 #fff}"
  + ".lnav{position:fixed;left:0;right:0;bottom:0;z-index:7;display:flex;background:#0b0f1afa;border-top:1px solid #252C3F;padding:6px 6px max(6px,env(safe-area-inset-bottom));backdrop-filter:blur(8px)}"
  + ".lnav button{position:relative;flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;background:none;border:0;color:#8f9ab3;font:700 11px/1.1 system-ui,sans-serif;padding:6px 2px;border-radius:12px;cursor:pointer}"
  + ".lnav svg{width:24px;height:24px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}"
  + ".lnav button.on{color:#fff;background:#1e6bff26}.lnav button.on svg{stroke:#6fb6ff}"
  + ".lnav .lnb{position:absolute;top:1px;left:54%;background:#FFC400;color:#1a1100;border-radius:99px;font:900 9.5px/1 system-ui;padding:3px 6px}"
  + ".lnsp{height:84px}"
  + "html.lo-n body[data-step=\"3\"].avecpack .lnav,html.lo-r body[data-step=\"2\"].avecpack .lnav{display:none}"
  + ".avx-toast{bottom:88px!important}";
  var st2 = document.createElement("style"); st2.textContent = css2; document.head.appendChild(st2);

  window.loRetour = function(){
    var b = document.body, n = Number(b.dataset.step) || 1;
    if (n > 1 && n < 4 && typeof window.goStep === "function"){ window.goStep(n - 1); return; }
    var mm = false; try { mm = document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1; } catch(e){}
    if (mm) history.back(); else location.href = "/";
  };
  var hw = document.querySelector("header .w");
  var mb = document.getElementById("mnuB") || document.getElementById("lmB");
  if (hw){
    if (!mb){ mb = el("button", "lm-mb"); mb.type = "button"; mb.setAttribute("aria-label", "Menu"); mb.appendChild(document.createElement("i")); }
    mb.style.marginLeft = "0"; hw.insertBefore(mb, hw.firstChild);
    if (!isHub){
      var bk = el("button", "lm-bk"); bk.type = "button"; bk.setAttribute("aria-label", "Retour");
      bk.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 5l-7 7 7 7"/></svg>'; bk.onclick = window.loRetour; hw.insertBefore(bk, hw.firstChild);
    }
  }
  if (mb) mb.onclick = window.loMenu;

  /* ---------- Barre du bas : Accueil · Boutique · Points · Compte ---------- */
  var IC = {
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/></svg>',
    shop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M4 14h16M9 4v16M15 4v16"/></svg>',
    pts: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.9z"/></svg>',
    me: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="3.5"/><path d="M5 20.5c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5z"/></svg>'
  };
  var nav = el("nav", "lnav"); nav.setAttribute("aria-label", "Navigation principale");
  [["home", "Accueil", isHub, function(){ if (isHub) window.scrollTo({top: 0, behavior: "smooth"}); else location.href = "/"; }],
   ["shop", "Boutique", !isHub, function(){ var j = document.getElementById("jeux"); if (isHub && j) j.scrollIntoView({behavior: "smooth"}); else location.href = "/#jeux"; }],
   ["pts", "Points", false, function(){ ouvrirPoints(); }],
   ["me", "Compte", false, function(){ if (LS("lo_tok")) compte(); else ouvrirPoints(); }]
  ].forEach(function(t){
    var b = el("button", t[2] ? "on" : ""); b.type = "button"; b.innerHTML = IC[t[0]]; b.appendChild(document.createTextNode(t[1]));
    if (t[0] === "pts"){ var bd = el("i", "lnb"); bd.id = "lnBd"; bd.hidden = true; b.appendChild(bd); }
    b.onclick = t[3]; nav.appendChild(b);
  });
  document.body.appendChild(nav); var sp = el("div", "lnsp"); document.body.appendChild(sp); majChip();
})();
