
"use strict";

// ============================================================
// GANIME - CATÁLOGO PÚBLICO
// ============================================================

import CONFIG from "./config.js";
import { db } from "./supabase.js";

const PAGE_SIZE = CONFIG.catalogo?.porPagina || 24;
const CART_STORAGE_KEY = "ganime_cart";
const THEME_STORAGE_KEY = "ganime_theme";

const $ = (selector, parent = document) =>
  parent.querySelector(selector);

const $$ = (selector, parent = document) =>
  [...parent.querySelectorAll(selector)];

let animes = [];
let filteredAnimes = [];
let currentType = "todos";
let currentPage = 1;
let cart = loadCart();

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
  if (!url) return "";

  try {
    const parsed = new URL(url, window.location.href);

    return ["http:", "https:"].includes(parsed.protocol)
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}

function getImage(anime) {
  return safeImage(anime.portada_url);
}

// ============================================================
// NORMALIZACIÓN DE TIPOS
// ============================================================

function getAnimeType(anime) {
  const type = normalize(anime.tipo || "serie");

  const equivalences = {
    "tv": "serie",
    "series": "serie",
    "serie": "serie",
    "television": "serie",
    "television series": "serie",

    "movie": "pelicula",
    "movies": "pelicula",
    "film": "pelicula",
    "pelicula": "pelicula",
    "peliculas": "pelicula",

    "ova": "ova",
    "ovas": "ova",

    "ona": "ona",
    "onas": "ona",

    "special": "especial",
    "specials": "especial",
    "especial": "especial",
    "especiales": "especial"
  };

  return equivalences[type] || type;
}

function getSelectedType() {
  const type = normalize(currentType);

  const equivalences = {
    "todos": "todos",
    "tv": "serie",
    "series": "serie",
    "serie": "serie",
    "movie": "pelicula",
    "movies": "pelicula",
    "film": "pelicula",
    "pelicula": "pelicula",
    "peliculas": "pelicula",
    "ova": "ova",
    "ovas": "ova",
    "special": "especial",
    "especial": "especial",
    "especiales": "especial"
  };

  return equivalences[type] || type;
}

function getAnimeGenres(anime) {
  return Array.isArray(anime.categorias)
    ? anime.categorias
    : [];
}

function formatRating(value) {
  const rating = Number(value);

  return Number.isFinite(rating) && rating > 0
    ? rating.toFixed(1)
    : "—";
}

function showToast(message, duration = 3000) {
  const container = $("#toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => toast.remove(), duration);
}

// ============================================================
// CARGAR ANIMES
// ============================================================

async function loadAnimes() {
  const grid = $("#anime-grid");

  if (grid) {
    grid.innerHTML = `
      <div class="loading-state">
        Cargando catálogo...
      </div>
    `;
  }

  try {
    const { data, error } = await db
      .from("animes")
      .select("*")
      .eq("activo", true)
      .order("created_at", { ascending: false });

    if (error) throw error;

    animes = Array.isArray(data) ? data : [];

    populateGenres();
    applyFilters();
    renderFeatured();
    renderRecent();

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
          <p>${escapeHTML(error.message || "Comprueba la conexión.")}</p>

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
    ...new Set(animes.flatMap(getAnimeGenres))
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
  const search = normalize($("#search-input")?.value || "");
  const genre = $("#genre-filter")?.value || "";
  const sort = $("#sort-filter")?.value ||
    CONFIG.catalogo?.ordenInicial ||
    "recientes";

  const selectedType = getSelectedType();

  filteredAnimes = animes.filter(anime => {
    const matchesType =
      selectedType === "todos" ||
      getAnimeType(anime) === selectedType;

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
      filteredAnimes.sort(
        (a, b) => Number(b.valoracion || 0) - Number(a.valoracion || 0)
      );
      break;

    case "nombre":
      filteredAnimes.sort(
        (a, b) => (a.titulo || "").localeCompare(b.titulo || "", "es")
      );
      break;

    case "antiguos":
      filteredAnimes.sort(
        (a, b) => new Date(a.created_at) - new Date(b.created_at)
      );
      break;

    default:
      filteredAnimes.sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at)
      );
  }

  currentPage = 1;
  renderCatalog();
}

// ============================================================
// TARJETAS
// ============================================================

function createAnimeCard(anime, compact = false) {
  const image = getImage(anime);

  return `
    <article
      class="anime-card ${compact ? "compact-card" : ""}"
      data-anime-id="${escapeHTML(anime.id)}"
    >

      <button
        class="anime-card-main"
        data-action="open-anime"
        data-id="${escapeHTML(anime.id)}"
      >

        <div class="anime-card-image">

          ${image
            ? `
              <img
                src="${escapeHTML(image)}"
                alt="${escapeHTML(anime.titulo)}"
                loading="lazy"
              >
            `
            : `
              <div class="image-placeholder">ア</div>
            `
          }

          ${anime.destacado
            ? '<span class="anime-badge">DESTACADO</span>'
            : ""
          }

        </div>

        <div class="anime-card-info">

          <h3>${escapeHTML(anime.titulo || "Sin título")}</h3>

          <div class="anime-card-meta">
            <span>${escapeHTML(anime.year || "Sin año")}</span>
            <span>★ ${formatRating(anime.valoracion)}</span>
          </div>

          <span class="anime-card-type">
            ${escapeHTML(anime.tipo || "Serie")}
          </span>

        </div>

      </button>

      <button
        class="card-add-button"
        data-action="add-cart"
        data-id="${escapeHTML(anime.id)}"
        aria-label="Agregar a mis pedidos"
      >
        ♡
      </button>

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

  const visible = filteredAnimes.slice(
    0,
    currentPage * PAGE_SIZE
  );

  if (count) {
    count.textContent =
      `${total} ${total === 1 ? "anime encontrado" : "animes encontrados"}`;
  }

  grid.innerHTML = visible
    .map(anime => createAnimeCard(anime))
    .join("");

  empty?.classList.toggle("hidden", total !== 0);

  loadMore?.classList.toggle(
    "hidden",
    visible.length >= total
  );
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

  const featured = animes.filter(anime => anime.destacado);

  list.innerHTML = featured
    .map(anime => createAnimeCard(anime, true))
    .join("");

  section?.classList.toggle(
    "hidden",
    featured.length === 0
  );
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
      new Date(b.created_at) - new Date(a.created_at)
    )
    .slice(0, 10);

  list.innerHTML = recent
    .map(anime => createAnimeCard(anime, true))
    .join("");

  section?.classList.toggle(
    "hidden",
    recent.length === 0
  );
}

// ============================================================
// FICHA DEL ANIME
// ============================================================

function openAnime(id) {
  const anime = animes.find(item => item.id === id);
  if (!anime) return;

  const modal = $("#anime-modal");
  const detail = $("#anime-detail");

  if (!modal || !detail) return;

  const image = getImage(anime);
  const genres = getAnimeGenres(anime);

  const seasons = Array.isArray(anime.seasons_data)
    ? anime.seasons_data
    : [];

  const downloads = Array.isArray(anime.downloads_data)
    ? anime.downloads_data
    : [];

  detail.innerHTML = `
    <div class="anime-detail">

      ${image ? `
        <div class="anime-detail-cover">
          <img
            src="${escapeHTML(image)}"
            alt="${escapeHTML(anime.titulo)}"
          >
        </div>
      ` : ""}

      <div class="anime-detail-content">

        <span class="eyebrow">
          ${escapeHTML(anime.tipo || "Anime")}
        </span>

        <h2>${escapeHTML(anime.titulo || "Sin título")}</h2>

        <div class="anime-detail-meta">
          <span>${escapeHTML(anime.year || "Sin año")}</span>
          <span>★ ${formatRating(anime.valoracion)}</span>

          ${anime.estado
            ? `<span>${escapeHTML(anime.estado)}</span>`
            : ""
          }
        </div>

        ${genres.length ? `
          <div class="anime-genres">
            ${genres.map(genre => `
              <span>${escapeHTML(genre)}</span>
            `).join("")}
          </div>
        ` : ""}

        ${anime.descripcion ? `
          <div class="anime-description">
            <h3>Sinopsis</h3>
            <p>${escapeHTML(anime.descripcion)}</p>
          </div>
        ` : ""}

        ${anime.estudio ? `
          <p>
            <strong>Estudio:</strong>
            ${escapeHTML(anime.estudio)}
          </p>
        ` : ""}

        ${anime.creador ? `
          <p>
            <strong>Creador:</strong>
            ${escapeHTML(anime.creador)}
          </p>
        ` : ""}

        ${anime.temporadas_totales ? `
          <p>
            <strong>Temporadas:</strong>
            ${escapeHTML(anime.temporadas_totales)}
          </p>
        ` : ""}

        ${anime.episodios_totales ? `
          <p>
            <strong>Episodios:</strong>
            ${escapeHTML(anime.episodios_totales)}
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
                  : ""
                }

              </div>
            `).join("")}

          </div>
        ` : ""}

        ${downloads.length ? `
          <div class="anime-downloads">
            <h3>Descargas</h3>

            ${downloads.map((download, index) => {
              const url = safeImage(
                download.url || download.link || ""
              );

              return url ? `
                <a
                  class="secondary-button"
                  href="${escapeHTML(url)}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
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
          <a
            class="primary-button anime-main-download"
            href="${escapeHTML(safeImage(anime.download_link))}"
            target="_blank"
            rel="noopener noreferrer"
          >
            Descargar anime →
          </a>
        ` : ""}

        <button
          class="secondary-button"
          data-action="add-cart"
          data-id="${escapeHTML(anime.id)}"
        >
          ♡ Agregar a mis pedidos
        </button>

      </div>
    </div>
  `;

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");

  document.body.classList.add("modal-open");
}

function closeAnimeModal() {
  const modal = $("#anime-modal");
  if (!modal) return;

  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");

  document.body.classList.remove("modal-open");
}

// ============================================================
// PEDIDOS
// ============================================================

function loadCart() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(CART_STORAGE_KEY)
    );

    return Array.isArray(saved) ? saved : [];

  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem(
    CART_STORAGE_KEY,
    JSON.stringify(cart)
  );

  renderCart();
}

function addToCart(id) {
  const anime = animes.find(item => item.id === id);
  if (!anime) return;

  if (!cart.some(item => item.id === id)) {
    cart.push({
      id: anime.id,
      titulo: anime.titulo,
      portada_url: anime.portada_url || ""
    });

    saveCart();

    showToast("Anime agregado a tus pedidos.");

  } else {
    showToast("Este anime ya está en tus pedidos.");
  }
}

function removeFromCart(id) {
  cart = cart.filter(item => item.id !== id);
  saveCart();
}

function renderCart() {
  const list = $("#cart-items");
  const summary = $("#cart-summary");
  const count = $("#cart-count");

  if (count) {
    count.textContent = cart.length;
  }

  if (!list || !summary) return;

  if (cart.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <span>♡</span>
        <h3>No tienes pedidos</h3>
        <p>Agrega los animes que te interesen.</p>
      </div>
    `;

    summary.innerHTML = "";
    return;
  }

  list.innerHTML = cart.map(item => `
    <div class="cart-item">

      <div>
        <strong>${escapeHTML(item.titulo)}</strong>
      </div>

      <button
        data-action="remove-cart"
        data-id="${escapeHTML(item.id)}"
        aria-label="Eliminar"
      >
        ×
      </button>

    </div>
  `).join("");

  summary.innerHTML = `
    <p>
      ${cart.length}
      ${cart.length === 1
        ? "anime seleccionado"
        : "animes seleccionados"
      }
    </p>
  `;
}

function openCart() {
  const modal = $("#cart-modal");
  if (!modal) return;

  renderCart();

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");

  document.body.classList.add("modal-open");
}

function closeCart() {
  const modal = $("#cart-modal");
  if (!modal) return;

  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");

  document.body.classList.remove("modal-open");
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

  const lines = cart.map((item, index) =>
    `${index + 1}. ${item.titulo}`
  );

  const message = [
    CONFIG.whatsapp?.mensajeInicial ||
      "¡Hola! Quiero realizar un pedido en GaNime.",
    "",
    ...lines
  ].join("\n");

  const url =
    `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  window.open(url, "_blank", "noopener,noreferrer");
}

// ============================================================
// TEMA
// ============================================================

function initializeTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);

  if (saved === "light") {
    document.body.classList.add("light-theme");

  } else if (CONFIG.apariencia?.temaInicial === "claro") {
    document.body.classList.add("light-theme");
  }
}

function toggleTheme() {
  document.body.classList.toggle("light-theme");

  const theme = document.body.classList.contains("light-theme")
    ? "light"
    : "dark";

  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

// ============================================================
// NAVEGACIÓN
// ============================================================

function navigate(section) {
  $$(".nav-item").forEach(item => {
    item.classList.toggle(
      "active",
      item.dataset.nav === section
    );
  });

  const destinations = {
    inicio: "#hero-section",
    catalogo: "#catalog-section",
    buscar: "#search-section"
  };

  if (section === "pedidos") {
    openCart();
    return;
  }

  const destination = destinations[section];

  if (destination) {
    $(destination)?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  if (section === "buscar") {
    $("#search-input")?.focus();
  }
}

// ============================================================
// EVENTOS
// ============================================================

function bindEvents() {
  $("#search-input")?.addEventListener(
    "input",
    applyFilters
  );

  $("#clear-search")?.addEventListener("click", () => {
    const input = $("#search-input");
    if (!input) return;

    input.value = "";

    applyFilters();
    input.focus();
  });

  $("#search-toggle")?.addEventListener("click", () => {
    $("#search-section")?.scrollIntoView({
      behavior: "smooth"
    });

    $("#search-input")?.focus();
  });

  $("#theme-toggle")?.addEventListener(
    "click",
    toggleTheme
  );

  $("#genre-filter")?.addEventListener(
    "change",
    applyFilters
  );

  $("#sort-filter")?.addEventListener(
    "change",
    applyFilters
  );

  $("#type-filters")?.addEventListener("click", event => {
    const button = event.target.closest("[data-type]");
    if (!button) return;

    currentType = button.dataset.type;

    $$("#type-filters [data-type]").forEach(item => {
      item.classList.toggle(
        "active",
        normalize(item.dataset.type) === normalize(currentType)
      );
    });

    applyFilters();
  });

  $("#load-more")?.addEventListener("click", () => {
    currentPage++;
    renderCatalog();
  });

  $("#explore-button")?.addEventListener("click", () => {
    $("#catalog-section")?.scrollIntoView({
      behavior: "smooth"
    });
  });

  $("#cart-button")?.addEventListener(
    "click",
    openCart
  );

  $("#whatsapp-order")?.addEventListener(
    "click",
    sendWhatsAppOrder
  );

  $$("[data-close-modal]").forEach(button => {
    button.addEventListener(
      "click",
      closeAnimeModal
    );
  });

  $$("[data-close-cart]").forEach(button => {
    button.addEventListener(
      "click",
      closeCart
    );
  });

  $$(".bottom-navigation [data-nav]").forEach(button => {
    button.addEventListener("click", () => {
      navigate(button.dataset.nav);
    });
  });

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const { action, id } = button.dataset;

    if (action === "open-anime") {
      openAnime(id);
    }

    if (action === "add-cart") {
      addToCart(id);
    }

    if (action === "remove-cart") {
      removeFromCart(id);
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeAnimeModal();
      closeCart();
    }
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
  bindEvents();
  renderCart();

  await loadAnimes();
}

initializeApp();
