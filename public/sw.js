/* Service worker : coquille hors ligne, et relances push.
   VERSION, MEDIA_VERSION et ASSETS sont remplis au build (plugin « sw » de vite.config.ts). */
const VERSION = "dev";
const ASSETS = [];
const CACHE = `ne-${VERSION}`;
/* Démonstrations 3D : gardées d'une version de l'app à l'autre, tant qu'elles n'ont pas changé. */
const MEDIA_VERSION = "dev";
const MEDIA = `ne-3d-${MEDIA_VERSION}`;
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon-192.png"];
/** Au-delà, la navigation retombe sur la copie en cache (réseau faible à la salle). */
const NAV_TIMEOUT_MS = 3000;

/* Installation : la coquille et tous les fichiers du build, pour s'ouvrir hors ligne dès la première visite.
   La nouvelle version attend qu'on la demande (« Recharger ») : l'ancienne page garde ses fichiers. */
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([...SHELL, ...ASSETS].map((u) => new Request(u, { cache: "reload" })))));
});

self.addEventListener("message", (e) => {
  if (e.data === "skip") self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== MEDIA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Une image, un masque CSS et un `fetch` demandent le même fichier avec des en-têtes différents : seule l'adresse compte. */
const SAME = { ignoreVary: true };

const put = (req, res, cache = CACHE) => {
  if (res.ok) {
    const copy = res.clone();
    caches.open(cache).then((c) => c.put(req, copy)).catch(() => {});
  }
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // Navigation : réseau d'abord, mais pas plus de 3 s ; sinon la coquille en cache.
  if (req.mode === "navigate") {
    const net = fetch(req).then((res) => put("/index.html", res));
    const fallback = () => caches.match("/index.html").then((hit) => hit || net);
    const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS)).then(fallback);
    e.respondWith(Promise.race([net.catch(fallback), timeout]));
    return;
  }

  // Fichiers du build : leur nom change à chaque version, le cache suffit.
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(caches.match(req, SAME).then((hit) => hit || fetch(req).then((res) => put(req, res))));
    return;
  }

  // Démonstrations 3D : le cache d'abord. Leur adresse porte leur version, une copie ne vieillit pas.
  if (url.pathname.startsWith("/3d/")) {
    e.respondWith(caches.match(req, SAME).then((hit) => hit || fetch(req).then((res) => put(req, res, MEDIA))));
    return;
  }

  // Le reste (icônes, manifeste) : réseau d'abord, cache hors ligne.
  e.respondWith(fetch(req).then((res) => put(req, res)).catch(() => caches.match(req).then((hit) => hit || Response.error())));
});


/* Une notification iOS ne porte ni bouton ni image : titre, corps, et un toucher qui ouvre
   l'écran d'interpellation (ou le coach pour le lendemain d'une manquée). */
self.addEventListener("push", (e) => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    data = { title: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(data.title || "Relance", {
      body: data.body || "",
      tag: data.tag || "relance",
      icon: "/icons/icon-192.png",
      data: { url: data.url || "/interpellation" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const raw = e.notification.data && e.notification.data.url;
  const url = typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/interpellation";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
