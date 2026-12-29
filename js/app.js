
"use strict";

// ============================================================
// GANIME - CATÁLOGO PÚBLICO
// ============================================================

import CONFIG from "./config.js";
import { db } from "./supabase.js";

const PAGE_SIZE = Math.max(1, Number(CONFIG.catalogo?.porPagina) || 24);

const CART_STORAGE_KEY = "ganime_cart";
const FAVORITES_STORAGE_KEY = "ganime_favorites";
const THEME_STORAGE_KEY = "ganime_theme";

const CAROUSEL_INTERVAL = 5000;

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];

let animes = [];
let filteredAnimes = [];
let publicaciones = [];

let currentType = "todos";
let currentPage = 1;

let cart = loadCart();
let favorites = loadFavorites();

let carouselIndex = 0;
let carouselTimer = null;

// ============================================================
// ALMACENAMIENTO SEGURO
// ============================================================

function readStorage(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch (error) {
    console.warn(`GaNime: no se pudo leer ${key}.`, error);
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`GaNime: no se pudo guardar ${key}.`, error);
    showToast("No se pudieron guardar los cambios en este dispositivo.");
    return false;
  }
}

function readThemeStorage() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch (error) {
    console.warn("GaNime: no se pudo leer el tema.", error);
    return null;
  }
}

function writeThemeStorage(value) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, value);
  } catch (error) {
    console.warn("GaNime: no se pudo guardar el tema.", error);
    showToast("No se pudo guardar el tema seleccionado.");
  }
}

// ============================================================
// UTILIDADES
// ============================================================

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function normalize(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function safeImage(url) {
  if (typeof url !== "string" || !url.trim()) return "";

  try {
    const parsed = new URL(url.trim(), window.location.href);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

function getImage(anime) {
  return safeImage(anime?.portada_url);
}

function safeColor(value) {
  if (typeof value !== "string") return "";

  const color = value.trim();
  if (!color || color.length > 60) return "";

  const valid =
    /^#[0-9a-f]{3,8}$/i.test(color) ||
    /^rgba?\([\d\s.,%]+\)$/i.test(color) ||
    /^hsla?\([\d\s.,%deg]+\)$/i.test(color) ||
    /^[a-z]{3,20}$/i.test(color);

  return valid ? color : "";
}

function firstColor(anime, fields) {
  for (const field of fields) {
    const color = safeColor(anime?.[field]);
    if (color) return color;
  }
  return "";
}

function getAnimeColors(anime) {
  return {
    background: firstColor(anime, [
      "color_fondo", "color_tarjeta", "color_background",
      "background_color", "card_color", "fondo_color",
      "color_fondo_tarjeta"
    ]),
    text: firstColor(anime, [
      "color_texto", "text_color", "color_letra", "color_text"
    ]),
    accent: firstColor(anime, [
      "color_acento", "accent_color", "color_principal", "color_titulo"
    ]),
    border: firstColor(anime, ["color_borde", "border_color"])
  };
}

function getAnimeCardStyle(anime) {
  const colors = getAnimeColors(anime);
  const styles = [];

  if (colors.background) styles.push(`--anime-card-bg:${colors.background}`);
  if (colors.text) styles.push(`--anime-card-text:${colors.text}`);
  if (colors.accent) styles.push(`--anime-card-accent:${colors.accent}`);
  if (colors.border) styles.push(`--anime-card-border:${colors.border}`);

  return styles.join(";");
}

function formatRating(value) {
  const rating = Number(value);
  return Number.isFinite(rating) && rating > 0 ? rating.toFixed(1) : "—";
}

function getAnimeYear(anime) {
  return anime?.year || anime?.anio || anime?.año || "Sin año";
}

function getTimestamp(value) {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function isFavorite(id) {
  return favorites.some(item => String(item) === String(id));
}

function showToast(message, duration = 3000) {
  const container = $("#toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = String(message);
  container.appendChild(toast);

  window.setTimeout(() => toast.remove(), duration);
}

// ============================================================
// DATOS ADICIONALES DEL ANIME
// Duración, audio y subtítulos desde extra_data
// ============================================================

function getAnimeExtraData(anime) {
  const extra = anime?.extra_data;

  if (!extra) return {};

  if (typeof extra === "object" && !Array.isArray(extra)) {
    return extra;
  }

  if (typeof extra === "string") {
    try {
      const parsed = JSON.parse(extra);

      return parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed)
        ? parsed
        : {};
    } catch (error) {
      console.warn(
        "GaNime: no se pudo interpretar extra_data del anime.",
        error
      );
      return {};
    }
  }

  return {};
}

function getAnimeAdditionalInfo(anime) {
  const extra = getAnimeExtraData(anime);

  const duration = extra.duration_minutes;
  const audio = extra.audio;
  const subtitles = extra.subtitles;

  return {
    duration: duration !== null &&
      duration !== undefined &&
      String(duration).trim() !== "" &&
      Number.isFinite(Number(duration)) &&
      Number(duration) > 0
        ? `${Number(duration)} min`
        : "",

    audio: audio !== null &&
      audio !== undefined
      ? String(audio).trim()
      : "",

    subtitles: subtitles !== null &&
      subtitles !== undefined
      ? String(subtitles).trim()
      : ""
  };
}

function renderAnimeAdditionalInfo(anime, compact = false) {
  const info = getAnimeAdditionalInfo(anime);

  const items = [
    info.duration
      ? `<span class="anime-extra-duration">⏱ ${escapeHTML(info.duration)}</span>`
      : "",

    info.audio
      ? `<span class="anime-extra-audio">🎧 ${escapeHTML(info.audio)}</span>`
      : "",

    info.subtitles
      ? `<span class="anime-extra-subtitles">CC ${escapeHTML(info.subtitles)}</span>`
      : ""
  ].filter(Boolean);

  if (!items.length) return "";

  return `
    <div class="anime-extra-info ${compact ? "anime-extra-info-compact" : ""}">
      ${items.join("")}
    </div>
  `;
}

// ============================================================
// TAMAÑOS DE ARCHIVOS
// ============================================================

function parseFileSize(value) {
  if (value === null || value === undefined || value === "") return null;

  const normalized = String(value)
    .trim()
    .replace(",", ".")
    .toUpperCase();

  const match = normalized.match(
    /(\d+(?:\.\d+)?)\s*(TB|TIB|GB|GIB|MB|MIB|KB|KIB|B)?/
  );

  if (!match) return null;

  const amount = Number(match[1]);
  const unit = match[2] || "GB";

  if (!Number.isFinite(amount) || amount < 0) return null;

  const multipliers = {
    B: 1 / (1024 * 1024),
    KB: 1 / 1024,
    KIB: 1 / 1024,
    MB: 1,
    MIB: 1,
    GB: 1024,
    GIB: 1024,
    TB: 1024 * 1024,
    TIB: 1024 * 1024
  };

  return amount * (multipliers[unit] || 1024);
}

function formatFileSize(sizeMB) {
  if (sizeMB === null || !Number.isFinite(sizeMB)) return "No especificado";

  if (sizeMB >= 1024 * 1024) {
    return `${(sizeMB / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, "")} TB`;
  }

  if (sizeMB >= 1024) {
    return `${(sizeMB / 1024).toFixed(2).replace(/\.?0+$/, "")} GB`;
  }

  if (sizeMB >= 1) {
    return `${sizeMB.toFixed(2).replace(/\.?0+$/, "")} MB`;
  }

  return `${(sizeMB * 1024).toFixed(0)} KB`;
}

function getTotalCartSize() {
  return cart.reduce((total, item) => {
    const size = parseFileSize(item.total_size);
    return total + (size ?? 0);
  }, 0);
}

function getCartSizeCount() {
  return cart.filter(item => parseFileSize(item.total_size) !== null).length;
}

// ============================================================
// SAGAS Y CONTINUACIONES
// ============================================================

function getSagaName(anime) {
  return String(anime?.saga_name || "").trim();
}

function getSagaOrder(anime) {
  const order = Number(anime?.saga_order);

  return Number.isFinite(order) && order > 0
    ? order
    : Number.MAX_SAFE_INTEGER;
}

function getSagaItems(anime) {
  const saga = normalize(getSagaName(anime));
  if (!saga) return [];

  return animes
    .filter(item => normalize(getSagaName(item)) === saga)
    .sort((a, b) => {
      const difference = getSagaOrder(a) - getSagaOrder(b);

      if (difference !== 0) return difference;

      return String(a.titulo || "").localeCompare(
        String(b.titulo || ""),
        "es"
      );
    });
}

function renderSagaSection(anime) {
  const sagaItems = getSagaItems(anime);
  if (sagaItems.length <= 1) return "";

  return `
    <section class="anime-saga">
      <div class="anime-saga-heading">
        <div>
          <span class="eyebrow">SAGA</span>
          <h3>${escapeHTML(getSagaName(anime))}</h3>
        </div>

        <span class="anime-saga-count">
          ${sagaItems.length} ${sagaItems.length === 1 ? "entrega" : "entregas"}
        </span>
      </div>

      <div class="anime-saga-list">
        ${sagaItems.map(item => {
          const isCurrent = String(item.id) === String(anime.id);
          const image = getImage(item);
          const order = getSagaOrder(item);

          const orderLabel = order === Number.MAX_SAFE_INTEGER
            ? "Sin orden"
            : `Entrega ${order}`;

          return `
            <button
              class="anime-saga-card ${isCurrent ? "is-current" : ""}"
              type="button"
              ${isCurrent ? 'aria-current="page" disabled' : `
                data-action="open-anime"
                data-id="${escapeHTML(item.id)}"
              `}
              aria-label="${isCurrent
                ? `Estás viendo ${escapeHTML(item.titulo || "este anime")}`
                : `Abrir ${escapeHTML(item.titulo || "anime relacionado")}`
              }"
            >
              <span class="anime-saga-image">
                ${image
                  ? `<img src="${escapeHTML(image)}"
                      alt="${escapeHTML(item.titulo || "Portada")}"
                      loading="lazy" decoding="async">`
                  : `<span class="image-placeholder">ア</span>`
                }

                <span class="anime-saga-order">${escapeHTML(orderLabel)}</span>

                ${isCurrent ? `
                  <span class="anime-saga-current-label">Estás viendo</span>
                ` : ""}
              </span>

              <span class="anime-saga-title">
                ${escapeHTML(item.titulo || "Sin título")}
              </span>

              <span class="anime-saga-year">
                ${escapeHTML(getAnimeYear(item))}
              </span>
            </button>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

// ============================================================
// EVENTOS, INFORMACIÓN Y NOTICIAS
// ============================================================

const PUBLICATION_TYPES = {
  evento: {
    label: "Eventos",
    singular: "Evento",
    description: "Próximos eventos y actividades de GaNime."
  },
  informacion: {
    label: "Información",
    singular: "Información",
    description: "Avisos y comunicados importantes."
  },
  noticia: {
    label: "Noticias",
    singular: "Noticia",
    description: "Novedades del mundo del anime."
  }
};

function formatPublicationDate(value, includeTime = false) {
  if (!value) return "";

  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";

  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(includeTime ? {
      hour: "2-digit",
      minute: "2-digit"
    } : {})
  }).format(date);
}

function getPublicationDate(publication) {
  if (publication.tipo === "evento" && publication.fecha_inicio) {
    return publication.fecha_inicio;
  }

  return publication.fecha_publicacion || publication.created_at;
}

function isPublicationVisible(publication, now = Date.now()) {
  if (!publication || publication.publicado !== true) return false;

  const publicationDate = getTimestamp(publication.fecha_publicacion);
  const endDate = getTimestamp(publication.fecha_fin);

  if (publicationDate && publicationDate > now) return false;
  if (endDate && endDate < now) return false;

  return true;
}

function sortPublications(items) {
  return [...items].sort((a, b) => {
    if (Boolean(a.destacado) !== Boolean(b.destacado)) {
      return a.destacado ? -1 : 1;
    }

    const dateA = getTimestamp(getPublicationDate(a));
    const dateB = getTimestamp(getPublicationDate(b));

    return dateB - dateA;
  });
}

// ============================================================
// CONTENEDOR DEL CARRUSEL
// ============================================================

function hideLegacyWelcome() {
  const hero = $("#hero-section");

  if (!hero) return;

  hero.hidden = true;
  hero.setAttribute("aria-hidden", "true");
  hero.style.display = "none";
}

function ensurePublicationsContainer() {
  const hero = $("#hero-section");

  let section = $("#publications-section");
  let container = $("#publications-carousel");

  if (!section && container) {
    section = document.createElement("section");
    section.id = "publications-section";
    section.className = "publications-section";

    container.replaceWith(section);
    section.appendChild(container);
  }

  if (!section) {
    section = document.createElement("section");
    section.id = "publications-section";
    section.className = "publications-section";
  }

  if (container && !section.contains(container)) {
    section.appendChild(container);
  }

  if (!container) {
    container = document.createElement("div");
    container.id = "publications-carousel";
    container.className = "publications-carousel";
    section.appendChild(container);
  }

  if (hero && hero.contains(section)) {
    hero.insertAdjacentElement("afterend", section);
  }

  if (!section.isConnected) {
    const catalog = $("#catalog-section");

    if (catalog?.parentElement) {
      catalog.parentElement.insertBefore(section, catalog);
    } else {
      const main = $("main") || document.body;
      main.appendChild(section);
    }
  }

  return container;
}

// ============================================================
// MODAL DE PUBLICACIONES
// ============================================================

function ensurePublicationModal() {
  let modal = $("#publication-modal");

  if (modal) return modal;

  modal = document.createElement("div");
  modal.id = "publication-modal";
  modal.className = "publication-modal hidden";
  modal.setAttribute("aria-hidden", "true");

  modal.innerHTML = `
    <div class="publication-modal-backdrop" data-close-publication></div>

    <article class="publication-modal-dialog" role="dialog"
      aria-modal="true" aria-labelledby="publication-detail-title">

      <button class="publication-modal-close"
        type="button" data-close-publication
        aria-label="Cerrar">×</button>

      <div id="publication-detail"></div>
    </article>
  `;

  document.body.appendChild(modal);

  $$("[data-close-publication]", modal).forEach(button => {
    button.addEventListener("click", closePublication);
  });

  return modal;
}

// ============================================================
// TARJETAS DE PUBLICACIONES
// ============================================================

function renderPublicationCard(publication) {
  const image = safeImage(publication.imagen_url);
  const type = PUBLICATION_TYPES[publication.tipo];
  const date = formatPublicationDate(getPublicationDate(publication));
  const title = publication.titulo || "Sin título";
  const summary = publication.resumen || "";

  return `
    <article class="publication-card
      ${publication.destacado ? "is-featured" : ""}
      publication-${escapeHTML(publication.tipo)}"
      data-publication-id="${escapeHTML(publication.id)}">

      <button class="publication-card-button"
        type="button"
        data-action="open-publication"
        data-id="${escapeHTML(publication.id)}"
        aria-label="Leer ${escapeHTML(title)}">

        <div class="publication-card-image">
          ${image
            ? `<img src="${escapeHTML(image)}"
                alt="${escapeHTML(title)}"
                loading="lazy" decoding="async">`
            : `<div class="publication-image-placeholder">GANIME</div>`
          }

          <span class="publication-type-label">
            ${escapeHTML(type?.singular || "Publicación")}
          </span>

          ${publication.destacado
            ? `<span class="publication-featured-label">DESTACADO</span>`
            : ""}
        </div>

        <div class="publication-card-content">
          ${date ? `<span class="publication-card-date">${escapeHTML(date)}</span>` : ""}

          <h3>${escapeHTML(title)}</h3>

          ${summary ? `<p>${escapeHTML(summary)}</p>` : ""}

          <span class="publication-read-more">Leer más →</span>
        </div>
      </button>
    </article>
  `;
}

// ============================================================
// CARRUSEL DE BIENVENIDA Y PUBLICACIONES
// ============================================================

function getVisiblePublications() {
  return sortPublications(
    publicaciones.filter(item => isPublicationVisible(item))
  );
}

function getCarouselItems() {
  return [
    { kind: "welcome", id: "ganime-welcome" },
    ...getVisiblePublications().map(publication => ({
      kind: "publication",
      publication
    }))
  ];
}

function renderWelcomeSlide(index) {
  return `
    <article
      class="ganime-carousel-slide ganime-carousel-welcome-slide ${index === carouselIndex ? "active" : ""}"
      data-carousel-slide="${index}"
      aria-hidden="${index !== carouselIndex}"
    >
      <div class="ganime-carousel-image ganime-carousel-image-placeholder ganime-carousel-welcome-art">
        <span class="ganime-carousel-welcome-mark">GANIME</span>
        <span class="ganime-carousel-welcome-submark">ANIME UNIVERSE</span>
      </div>

      <div class="ganime-carousel-content">
        <span class="ganime-carousel-type">
          BIENVENIDO A GANIME
        </span>

        <h2 class="ganime-carousel-title">
          Bienvenido a GaNime
        </h2>

        <p class="ganime-carousel-summary">
          Tu anime te está esperando. Explora el catálogo,
          descubre nuevas historias y encuentra tu próximo
          anime favorito.
        </p>
      </div>
    </article>
  `;
}

function renderCarouselSlide(publication, index) {
  const image = safeImage(publication.imagen_url);
  const type = PUBLICATION_TYPES[publication.tipo];
  const title = publication.titulo || "Sin título";
  const summary = publication.resumen || "";
  const date = formatPublicationDate(getPublicationDate(publication));

  return `
    <article
      class="ganime-carousel-slide ${index === carouselIndex ? "active" : ""}"
      data-carousel-slide="${index}"
      aria-hidden="${index !== carouselIndex}"
    >
      <div class="ganime-carousel-image ${image ? "" : "ganime-carousel-image-placeholder"}">
        ${image ? `
          <img
            src="${escapeHTML(image)}"
            alt="${escapeHTML(title)}"
            loading="lazy"
            decoding="async"
            draggable="false"
          >
        ` : `
          <span>GANIME</span>
        `}
      </div>

      <div class="ganime-carousel-content">
        <span class="ganime-carousel-type">
          ${escapeHTML(type?.singular || "Novedad")}
          ${publication.destacado ? " · DESTACADO" : ""}
        </span>

        ${date ? `<span class="ganime-carousel-date">${escapeHTML(date)}</span>` : ""}

        <h2 class="ganime-carousel-title">
          ${escapeHTML(title)}
        </h2>

        ${summary ? `
          <p class="ganime-carousel-summary">
            ${escapeHTML(summary)}
          </p>
        ` : ""}

        <button
          class="ganime-carousel-read-more"
          type="button"
          data-action="open-publication"
          data-id="${escapeHTML(publication.id)}"
        >
          Leer más →
        </button>
      </div>
    </article>
  `;
}

function renderCarouselIndicators(items) {
  if (items.length <= 1) return "";

  return `
    <div class="ganime-carousel-indicators" aria-label="Seleccionar contenido">
      ${items.map((item, index) => {
        const label = item.kind === "welcome"
          ? "Mostrar bienvenida"
          : `Mostrar publicación ${index}`;

        return `
          <button
            class="ganime-carousel-indicator ${index === carouselIndex ? "active" : ""}"
            type="button"
            data-carousel-go="${index}"
            aria-label="${label}"
            aria-current="${index === carouselIndex ? "true" : "false"}"
          ></button>
        `;
      }).join("")}
    </div>
  `;
}

// ============================================================
// TEMPORIZADOR AUTOMÁTICO DEL CARRUSEL
// ============================================================

function stopCarousel() {
  if (carouselTimer !== null) {
    window.clearInterval(carouselTimer);
    carouselTimer = null;
  }
}

function startCarousel() {
  stopCarousel();

  const total = getCarouselItems().length;

  if (total <= 1) return;

  carouselTimer = window.setInterval(() => {
    changeCarouselSlide(1);
  }, CAROUSEL_INTERVAL);
}

function restartCarouselTimer() {
  startCarousel();
}

// ============================================================
// ARRASTRE MANUAL DEL CARRUSEL
// ============================================================

function initializeCarouselDrag(container) {
  const track = $("#ganime-carousel-track", container);

  if (!track) return;

  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerCurrentX = 0;
  let pointerActive = false;
  let dragging = false;
  let suppressNextClick = false;
  let pointerId = null;
  let containerWidth = 0;

  const dragThreshold = () => Math.max(50, containerWidth * 0.15);

  function resetDragStyles() {
    track.classList.remove("is-dragging");
    track.style.transition =
      "transform 700ms cubic-bezier(.22,.61,.36,1)";
  }

  function finishDrag(event, cancelled = false) {
    if (!pointerActive) return;
    if (event && pointerId !== event.pointerId) return;

    pointerActive = false;

    const distance = pointerCurrentX - pointerStartX;
    const moved = Math.abs(distance);
    const wasDragging = dragging;

    dragging = false;

    const capturedPointerId = pointerId;
    pointerId = null;

    try {
      if (
        event &&
        track.hasPointerCapture &&
        track.hasPointerCapture(capturedPointerId)
      ) {
        track.releasePointerCapture(capturedPointerId);
      }
    } catch {
      // El navegador puede haber liberado la captura previamente.
    }

    resetDragStyles();

    if (cancelled) {
      updateCarouselPosition();
      return;
    }

    if (wasDragging && moved >= dragThreshold()) {
      suppressNextClick = true;

      if (distance < 0) {
        changeCarouselSlide(1);
      } else {
        changeCarouselSlide(-1);
      }

      restartCarouselTimer();

      window.setTimeout(() => {
        suppressNextClick = false;
      }, 350);

      return;
    }

    updateCarouselPosition();
  }

  track.addEventListener("pointerdown", event => {
    if (pointerActive) return;

    if (event.pointerType === "mouse" && event.button !== 0) return;

    if (
      event.target.closest(
        "button, a, input, select, textarea, [data-carousel-go]"
      )
    ) {
      return;
    }

    pointerActive = true;
    dragging = false;
    pointerId = event.pointerId;

    pointerStartX = event.clientX;
    pointerStartY = event.clientY;
    pointerCurrentX = event.clientX;
    containerWidth = container.clientWidth || track.clientWidth;

    try {
      track.setPointerCapture(event.pointerId);
    } catch {
      // El gesto seguirá funcionando mientras el puntero esté disponible.
    }
  });

  track.addEventListener("pointermove", event => {
    if (!pointerActive || event.pointerId !== pointerId) return;

    pointerCurrentX = event.clientX;

    const deltaX = pointerCurrentX - pointerStartX;
    const deltaY = event.clientY - pointerStartY;

    if (!dragging && Math.abs(deltaY) > Math.abs(deltaX)) {
      pointerActive = false;

      const capturedPointerId = pointerId;
      pointerId = null;

      try {
        if (track.hasPointerCapture(capturedPointerId)) {
          track.releasePointerCapture(capturedPointerId);
        }
      } catch {
        // Captura liberada por el navegador.
      }

      return;
    }

    if (
      !dragging &&
      Math.abs(deltaX) > 8 &&
      Math.abs(deltaX) > Math.abs(deltaY)
    ) {
      dragging = true;
      track.classList.add("is-dragging");
      track.style.transition = "none";
    }

    if (!dragging) return;

    event.preventDefault();

    const offset = carouselIndex * 100;

    track.style.transform =
      `translate3d(calc(-${offset}% + ${deltaX}px), 0, 0)`;
  });

  track.addEventListener("pointerup", event => {
    finishDrag(event);
  });

  track.addEventListener("pointercancel", event => {
    finishDrag(event, true);
  });

  track.addEventListener("lostpointercapture", event => {
    if (pointerActive) {
      finishDrag(event, true);
    }
  });

  container.addEventListener("click", event => {
    if (!suppressNextClick) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    suppressNextClick = false;
  }, true);
}

// ============================================================
// RENDERIZADO DEL CARRUSEL
// ============================================================

function renderPublications() {
  const container = ensurePublicationsContainer();

  const visible = getVisiblePublications();
  const items = getCarouselItems();

  stopCarousel();
  carouselIndex = 0;

  hideLegacyWelcome();

  container.classList.add("ganime-welcome-carousel");
  container.classList.remove("hidden");

  container.setAttribute("role", "region");
  container.setAttribute("aria-label", "Bienvenida y publicaciones de GaNime");

  container.innerHTML = `
    <div
      class="ganime-carousel-track"
      id="ganime-carousel-track"
      style="
        display:flex;
        width:100%;
        transition:transform 700ms cubic-bezier(.22,.61,.36,1);
        will-change:transform;
      "
    >
      ${renderWelcomeSlide(0)}

      ${visible.map((publication, index) =>
        renderCarouselSlide(publication, index + 1)
      ).join("")}
    </div>

    ${renderCarouselIndicators(items)}
  `;

  updateCarouselPosition();
  initializeCarouselDrag(container);
  startCarousel();
}

// ============================================================
// NAVEGACIÓN DEL CARRUSEL
// ============================================================

function updateCarouselPosition() {
  const track = $("#ganime-carousel-track");
  const slides = $$("[data-carousel-slide]");
  const indicators = $$("[data-carousel-go]");

  if (!track || !slides.length) return;

  track.style.transform =
    `translate3d(-${carouselIndex * 100}%, 0, 0)`;

  slides.forEach((slide, index) => {
    const active = index === carouselIndex;

    slide.classList.toggle("active", active);
    slide.setAttribute("aria-hidden", String(!active));
  });

  indicators.forEach((indicator, index) => {
    const active = index === carouselIndex;

    indicator.classList.toggle("active", active);
    indicator.setAttribute("aria-current", active ? "true" : "false");
  });
}

function changeCarouselSlide(direction) {
  const total = getCarouselItems().length;

  if (total <= 1) return;

  carouselIndex = (carouselIndex + direction + total) % total;

  updateCarouselPosition();
}

function goToCarouselSlide(index) {
  const total = getCarouselItems().length;

  if (!Number.isInteger(index) || index < 0 || index >= total) return;

  carouselIndex = index;

  updateCarouselPosition();
  restartCarouselTimer();
}

// ============================================================
// CARGAR PUBLICACIONES DESDE SUPABASE
// ============================================================

async function loadPublications() {
  try {
    const { data, error } = await db
      .from("publicaciones")
      .select("*")
      .eq("publicado", true)
      .order("destacado", { ascending: false })
      .order("fecha_publicacion", {
        ascending: false,
        nullsFirst: false
      });

    if (error) throw error;

    publicaciones = Array.isArray(data)
      ? data.filter(item =>
          ["evento", "informacion", "noticia"].includes(item.tipo)
        )
      : [];

    renderPublications();
    openPublicationFromURL();

  } catch (error) {
    console.error("GaNime - Error cargando publicaciones:", error);

    publicaciones = [];
    renderPublications();
  }
}

// ============================================================
// URL Y DETALLE DE PUBLICACIONES
// ============================================================

function getPublicationURL(publication) {
  const url = new URL(window.location.href);
  url.searchParams.set("publicacion", publication.slug);
  return url.href;
}

function openPublicationFromURL() {
  const params = new URLSearchParams(window.location.search);
  const slug = params.get("publicacion");

  if (!slug) return;

  const publication = publicaciones.find(
    item => String(item.slug) === String(slug)
  );

  if (publication && isPublicationVisible(publication)) {
    openPublication(publication.id, false);
  }
}

function openPublication(id, updateURL = true) {
  const publication = publicaciones.find(
    item => String(item.id) === String(id)
  );

  if (!publication || !isPublicationVisible(publication)) return;

  const modal = ensurePublicationModal();
  const detail = $("#publication-detail", modal);

  if (!detail) return;

  const type = PUBLICATION_TYPES[publication.tipo];
  const image = safeImage(publication.imagen_url);
  const date = formatPublicationDate(getPublicationDate(publication));
  const startDate = formatPublicationDate(publication.fecha_inicio, true);
  const endDate = formatPublicationDate(publication.fecha_fin, true);

  const content = escapeHTML(publication.contenido || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n/g, "<br>");

  detail.innerHTML = `
    <div class="publication-detail">

      ${image ? `
        <div class="publication-detail-image">
          <img src="${escapeHTML(image)}"
            alt="${escapeHTML(publication.titulo || "Publicación")}"
            decoding="async">
        </div>
      ` : ""}

      <div class="publication-detail-content">

        <div class="publication-detail-labels">
          <span class="publication-type-label">
            ${escapeHTML(type?.singular || "Publicación")}
          </span>

          ${publication.destacado
            ? `<span class="publication-featured-label">DESTACADO</span>`
            : ""}
        </div>

        <h2 id="publication-detail-title">
          ${escapeHTML(publication.titulo || "Sin título")}
        </h2>

        ${date ? `
          <p class="publication-detail-date">
            ${escapeHTML(date)}
          </p>
        ` : ""}

        ${publication.tipo === "evento" && startDate ? `
          <div class="publication-event-dates">
            <p><strong>Inicio:</strong> ${escapeHTML(startDate)}</p>
            ${endDate ? `
              <p><strong>Finalización:</strong> ${escapeHTML(endDate)}</p>
            ` : ""}
          </div>
        ` : ""}

        ${publication.ubicacion ? `
          <p class="publication-location">
            <strong>Ubicación:</strong>
            ${escapeHTML(publication.ubicacion)}
          </p>
        ` : ""}

        ${publication.resumen ? `
          <p class="publication-detail-summary">
            ${escapeHTML(publication.resumen)}
          </p>
        ` : ""}

        <div class="publication-detail-body">
          ${content}
        </div>

        <button class="secondary-button publication-share-button"
          type="button" data-action="share-publication"
          data-id="${escapeHTML(publication.id)}">
          Compartir publicación
        </button>

      </div>
    </div>
  `;

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");

  if (updateURL && publication.slug) {
    const url = getPublicationURL(publication);

    window.history.pushState(
      { publication: publication.slug },
      "",
      url
    );
  }
}

async function sharePublication(id) {
  const publication = publicaciones.find(
    item => String(item.id) === String(id)
  );

  if (!publication) return;

  const url = getPublicationURL(publication);

  const shareData = {
    title: publication.titulo || "GaNime",
    text: publication.resumen || publication.titulo ||
      "Mira esta publicación de GaNime.",
    url
  };

  try {
    if (navigator.share) {
      await navigator.share(shareData);
      return;
    }

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      showToast("Enlace copiado. Ya puedes compartirlo.");
      return;
    }

    window.prompt("Copia este enlace para compartir:", url);

  } catch (error) {
    if (error?.name !== "AbortError") {
      console.error("GaNime - Error compartiendo publicación:", error);
      showToast("No se pudo compartir la publicación.");
    }
  }
}

function closePublication(updateURL = true) {
  const modal = $("#publication-modal");
  if (!modal) return;

  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");

  if (
    updateURL &&
    new URLSearchParams(window.location.search).has("publicacion")
  ) {
    const url = new URL(window.location.href);
    url.searchParams.delete("publicacion");

    window.history.pushState({}, "", url);
  }

  updateModalState();
}

// ============================================================
// IMÁGENES: MANEJO DE ERRORES
// ============================================================

function initializeImageHandling() {
  document.addEventListener("error", event => {
    const image = event.target;

    if (!(image instanceof HTMLImageElement)) return;
    if (image.dataset.fallbackApplied === "true") return;

    image.dataset.fallbackApplied = "true";

    const placeholder = document.createElement("div");
    placeholder.className = "image-placeholder";
    placeholder.textContent = "ア";

    if (
      image.parentElement?.classList.contains("anime-card-image") ||
      image.parentElement?.classList.contains("cart-item-image") ||
      image.parentElement?.classList.contains("anime-saga-image")
    ) {
      image.replaceWith(placeholder);
      return;
    }

    if (image.parentElement?.classList.contains("anime-detail-cover")) {
      image.replaceWith(placeholder);
    }
  }, true);
}

// ============================================================
// CARGAR ANIMES
// ============================================================

async function loadAnimes() {
  const grid = $("#anime-grid");

  if (grid) {
    grid.innerHTML = `<div class="loading-state">Cargando catálogo...</div>`;
  }

  $("#retry-loading")?.removeEventListener("click", loadAnimes);

  try {
    const { data, error } = await db
      .from("animes")
      .select("*")
      .eq("activo", true)
      .order("created_at", { ascending: false });

    if (error) throw error;

    animes = Array.isArray(data) ? data : [];

    refreshCartData();
    populateGenres();
    applyFilters();
    renderFeatured();
    renderRecent();
    renderFavorites();
    renderCart();

    if (animes.length === 0) {
      showToast("Todavía no hay animes publicados.");
    }

  } catch (error) {
    console.error("GaNime - Error cargando animes:", error);

    if (grid) {
      grid.innerHTML = `
        <div class="empty-state">
          <span>!</span>
          <h3>No se pudo cargar el catálogo</h3>
          <p>${escapeHTML(error?.message ||
            "Comprueba tu conexión e inténtalo nuevamente.")}</p>
          <button class="secondary-button" id="retry-loading">
            Reintentar
          </button>
        </div>
      `;

      $("#retry-loading")?.addEventListener("click", loadAnimes);
    }

    showToast("Error al conectar con el catálogo.");
  }
}

// ============================================================
// GÉNEROS
// ============================================================

function populateGenres() {
  const select = $("#genre-filter");
  if (!select) return;

  const previousValue = select.value;

  const genres = [
    ...new Set(
      animes.flatMap(anime =>
        Array.isArray(anime.categorias)
          ? anime.categorias.filter(
              genre => typeof genre === "string" && genre.trim()
            )
          : []
      )
    )
  ].sort((a, b) => a.localeCompare(b, "es"));

  select.innerHTML = `
    <option value="">Todos los géneros</option>
    ${genres.map(genre => `
      <option value="${escapeHTML(genre)}">
        ${escapeHTML(genre)}
      </option>
    `).join("")}
  `;

  if (genres.includes(previousValue)) {
    select.value = previousValue;
  }
}

// ============================================================
// FILTROS Y BÚSQUEDA
// ============================================================

function applyFilters() {
  const searchEnabled = CONFIG.catalogo?.busquedaActiva !== false;

  const search = searchEnabled
    ? normalize($("#search-input")?.value || "")
    : "";

  const genre = $("#genre-filter")?.value || "";
  const sort = $("#sort-filter")?.value ||
    CONFIG.catalogo?.ordenInicial || "recientes";

  const selectedType = getSelectedType();

  filteredAnimes = animes.filter(anime => {
    const matchesType =
      selectedType === "todos" || getAnimeType(anime) === selectedType;

    const matchesGenre =
      !genre || getAnimeGenres(anime).includes(genre);

    const searchable = normalize([
      anime.titulo,
      anime.descripcion,
      anime.estudio,
      anime.creador,
      anime.saga_name,
      ...(Array.isArray(anime.aliases) ? anime.aliases : []),
      ...getAnimeGenres(anime)
    ].filter(Boolean).join(" "));

    return matchesType &&
      matchesGenre &&
      (!search || searchable.includes(search));
  });

  switch (sort) {
    case "valoracion":
      filteredAnimes.sort((a, b) =>
        (Number(b.valoracion) || 0) - (Number(a.valoracion) || 0)
      );
      break;

    case "nombre":
      filteredAnimes.sort((a, b) =>
        String(a.titulo || "").localeCompare(
          String(b.titulo || ""),
          "es"
        )
      );
      break;

    case "antiguos":
      filteredAnimes.sort((a, b) =>
        getTimestamp(a.created_at) - getTimestamp(b.created_at)
      );
      break;

    default:
      filteredAnimes.sort((a, b) =>
        getTimestamp(b.created_at) - getTimestamp(a.created_at)
      );
  }

  currentPage = 1;
  renderCatalog();
}

// ============================================================
// NORMALIZACIÓN DE TIPOS
// ============================================================

function getAnimeType(anime) {
  const type = normalize(anime?.tipo || "serie");

  const equivalences = {
    tv: "serie",
    series: "serie",
    serie: "serie",
    television: "serie",
    "television series": "serie",
    movie: "pelicula",
    movies: "pelicula",
    film: "pelicula",
    pelicula: "pelicula",
    peliculas: "pelicula",
    ova: "ova",
    ovas: "ova",
    ona: "ona",
    onas: "ona",
    special: "especial",
    specials: "especial",
    especial: "especial",
    especiales: "especial"
  };

  return equivalences[type] || type;
}

function getSelectedType() {
  const type = normalize(currentType);

  const equivalences = {
    todos: "todos",
    tv: "serie",
    series: "serie",
    serie: "serie",
    movie: "pelicula",
    movies: "pelicula",
    film: "pelicula",
    pelicula: "pelicula",
    peliculas: "pelicula",
    ova: "ova",
    ovas: "ova",
    ona: "ona",
    onas: "ona",
    special: "especial",
    especial: "especial",
    especiales: "especial"
  };

  return equivalences[type] || type;
}

function getAnimeGenres(anime) {
  return Array.isArray(anime?.categorias)
    ? anime.categorias.filter(genre => typeof genre === "string")
    : [];
}

// ============================================================
// TARJETAS DE ANIME
// ============================================================

function createAnimeCard(anime, compact = false) {
  const image = getImage(anime);
  const favorite = isFavorite(anime.id);
  const rating = formatRating(anime.valoracion);
  const style = getAnimeCardStyle(anime);
  const title = anime.titulo || "Sin título";

  return `
    <article
      class="anime-card ${compact ? "compact-card" : ""}"
      data-anime-id="${escapeHTML(anime.id)}"
      ${style ? `style="${escapeHTML(style)}"` : ""}
    >
      <button
        class="anime-card-main"
        data-action="open-anime"
        data-id="${escapeHTML(anime.id)}"
        aria-label="Ver información de ${escapeHTML(title)}"
        type="button"
      >
        <div class="anime-card-image">
          ${image ? `
            <img src="${escapeHTML(image)}"
              alt="${escapeHTML(title)}"
              loading="lazy" decoding="async">
          ` : `<div class="image-placeholder">ア</div>`}

          ${anime.destacado
            ? '<span class="anime-badge">DESTACADO</span>'
            : ""}
        </div>

        <div class="anime-card-info">
          <h3>${escapeHTML(title)}</h3>

          <div class="anime-card-meta">
            <span>${escapeHTML(getAnimeYear(anime))}</span>
            <span class="anime-card-rating">★ ${rating}</span>
          </div>

          <span class="anime-card-type">
            ${escapeHTML(anime.tipo || "Serie")}
          </span>

          ${renderAnimeAdditionalInfo(anime, false)}
        </div>
      </button>

      <div class="anime-card-actions">
        <button
          class="card-favorite-button ${favorite ? "is-favorite" : ""}"
          data-action="toggle-favorite"
          data-id="${escapeHTML(anime.id)}"
          aria-label="${favorite
            ? "Quitar de favoritos"
            : "Agregar a favoritos"}"
          aria-pressed="${favorite}"
          title="${favorite ? "Quitar de favoritos" : "Me gusta"}"
          type="button"
        >${favorite ? "♥" : "♡"}</button>

        <button
          class="card-add-button"
          data-action="add-cart"
          data-id="${escapeHTML(anime.id)}"
          aria-label="Agregar a mis pedidos"
          title="Agregar a mis pedidos"
          type="button"
        >＋</button>
      </div>
    </article>
  `;
}

// ============================================================
// CATÁLOGO PRINCIPAL
// ============================================================

function renderCatalog() {
  const grid = $("#anime-grid");
  const empty = $("#empty-state");
  const count = $("#catalog-count");
  const loadMore = $("#load-more");

  if (!grid) return;

  const total = filteredAnimes.length;
  const visible = filteredAnimes.slice(0, currentPage * PAGE_SIZE);

  if (count) {
    count.textContent =
      `${total} ${total === 1 ? "anime encontrado" : "animes encontrados"}`;
  }

  grid.innerHTML = visible.map(anime => createAnimeCard(anime)).join("");

  empty?.classList.toggle("hidden", total !== 0);
  loadMore?.classList.toggle("hidden", visible.length >= total);
}

// ============================================================
// DESTACADOS
// ============================================================

function renderFeatured() {
  const list = $("#featured-list");
  const section = $("#featured-section");

  if (!list) return;

  if (CONFIG.catalogo?.mostrarDestacados === false) {
    section?.classList.add("hidden");
    return;
  }

  const featured = animes.filter(anime => anime.destacado === true);

  list.innerHTML = featured
    .map(anime => createAnimeCard(anime, true))
    .join("");

  section?.classList.toggle("hidden", featured.length === 0);
}

// ============================================================
// RECIENTES
// ============================================================

function renderRecent() {
  const list = $("#recent-list");
  const section = $("#recent-section");

  if (!list) return;

  if (CONFIG.catalogo?.mostrarRecientes === false) {
    section?.classList.add("hidden");
    return;
  }

  const recent = [...animes]
    .sort((a, b) =>
      getTimestamp(b.created_at) - getTimestamp(a.created_at)
    )
    .slice(0, 10);

  list.innerHTML = recent
    .map(anime => createAnimeCard(anime, true))
    .join("");

  section?.classList.toggle("hidden", recent.length === 0);
}

// ============================================================
// MIS FAVORITOS
// ============================================================

function ensureFavoritesSection() {
  let section = $("#favorites-section");

  if (section) return section;

  section = document.createElement("section");
  section.id = "favorites-section";
  section.className = "favorites-section";

  const home = $("#home-view");

  if (home) {
    home.appendChild(section);
  } else {
    const catalog = $("#catalog-section");

    if (catalog?.parentElement) {
      catalog.parentElement.insertBefore(section, catalog);
    } else {
      const main = $("main") || document.body;
      main.appendChild(section);
    }
  }

  return section;
}

function renderFavorites() {
  const section = ensureFavoritesSection();

  const favoriteAnimes = favorites
    .map(id => animes.find(anime => String(anime.id) === String(id)))
    .filter(Boolean);

  if (!favoriteAnimes.length) {
    section.innerHTML = `
      <div class="favorites-inner">
        <div class="favorites-heading">
          <div>
            <span class="eyebrow">TU COLECCIÓN PERSONAL</span>
            <h2>♥ Mis favoritos</h2>
            <p>Los animes que marques con «Me gusta» aparecerán aquí.</p>
          </div>
        </div>

        <div class="favorites-empty">
          <span class="favorites-empty-icon">♡</span>
          <p>Todavía no tienes animes favoritos.</p>
          <span>Explora el catálogo y pulsa el corazón de tus animes preferidos.</span>
        </div>
      </div>
    `;

    section.classList.remove("hidden");
    return;
  }

  section.innerHTML = `
    <div class="favorites-inner">
      <div class="favorites-heading">
        <div>
          <span class="eyebrow">TU COLECCIÓN PERSONAL</span>
          <h2>♥ Mis favoritos</h2>
          <p>
            ${favoriteAnimes.length}
            ${favoriteAnimes.length === 1
              ? "anime guardado"
              : "animes guardados"}
          </p>
        </div>

        <span class="favorites-count">${favoriteAnimes.length}</span>
      </div>

      <div class="favorites-list anime-horizontal-list">
        ${favoriteAnimes
          .map(anime => createAnimeCard(anime, true))
          .join("")}
      </div>
    </div>
  `;

  section.classList.remove("hidden");
}

// ============================================================
// CONTROL DE MODALES
// ============================================================

function updateModalState() {
  const animeModal = $("#anime-modal");
  const cartModal = $("#cart-modal");
  const publicationModal = $("#publication-modal");

  const animeOpen = animeModal &&
    !animeModal.classList.contains("hidden");

  const cartIsPage = cartModal?.classList.contains("cart-page-view");

  const cartOpen = cartModal &&
    !cartIsPage &&
    !cartModal.classList.contains("hidden");

  const publicationOpen = publicationModal &&
    !publicationModal.classList.contains("hidden");

  document.body.classList.toggle(
    "modal-open",
    Boolean(animeOpen || cartOpen || publicationOpen)
  );
}

// ============================================================
// FICHA DEL ANIME
// ============================================================

function openAnime(id) {
  const anime = animes.find(item => String(item.id) === String(id));
  if (!anime) return;

  const modal = $("#anime-modal");
  const detail = $("#anime-detail");

  if (!modal || !detail) return;

  const image = getImage(anime);
  const genres = getAnimeGenres(anime);
  const favorite = isFavorite(anime.id);
  const colors = getAnimeColors(anime);
  const additionalInfo = getAnimeAdditionalInfo(anime);

  const seasons = Array.isArray(anime.seasons_data)
    ? anime.seasons_data
    : [];

  const downloads = Array.isArray(anime.downloads_data)
    ? anime.downloads_data
    : [];

  const description = String(anime.descripcion || "").trim();

  const detailStyle = [
    colors.background ? `--anime-detail-bg:${colors.background}` : "",
    colors.text ? `--anime-detail-text:${colors.text}` : "",
    colors.accent ? `--anime-detail-accent:${colors.accent}` : ""
  ].filter(Boolean).join(";");

  detail.innerHTML = `
    <div class="anime-detail"
      ${detailStyle ? `style="${escapeHTML(detailStyle)}"` : ""}>

      ${image ? `
        <div class="anime-detail-cover">
          <img class="anime-detail-cover-blur"
            src="${escapeHTML(image)}"
            alt="" aria-hidden="true" decoding="async">

          <img class="anime-detail-cover-image"
            src="${escapeHTML(image)}"
            alt="${escapeHTML(anime.titulo || "Portada del anime")}"
            decoding="async">
        </div>
      ` : ""}

      <div class="anime-detail-content">
        <span class="eyebrow">
          ${escapeHTML(anime.tipo || "Anime")}
        </span>

        <h2>${escapeHTML(anime.titulo || "Sin título")}</h2>

        <div class="anime-detail-meta">
          <span>${escapeHTML(getAnimeYear(anime))}</span>
          <span>★ ${formatRating(anime.valoracion)}</span>
          ${anime.estado
            ? `<span>${escapeHTML(anime.estado)}</span>`
            : ""}
        </div>

        ${renderAnimeAdditionalInfo(anime, false)}

        ${genres.length ? `
          <div class="anime-genres">
            ${genres.map(genre =>
              `<span>${escapeHTML(genre)}</span>`
            ).join("")}
          </div>
        ` : ""}

        ${description ? `
          <section class="anime-description">
            <h3>Sinopsis</h3>
            <p>${escapeHTML(description)}</p>
          </section>
        ` : ""}

        ${renderSagaSection(anime)}

        ${anime.estudio
          ? `<p><strong>Estudio:</strong> ${escapeHTML(anime.estudio)}</p>`
          : ""}

        ${anime.creador
          ? `<p><strong>Creador:</strong> ${escapeHTML(anime.creador)}</p>`
          : ""}

        ${anime.temporadas_totales
          ? `<p><strong>Temporadas:</strong> ${escapeHTML(anime.temporadas_totales)}</p>`
          : ""}

        ${anime.episodios_totales
          ? `<p><strong>Episodios:</strong> ${escapeHTML(anime.episodios_totales)}</p>`
          : ""}

        ${anime.episode_size ? `
          <p>
            <strong>Tamaño por capítulo:</strong>
            ${escapeHTML(anime.episode_size)}
          </p>
        ` : ""}

        ${anime.total_size ? `
          <p>
            <strong>Tamaño total:</strong>
            ${escapeHTML(anime.total_size)}
          </p>
        ` : ""}

        ${seasons.length ? `
          <div class="anime-seasons">
            <h3>Temporadas</h3>

            ${seasons.map((season, index) => `
              <div class="anime-season">
                <strong>
                  ${escapeHTML(
                    season.nombre ||
                    season.titulo ||
                    `Temporada ${index + 1}`
                  )}
                </strong>

                ${season.episodios
                  ? `<span>${escapeHTML(season.episodios)} episodios</span>`
                  : ""}
              </div>
            `).join("")}
          </div>
        ` : ""}

        ${downloads.length ? `
          <div class="anime-downloads">
            <h3>Descargas</h3>

            ${downloads.map((download, index) => {
              const url = safeImage(download?.url || download?.link || "");

              return url ? `
                <a class="secondary-button"
                  href="${escapeHTML(url)}"
                  target="_blank"
                  rel="noopener noreferrer">
                  ${escapeHTML(
                    download.nombre ||
                    download.titulo ||
                    `Descarga ${index + 1}`
                  )}
                </a>
              ` : "";
            }).join("")}
          </div>
        ` : ""}

        ${anime.download_link && safeImage(anime.download_link) ? `
          <a class="primary-button anime-main-download"
            href="${escapeHTML(safeImage(anime.download_link))}"
            target="_blank"
            rel="noopener noreferrer">
            Descargar anime →
          </a>
        ` : ""}

        <div class="anime-detail-actions">
          <button class="primary-button anime-detail-cart"
            data-action="add-cart"
            data-id="${escapeHTML(anime.id)}"
            type="button">
            ＋ Agregar a mis pedidos
          </button>

          <button
            class="secondary-button anime-detail-favorite
              ${favorite ? "is-favorite" : ""}"
            data-action="toggle-favorite"
            data-id="${escapeHTML(anime.id)}"
            aria-pressed="${favorite}"
            type="button">
            ${favorite ? "♥ En favoritos" : "♡ Me gusta"}
          </button>
        </div>
      </div>
    </div>
  `;

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  updateModalState();
}

function closeAnimeModal() {
  const modal = $("#anime-modal");
  if (!modal) return;

  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");

  updateModalState();
}

// ============================================================
// FAVORITOS: ALMACENAMIENTO Y ACCIONES
// ============================================================

function loadFavorites() {
  const saved = readStorage(FAVORITES_STORAGE_KEY, []);

  if (!Array.isArray(saved)) return [];

  return [...new Set(saved.filter(item =>
    typeof item === "string" || typeof item === "number"
  ))];
}

function saveFavorites() {
  writeStorage(FAVORITES_STORAGE_KEY, favorites);
}

function toggleFavorite(id) {
  const anime = animes.find(item => String(item.id) === String(id));
  if (!anime) return;

  if (isFavorite(id)) {
    favorites = favorites.filter(
      item => String(item) !== String(id)
    );

    showToast("Anime eliminado de favoritos.");
  } else {
    favorites.push(id);
    showToast("Anime agregado a favoritos.");
  }

  saveFavorites();

  renderCatalog();
  renderFeatured();
  renderRecent();
  renderFavorites();

  const modal = $("#anime-modal");

  if (modal && !modal.classList.contains("hidden")) {
    openAnime(id);
  }
}

// ============================================================
// PEDIDOS / CARRITO
// ============================================================

// Obtiene el nombre de la temporada o parte, si existe.
function getAnimePartLabel(anime) {
  if (!anime) return "";

  const fields = [
    "nombre_temporada",
    "season_name",
    "temporada",
    "season",
    "nombre_parte",
    "parte_nombre",
    "parte",
    "part",
    "numero_temporada",
    "season_number"
  ];

  for (const field of fields) {
    const value = anime[field];

    if (value === null || value === undefined || value === "") {
      continue;
    }

    if (typeof value === "number" || /^\d+$/.test(String(value).trim())) {
      const number = Number(value);

      if (Number.isFinite(number) && number > 0) {
        return `Temporada ${number}`;
      }
    }

    const label = String(value).trim();

    if (label) return label;
  }

  return "";
}

// Construye el título que se muestra en el carrito y WhatsApp.
function getCartDisplayTitle(item) {
  const title = String(item?.titulo || "Anime").trim();
  const part = String(item?.temporada || "").trim();

  if (!part) return title;

  if (normalize(title).includes(normalize(part))) {
    return title;
  }

  return `${title} — ${part}`;
}

function normalizeCartItem(item) {
  return {
    id: item.id,
    titulo: String(item.titulo || "Anime"),
    temporada: String(item.temporada || ""),
    portada_url: safeImage(item.portada_url || ""),
    tipo: String(item.tipo || "Anime"),
    episode_size: String(item.episode_size || ""),
    total_size: String(item.total_size || "")
  };
}

function loadCart() {
  const saved = readStorage(CART_STORAGE_KEY, []);

  if (!Array.isArray(saved)) return [];

  const uniqueItems = [];

  for (const item of saved) {
    if (
      !item ||
      (typeof item.id !== "string" && typeof item.id !== "number")
    ) {
      continue;
    }

    if (
      uniqueItems.some(
        existing => String(existing.id) === String(item.id)
      )
    ) {
      continue;
    }

    uniqueItems.push(normalizeCartItem(item));
  }

  return uniqueItems;
}

function refreshCartData() {
  cart = cart.map(item => {
    const anime = animes.find(
      entry => String(entry.id) === String(item.id)
    );

    if (!anime) return item;

    return normalizeCartItem({
      id: anime.id,
      titulo: anime.titulo || item.titulo,
      temporada: getAnimePartLabel(anime) || item.temporada,
      portada_url: getImage(anime) || item.portada_url,
      tipo: anime.tipo || item.tipo,
      episode_size: anime.episode_size || item.episode_size,
      total_size: anime.total_size || item.total_size
    });
  });

  writeStorage(CART_STORAGE_KEY, cart);
}

function saveCart() {
  writeStorage(CART_STORAGE_KEY, cart);
  renderCart();
}

function addToCart(id) {
  const anime = animes.find(item => String(item.id) === String(id));
  if (!anime) return;

  const alreadyExists = cart.some(
    item => String(item.id) === String(id)
  );

  if (alreadyExists) {
    showToast("Este anime ya está en tus pedidos.");
    return;
  }

  cart.push(normalizeCartItem({
    id: anime.id,
    titulo: anime.titulo || "Sin título",
    temporada: getAnimePartLabel(anime),
    portada_url: getImage(anime),
    tipo: anime.tipo || "Anime",
    episode_size: anime.episode_size || "",
    total_size: anime.total_size || ""
  }));

  saveCart();
  showToast("Anime agregado a tus pedidos.");
}

function removeFromCart(id) {
  const previousLength = cart.length;

  cart = cart.filter(
    item => String(item.id) !== String(id)
  );

  if (cart.length === previousLength) return;

  saveCart();
  showToast("Anime eliminado de tus pedidos.");
}

function clearCart() {
  if (!cart.length) {
    showToast("El carrito ya está vacío.");
    return;
  }

  cart = [];
  saveCart();
  showToast("Se han eliminado todos los animes del carrito.");
}

function renderCart() {
  const list = $("#cart-items");
  const summary = $("#cart-summary");
  const count = $("#cart-count");

  if (count) count.textContent = cart.length;
  if (!list || !summary) return;

  if (cart.length === 0) {
    list.innerHTML = `
      <div class="empty-state cart-empty-state">
        <span>♡</span>
        <h3>Tu carrito está vacío</h3>
        <p>
          Agrega los animes que quieras descargar y aquí aparecerá
          el resumen de tu pedido.
        </p>
      </div>
    `;

    summary.innerHTML = "";
    return;
  }

  list.innerHTML = cart.map(item => {
    const image = safeImage(item.portada_url);
    const displayTitle = getCartDisplayTitle(item);
    const totalSize = item.total_size || "No especificado";

    return `
      <article
        class="cart-item"
        data-action="open-anime"
        data-id="${escapeHTML(item.id)}"
        role="button"
        tabindex="0"
        aria-label="Abrir ficha de ${escapeHTML(displayTitle)}"
      >
        <div class="cart-item-image">
          ${image
            ? `<img src="${escapeHTML(image)}"
                alt="${escapeHTML(displayTitle)}"
                loading="lazy" decoding="async">`
            : `<div class="image-placeholder">ア</div>`
          }
        </div>

        <div class="cart-item-info">
          <h3>${escapeHTML(displayTitle)}</h3>

          <span class="cart-item-type">
            ${escapeHTML(item.tipo || "Anime")}
          </span>
        </div>

        <div class="cart-item-size">
          <strong>${escapeHTML(totalSize)}</strong>
        </div>

        <button class="cart-remove-button"
          data-action="remove-cart"
          data-id="${escapeHTML(item.id)}"
          aria-label="Eliminar ${escapeHTML(displayTitle)}"
          title="Eliminar del pedido"
          type="button">×</button>
      </article>
    `;
  }).join("");

  const totalSize = getTotalCartSize();
  const knownSizes = getCartSizeCount();
  const missingSizes = cart.length - knownSizes;

  summary.innerHTML = `
    <div class="cart-summary-details">
      <div class="cart-summary-row">
        <span>Animes seleccionados</span>
        <strong>${cart.length}</strong>
      </div>

      <div class="cart-summary-row cart-total-size">
        <span>Tamaño total</span>
        <strong>
          ${knownSizes ? formatFileSize(totalSize) : "Sin datos"}
        </strong>
      </div>

      ${missingSizes > 0 ? `
        <p class="cart-size-warning">
          ${missingSizes} ${missingSizes === 1
            ? "anime no tiene tamaño total registrado"
            : "animes no tienen tamaño total registrado"}.
          El total solo incluye los tamaños disponibles.
        </p>
      ` : ""}
    </div>

    <button
      class="cart-clear-button"
      type="button"
      data-action="clear-cart"
    >
      Vaciar carrito
    </button>
  `;
}

function openCart() {
  renderCart();

  const modal = $("#cart-modal");

  if (modal?.classList.contains("cart-page-view")) {
    if (window.GaNimeNavigation?.goTo) {
      window.GaNimeNavigation.goTo("pedidos");
    } else {
      modal.classList.remove("hidden");
      modal.setAttribute("aria-hidden", "false");
    }

    updateModalState();
    return;
  }

  if (!modal) return;

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");

  updateModalState();
}

function closeCart() {
  const modal = $("#cart-modal");
  if (!modal) return;

  if (modal.classList.contains("cart-page-view")) {
    if (window.GaNimeNavigation?.goTo) {
      window.GaNimeNavigation.goTo("inicio");
    } else {
      modal.classList.add("hidden");
      modal.setAttribute("aria-hidden", "true");
    }

    updateModalState();
    return;
  }

  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");

  updateModalState();
}

// ============================================================
// WHATSAPP
// ============================================================

function sendWhatsAppOrder() {
  if (!cart.length) {
    showToast("Primero agrega algún anime a tus pedidos.");
    return;
  }

  const phone = String(CONFIG.whatsapp?.numero || "")
    .replace(/\D/g, "");

  if (!phone) {
    showToast("No hay un número de WhatsApp configurado.");
    return;
  }

  const now = new Date();

  const formattedDate = new Intl.DateTimeFormat("es", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(now);

  const separator = "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━";

  const animeDetails = cart.map((item, index) => {
    const details = [
      `*${index + 1}. ${getCartDisplayTitle(item)}*`,
      `   Tipo: ${item.tipo || "Anime"}`,
      item.episode_size
        ? `   Tamaño por capítulo: ${item.episode_size}`
        : "",
      `   Tamaño total: ${item.total_size || "No especificado"}`
    ].filter(Boolean);

    return details.join("\n");
  });

  const knownSizes = getCartSizeCount();
  const totalSize = getTotalCartSize();

  const totalSizeText = knownSizes
    ? formatFileSize(totalSize)
    : "No disponible";

  const initialMessage = String(
    CONFIG.whatsapp?.mensajeInicial || ""
  ).trim();

  const message = [
    "*NUEVA SOLICITUD - GANIME*",
    formattedDate,
    separator,
    "",
    ...(initialMessage ? [initialMessage, ""] : []),
    "*DETALLE DE LOS ANIMES SOLICITADOS*",
    "",
    ...animeDetails.flatMap((detail, index) => [
      detail,
      ...(index < animeDetails.length - 1 ? [""] : [])
    ]),
    "",
    separator,
    "",
    "*RESUMEN DE LA SOLICITUD*",
    "",
    `   Animes solicitados: ${cart.length}`,
    `   Espacio total: ${totalSizeText}`,
    "",
    separator,
    "",
    "¡Solicitud enviada!",
    "Gracias por elegir GaNime.",
    "Te responderemos lo antes posible.",
    "",
    "*¡Disfruta del anime!* 🍥"
  ].join("\n");

  const url =
    `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  const whatsappWindow = window.open(
    url,
    "_blank",
    "noopener,noreferrer"
  );

  if (!whatsappWindow) {
    showToast(
      "No se pudo abrir WhatsApp. Comprueba el bloqueo de ventanas emergentes."
    );
  }
}

// ============================================================
// TEMA
// ============================================================

function initializeTheme() {
  const saved = readThemeStorage();

  const shouldUseLightTheme =
    saved === "light" ||
    (saved !== "dark" && CONFIG.apariencia?.temaInicial === "claro");

  document.body.classList.toggle(
    "light-theme",
    shouldUseLightTheme
  );
}

function toggleTheme() {
  document.body.classList.toggle("light-theme");

  const theme = document.body.classList.contains("light-theme")
    ? "light"
    : "dark";

  writeThemeStorage(theme);
}

// ============================================================
// BUSCADOR
// ============================================================

function openSearch() {
  if (CONFIG.catalogo?.busquedaActiva === false) {
    showToast("La búsqueda está desactivada.");
    return;
  }

  const section = $("#search-section");
  const input = $("#search-input");

  if (!section || !input) return;

  if (window.GaNimeNavigation?.goTo) {
    window.GaNimeNavigation.goTo("catalogo");
  }

  section.classList.add("visible");

  section.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  window.setTimeout(() => {
    input.focus({ preventScroll: true });
  }, 250);
}

// ============================================================
// NAVEGACIÓN
// ============================================================

function navigate(section) {
  const validViews = ["inicio", "catalogo", "pedidos"];

  if (validViews.includes(section) && window.GaNimeNavigation?.goTo) {
    window.GaNimeNavigation.goTo(section);
    return;
  }

  $$(".nav-item").forEach(item => {
    item.classList.toggle(
      "active",
      item.dataset.nav === section
    );
  });

  const destinations = {
    inicio: "#publications-section",
    catalogo: "#catalog-section",
    novedades: "#publications-section",
    favoritos: "#favorites-section"
  };

  if (section === "pedidos") {
    openCart();
    return;
  }

  if (section === "buscar") {
    openSearch();
    return;
  }

  const destination = destinations[section];

  if (destination) {
    $(destination)?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
}

// ============================================================
// EVENTOS
// ============================================================

function bindEvents() {
  if (CONFIG.catalogo?.busquedaActiva !== false) {
    $("#search-input")?.addEventListener("input", applyFilters);

    $("#clear-search")?.addEventListener("click", () => {
      const input = $("#search-input");
      if (!input) return;

      input.value = "";
      applyFilters();
      input.focus();
    });

    $("#search-toggle")?.addEventListener("click", openSearch);
  }

  $("#theme-toggle")?.addEventListener("click", toggleTheme);

  $("#genre-filter")?.addEventListener("change", applyFilters);
  $("#sort-filter")?.addEventListener("change", applyFilters);

  $("#type-filters")?.addEventListener("click", event => {
    const button = event.target.closest("[data-type]");
    if (!button) return;

    currentType = button.dataset.type || "todos";

    $$("#type-filters [data-type]").forEach(item => {
      item.classList.toggle(
        "active",
        normalize(item.dataset.type) === normalize(currentType)
      );
    });

    applyFilters();
  });

  $("#load-more")?.addEventListener("click", () => {
    const maxPages = Math.ceil(filteredAnimes.length / PAGE_SIZE);

    if (currentPage >= maxPages) return;

    currentPage++;
    renderCatalog();
  });

  $("#explore-button")?.addEventListener("click", () => {
    if (window.GaNimeNavigation?.goTo) {
      window.GaNimeNavigation.goTo("catalogo");
      return;
    }

    $("#catalog-section")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  });

  $("#footer-catalog-button")?.addEventListener("click", () => {
    window.GaNimeNavigation?.goTo("catalogo");
  });

  $("#cart-button")?.addEventListener("click", openCart);
  $("#whatsapp-order")?.addEventListener("click", sendWhatsAppOrder);

  $$("[data-close-modal]").forEach(button => {
    button.addEventListener("click", closeAnimeModal);
  });

  $$("[data-close-cart]").forEach(button => {
    button.addEventListener("click", closeCart);
  });

  $$(".bottom-navigation [data-nav]").forEach(button => {
    button.addEventListener("click", () => {
      navigate(button.dataset.nav);
    });
  });

  // Acciones generales de tarjetas, fichas, publicaciones y carrito.

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const { action, id } = button.dataset;

    // Vaciar carrito no necesita ID.
    if (action === "clear-cart") {
      event.preventDefault();
      event.stopPropagation();
      clearCart();
      return;
    }

    if (!id) return;

    switch (action) {
      case "open-anime":
        openAnime(id);
        break;

      case "add-cart":
        addToCart(id);
        break;

      case "remove-cart":
        event.preventDefault();
        event.stopPropagation();
        removeFromCart(id);
        break;

      case "toggle-favorite":
        toggleFavorite(id);
        break;

      case "open-publication":
        openPublication(id);
        break;

      case "share-publication":
        sharePublication(id);
        break;
    }
  });

  // Abrir anime desde las filas del carrito con Enter o espacio.

  document.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;

    const row = event.target.closest(
      '.cart-item[data-action="open-anime"]'
    );

    if (!row) return;

    // El botón de eliminar conserva su propia acción.
    if (event.target.closest("button")) return;

    event.preventDefault();
    openAnime(row.dataset.id);
  });

  // Indicadores del carrusel.

  document.addEventListener("click", event => {
    const indicator = event.target.closest("[data-carousel-go]");

    if (indicator) {
      goToCarouselSlide(Number(indicator.dataset.carouselGo));
    }
  });

  // Navegación atrás/adelante del navegador.

  window.addEventListener("popstate", () => {
    const slug = new URLSearchParams(
      window.location.search
    ).get("publicacion");

    if (slug) {
      const publication = publicaciones.find(
        item => String(item.slug) === String(slug)
      );

      if (publication) {
        openPublication(publication.id, false);
      }
    } else {
      closePublication(false);
    }
  });

  // Cerrar modales con Escape.

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;

    closeAnimeModal();
    closeCart();
    closePublication();
  });
}

// ============================================================
// INICIALIZACIÓN
// ============================================================

async function initializeApp() {
  const year = $("#current-year");

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  initializeTheme();
  initializeImageHandling();
  bindEvents();

  renderCart();
  renderFavorites();

  await Promise.allSettled([
    loadAnimes(),
    loadPublications()
  ]);
}

initializeApp();
