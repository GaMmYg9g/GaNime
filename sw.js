
"use strict";

// ============================================================
// GANIME — SERVICE WORKER
// Caché y actualización automática
// ============================================================

const CACHE_NAME = "ganime-cache-v20";

const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.json",

  "./css/styles.css",
  "./css/catalogo.css",
  "./css/fichas.css",
  "./css/responsive.css",

  "./js/config.js",
  "./js/supabase.js",
  "./js/app.js",

  "./icons/logo.png"
];

// INSTALACIÓN
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

// ACTIVACIÓN
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key =>
            key.startsWith("ganime-cache-") &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// PETICIONES
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;

  // No interceptar servicios externos ni Supabase.
  if (url.origin !== self.location.origin) return;

  // No almacenar respuestas de API.
  if (
    url.pathname.includes("/rest/v1/") ||
    url.pathname.includes("/auth/v1/") ||
    url.pathname.includes("/storage/v1/")
  ) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();

          caches.open(CACHE_NAME)
            .then(cache => cache.put(request, copy));
        }

        return response;
      })
      .catch(() =>
        caches.match(request).then(cached =>
          cached || caches.match("./")
        )
      )
  );
});
