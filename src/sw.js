// Service worker: keeps the whole app, so the registry reads offline after the first visit.
// build.ts fills in the version (a hash of the files below) and the list of files. A new build has a new
// version: its worker caches the new files first, then takes over and drops the older cache.
const PREFIX = `systema:${self.registration.scope}:`; // two copies on one origin keep separate caches
const CACHE = `${PREFIX}{{VERSION}}`;
const FILES = {{FILES}};
const PAGE = new URL("./", self.location).href;

self.addEventListener("install", (event) => {
  // "reload" goes past the HTTP cache, so a new version is never assembled from stale files.
  const requests = FILES.map((file) => new Request(file, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  const stale = (name) => name.startsWith(PREFIX) && name !== CACHE;
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter(stale).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // The app is one page: its address, with or without index.html, is answered by the kept page.
  const isPage = url.href.split(/[?#]/)[0] === PAGE || url.href.split(/[?#]/)[0] === `${PAGE}index.html`;
  const kept = caches.open(CACHE).then((cache) => cache.match(isPage ? PAGE : request, { ignoreSearch: true }));
  event.respondWith(kept.then((response) => response ?? fetch(request)));
});
