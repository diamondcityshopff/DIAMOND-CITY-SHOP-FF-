// DCS FF — service worker minimal et sûr.
// Il ne touche JAMAIS à /api/ (paiements, vérification UID, admin) ni aux sites externes.
// Réseau d'abord : le client a toujours la dernière version du site ; le cache ne sert que hors connexion.
const VERSION = "dcs-v18";
const SHELL = ["/", "/freefire.html", "/recharge.html", "/icon-192.png", "/icon-512.png", "/fond-app.jpg", "/revendeur.html", "/lo-menu.js", "/logo-96.png", "/rv-icon-192.png", "/rv-icon-512.png", "/ad-icon-192.png", "/ad-icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname === "/admin.html" || /\.mp4$/.test(u.pathname)) return;
  e.respondWith(
    fetch(r).then((res) => {
      if (res.ok && (r.mode === "navigate" || /\.(png|jpg|webmanifest|css|js)$/.test(u.pathname))) { const copie = res.clone(); caches.open(VERSION).then((c) => c.put(u.pathname === "/revendeur.html" ? "/revendeur.html" : r, copie)); }
      return res;
    }).catch(() => caches.match(u.pathname === "/revendeur.html" ? "/revendeur.html" : r).then((m) => m || (r.mode === "navigate" ? caches.match("/") : Response.error())))
  );
});
