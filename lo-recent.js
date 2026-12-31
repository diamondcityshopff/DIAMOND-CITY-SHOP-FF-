/* 🔔 « Lonely vient de recharger » : chaque visiteur voit une notification une seule fois, 24 h maximum */
(function(){
  var CLE = "dcs_vus", MAX_PAR_VISITE = 3, ouverte = false;
  function lire(){ try { var v = JSON.parse(localStorage.getItem(CLE) || "{}"); return v && typeof v === "object" ? v : {}; } catch(e){ return {}; } }
  function ecrire(v){ try { var now = Date.now(); Object.keys(v).forEach(function(k){ if (now - v[k] > 3 * 86400000) delete v[k]; }); localStorage.setItem(CLE, JSON.stringify(v)); } catch(e){} }
  function depuis(ts){
    var m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (m < 1) return "à l’instant";
    if (m < 60) return "il y a " + m + " min";
    var h = Math.round(m / 60); return "il y a " + h + " h";
  }
  function montrer(e){
    var n = document.createElement("div"); n.className = "rcn"; n.setAttribute("role", "status");
    var ic = document.createElement("span"); ic.textContent = "🔥"; ic.style.fontSize = "20px";
    var t = document.createElement("div"); var b = document.createElement("b"); b.textContent = e.pseudo;
    t.append(b, " vient de recharger"); if (e.pack){ var bp = document.createElement("b"); bp.textContent = (e.pack === 9001 ? "Abo hebdo" : e.pack === 9002 ? "Abo mois" : e.jeu === "pubg" ? Number(e.pack).toLocaleString("fr-FR") + " UC" : e.jeu === "delta" ? Number(e.pack).toLocaleString("fr-FR") + " Coins" : e.pack + " 💎"); t.append(" ", bp); } var s = document.createElement("small"); s.textContent = depuis(e.ts); t.appendChild(s);
    n.append(ic, t); document.body.appendChild(n);
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ n.classList.add("on"); }); });
    var fin = function(){ n.classList.remove("on"); setTimeout(function(){ n.remove(); }, 400); };
    n.onclick = fin; setTimeout(fin, 10500);
  }
  function occupe(){ var d = document.body.dataset.step; return !!document.querySelector(".chm.on") || (d === "3" || (d === "2" && document.body.classList.contains("avecpack"))) || document.documentElement.classList.contains("lance") || !!document.querySelector(".mnu-v:not([hidden])"); }
  async function lancer(){
    var liste = [], jour = new Date().toDateString();
    try { liste = (await (await fetch("/api/admin-commandes?f=recents")).json()).recents || []; } catch(e){}
    try {
      var av = /recharge/.test(location.pathname) ? [] : (await (await fetch("/api/avis?recentes=1")).json()).recentes || [];
      av.forEach(function(r){ var ts = new Date(r.date).getTime(); if (ts && r.pseudo) liste.push({ id: "a" + ts + String(r.pseudo).slice(0, 6), pseudo: String(r.pseudo).slice(0, 24), ts: ts, pack: Number(r.pack) > 0 ? Number(r.pack) : 0 }); });
    } catch(e){}
    liste = liste.filter(function(e){ return new Date(e.ts).toDateString() === jour; });
    var vu2 = {}; liste = liste.filter(function(e){ var k = e.pseudo + "|" + Math.round(e.ts / 60000); if (vu2[k]) return false; vu2[k] = 1; return true; }).sort(function(a, b){ return b.ts - a.ts; });
    if (!liste.length) return;
    var vus = lire(), a_voir = liste.filter(function(e){ return !vus[e.id]; }).slice(0, MAX_PAR_VISITE), i = 0;
    function suivant(){
      if (i >= a_voir.length) return;
      if (occupe()){ setTimeout(suivant, 5000); return; }
      var e = a_voir[i++]; vus[e.id] = Date.now(); ecrire(vus); montrer(e);
      setTimeout(suivant, 22000);
    }
    if (a_voir.length) setTimeout(suivant, 4500);
  }
  if (!/[?&]lancement/.test(location.search) && !/^\/admin/.test(location.pathname)) lancer();
})();
