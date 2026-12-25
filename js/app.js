
"use strict";

// ============================================================
// GANIME - CATÁLOGO PÚBLICO
// ============================================================

import CONFIG from "./config.js";
import { db } from "./supabase.js";

const PAGE_SIZE = CONFIG.catalogo?.porPagina || 24;
const CART_STORAGE_KEY = "ganime_cart";
const FAVORITES_STORAGE_KEY = "ganime_favorites";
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
let favorites = loadFavorites();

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
    const color = safeColor(anime[field]);

    if (color) return color;
  }

  return "";
}

function getAnimeColors(anime) {
  return {
    background: firstColor(anime, [
      "color_fondo",
      "color_tarjeta",
      "color_background",
      "background_color",
      "card_color",
      "fondo_color",
      "color_fondo_tarjeta"
    ]),

    text: firstColor(anime, [
      "color_texto",
      "text_color",
      "color_letra",
      "color_text"
    ]),

    accent: firstColor(anime, [
      "color_acento",
      "accent_color",
      "color_principal",
      "color_titulo"
    ]),

    border: firstColor(anime, [
      "color_borde",
      "border_color"
    ])
  };
}

function getAnimeCardStyle(anime) {
  const colors = getAnimeColors(anime);
  const styles = [];

  if (colors.background) {
    styles.push(
      `--anime-card-bg:${colors.background}`
    );
  }

  if (colors.text) {
    styles.push(
      `--anime-card-text:${colors.text}`
    );
  }

  if (colors.accent) {
    styles.push(
      `--anime-card-accent:${colors.accent}`
    );
  }

  if (colors.border) {
    styles.push(
      `--anime-card-border:${colors.border}`
    );
  }

  return styles.join(";");
}

function formatRating(value) {
  const rating = Number(value);

  return Number.isFinite(rating) && rating > 0
    ? rating.toFixed(1)
    : "—";
}

function getAnimeYear(anime) {
  return anime.year || anime.anio || anime.año || "Sin año";
}

function isFavorite(id) {
  return favorites.some(item => String(item) === String(id));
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
    ...new Set(animes.flatMap(anime =>
      Array.isArray(anime.categorias)
        ? anime.categorias
        : []
    ))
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

// ============================================================
// TARJETAS
// ============================================================

function createAnimeCard(anime, compact = false) {
  const image = getImage(anime);
  const favorite = isFavorite(anime.id);
  const rating = formatRating(anime.valoracion);
  const style = getAnimeCardStyle(anime);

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
        aria-label="Ver información de ${escapeHTML(anime.titulo)}"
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
            <span>${escapeHTML(getAnimeYear(anime))}</span>

            <span class="anime-card-rating">
              ★ ${rating}
            </span>
          </div>

          <span class="anime-card-type">
            ${escapeHTML(anime.tipo || "Serie")}
          </span>

        </div>

      </button>

      <div class="anime-card-actions">

        <button
          class="card-favorite-button ${favorite ? "is-favorite" : ""}"
          data-action="toggle-favorite"
          data-id="${escapeHTML(anime.id)}"
          aria-label="${favorite ? "Quitar de favoritos" : "Agregar a favoritos"}"
          aria-pressed="${favorite}"
          title="${favorite ? "Quitar de favoritos" : "Me gusta"}"
        >
          ${favorite ? "♥" : "♡"}
        </button>

        <span class="card-rating-outside">
          ★ ${rating}
        </span>

        <button
          class="card-add-button"
          data-action="add-cart"
          data-id="${escapeHTML(anime.id)}"
          aria-label="Agregar a mis pedidos"
          title="Agregar a mis pedidos"
        >
          ＋
        </button>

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
  const anime = animes.find(
    item => String(item.id) === String(id)
  );

  if (!anime) return;

  const modal = $("#anime-modal");
  const detail = $("#anime-detail");

  if (!modal || !detail) return;

  const image = getImage(anime);
  const genres = getAnimeGenres(anime);
  const favorite = isFavorite(anime.id);
  const colors = getAnimeColors(anime);

  const seasons = Array.isArray(anime.seasons_data)
    ? anime.seasons_data
    : [];

  const downloads = Array.isArray(anime.downloads_data)
    ? anime.downloads_data
    : [];

  const detailStyle = [
    colors.background ? `--anime-detail-bg:${colors.background}` : "",
    colors.text ? `--anime-detail-text:${colors.text}` : "",
    colors.accent ? `--anime-detail-accent:${colors.accent}` : ""
  ].filter(Boolean).join(";");

  detail.innerHTML = `
    <div
      class="anime-detail"
      ${detailStyle ? `style="${escapeHTML(detailStyle)}"` : ""}
    >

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
          <span>${escapeHTML(getAnimeYear(anime))}</span>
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

        <div class="anime-detail-actions">

          <button
            class="primary-button anime-detail-cart"
            data-action="add-cart"
            data-id="${escapeHTML(anime.id)}"
          >
            ＋ Agregar a mis pedidos
          </button>

          <button
            class="secondary-button anime-detail-favorite ${favorite ? "is-favorite" : ""}"
            data-action="toggle-favorite"
            data-id="${escapeHTML(anime.id)}"
            aria-pressed="${favorite}"
          >
            ${favorite ? "♥ En favoritos" : "♡ Me gusta"}
          </button>

        </div>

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
// FAVORITOS
// ============================================================

function loadFavorites() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(FAVORITES_STORAGE_KEY)
    );

    return Array.isArray(saved) ? saved : [];

  } catch {
    return [];
  }
}

function saveFavorites() {
  localStorage.setItem(
    FAVORITES_STORAGE_KEY,
    JSON.stringify(favorites)
  );
}

function toggleFavorite(id) {
  const anime = animes.find(
    item => String(item.id) === String(id)
  );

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

  if (!$("#anime-modal")?.classList.contains("hidden")) {
    openAnime(id);
  }
}

// ============================================================
// PEDIDOS / CARRITO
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
  const anime = animes.find(
    item => String(item.id) === String(id)
  );

  if (!anime) return;

  if (!cart.some(item => String(item.id) === String(id))) {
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
  cart = cart.filter(
    item => String(item.id) !== String(id)
  );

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
// BUSCADOR
// ============================================================

function openSearch() {
  const section = $("#search-section");
  const input = $("#search-input");

  if (!section || !input) return;

  section.classList.add("visible");

  section.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  setTimeout(() => {
    input.focus({
      preventScroll: true
    });
  }, 250);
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
    catalogo: "#catalog-section"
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
  // Búsqueda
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

  $("#search-toggle")?.addEventListener("click", openSearch);

  // Tema
  $("#theme-toggle")?.addEventListener(
    "click",
    toggleTheme
  );

  // Filtros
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

  // Paginación
  $("#load-more")?.addEventListener("click", () => {
    currentPage++;
    renderCatalog();
  });

  // Explorar catálogo
  $("#explore-button")?.addEventListener("click", () => {
    $("#catalog-section")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  });

  // Carrito
  $("#cart-button")?.addEventListener(
    "click",
    openCart
  );

  $("#whatsapp-order")?.addEventListener(
    "click",
    sendWhatsAppOrder
  );

  // Cierre de modales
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

  // Navegación inferior
  $$(".bottom-navigation [data-nav]").forEach(button => {
    button.addEventListener("click", () => {
      navigate(button.dataset.nav);
    });
  });

  // Acciones de tarjetas y fichas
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

    if (action === "toggle-favorite") {
      toggleFavorite(id);
    }
  });

  // Teclado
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
