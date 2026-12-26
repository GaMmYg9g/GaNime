
"use strict";

// ======================================================
// GANIME — SERVICE WORKER
// Actualización automática + limpieza de caché + offline
// ======================================================

const CACHE_PREFIX = "ganime-cache-";
const CACHE_NAME = "ganime-cache-v15";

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

// ======================================================
// INSTALACIÓN
// ======================================================

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      // Guardar los archivos disponibles sin bloquear
      // toda la instalación si alguno falla.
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
              "GaNime: archivo pendiente de caché:",
              file
            );
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

// ======================================================
// ACTIVACIÓN Y LIMPIEZA AUTOMÁTICA
// ======================================================

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith(CACHE_PREFIX))
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );

      await self.clients.claim();
    })()
  );
});

// ======================================================
// ACTUALIZACIÓN DE ARCHIVOS
// ======================================================

async function updateCache(request, response) {
  if (!response || !response.ok || response.type === "opaque") {
    return;
  }

  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
}

// ======================================================
// SOLICITUDES
// ======================================================

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // No interceptar servicios externos ni Supabase.
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const isNavigation = request.mode === "navigate";

      // ------------------------------------------------
      // HTML: SIEMPRE INTENTAR RED PRIMERO
      // ------------------------------------------------

      if (isNavigation) {
        try {
          const response = await fetch(request, {
            cache: "no-cache"
          });

          if (response.ok) {
            await updateCache("./index.html", response);
          }

          return response;
        } catch (error) {
          return (
            await caches.match(request) ||
            await caches.match("./index.html") ||
            Response.error()
          );
        }
      }

      // ------------------------------------------------
      // CSS, JS, IMÁGENES Y DEMÁS ARCHIVOS LOCALES
      // RED PRIMERO, CACHÉ COMO RESPALDO
      // ------------------------------------------------

      try {
        const response = await fetch(request, {
          cache: "no-cache"
        });

        if (response.ok) {
          await updateCache(request, response);
        }

        return response;
      } catch (error) {
        const cached = await caches.match(request);

        if (cached) {
          return cached;
        }

        return Response.error();
      }
    })()
  );
});

// ======================================================
// ACTIVACIÓN MANUAL DESDE LA APLICACIÓN
// ======================================================

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
