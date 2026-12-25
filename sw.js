
"use strict";

// =============================================
// GaNime - SERVICE WORKER
// Caché automática y funcionamiento offline
// =============================================

const CACHE_NAME = "ganime-cache";

const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.json",

  // CSS
  "./css/styles.css",
  "./css/catalogo.css",
  "./css/fichas.css",
  "./css/responsive.css",

  // JavaScript
  "./js/config.js",
  "./js/supabase.js",
  "./js/app.js"
];

// =============================================
// INSTALACIÓN
// =============================================

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

// =============================================
// ACTIVACIÓN
// =============================================

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => name.startsWith("ganime-cache-") ||
                              name === "ganime-cache")
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        );
      })
      .then(() => self.clients.claim())
  );
});

// =============================================
// SOLICITUDES
// =============================================

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Solo solicitudes GET
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // No interceptar servicios externos ni Supabase
  if (url.origin !== self.location.origin) return;

  // Navegación: intentar red y recurrir a la caché
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put("./index.html", copy);
            });
          }

          return response;
        })
        .catch(async () => {
          return (
            await caches.match(request) ||
            await caches.match("./index.html")
          );
        })
    );

    return;
  }

  // Archivos locales: caché inmediata y actualización
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const networkResponse = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy);
            });
          }

          return response;
        });

      return cachedResponse || networkResponse;
    })
  );
});
