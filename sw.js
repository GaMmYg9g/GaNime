
"use strict";

// =============================================
// GaNime - SERVICE WORKER
// Caché automática, actualización y modo offline
// =============================================

const CACHE_NAME = "ganime-cache-v2";
const CACHE_PREFIX = "ganime-cache-";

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
      .then(async (cache) => {
        await Promise.all(
          APP_FILES.map(async (file) => {
            try {
              const response = await fetch(file, {
                cache: "reload"
              });

              if (response.ok) {
                await cache.put(file, response);
              }
            } catch (error) {
              console.warn(
                "GaNime: no se pudo guardar en caché:",
                file
              );
            }
          })
        );
      })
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
            .filter((name) => name.startsWith(CACHE_PREFIX))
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

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // No interceptar servicios externos ni Supabase
  if (url.origin !== self.location.origin) return;

  // ---------------------------------------------
  // NAVEGACIÓN
  // Siempre intenta obtener la versión actual.
  // Si no hay conexión, utiliza la versión guardada.
  // ---------------------------------------------

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, {
        cache: "no-cache"
      })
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
            await caches.match("./index.html") ||
            Response.error()
          );
        })
    );

    return;
  }

  // ---------------------------------------------
  // ARCHIVOS LOCALES
  // Estrategia: caché primero y actualización
  // desde internet en segundo plano.
  // ---------------------------------------------

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const networkUpdate = fetch(request, {
        cache: "no-cache"
      })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();

            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy);
            });
          }

          return response;
        })
        .catch(() => null);

      if (cachedResponse) {
        event.waitUntil(networkUpdate);
        return cachedResponse;
      }

      return networkUpdate.then((response) => {
        return response || Response.error();
      });
    })
  );
});

// =============================================
// MENSAJES
// Permite solicitar la activación inmediata
// de una nueva versión.
// =============================================

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
