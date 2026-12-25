
"use strict";

// ============================================================
// GANIME - CATÁLOGO PÚBLICO
// ============================================================

import CONFIG from "./config.js";
import { db } from "./supabase.js";

const PAGE_SIZE = Math.max(
  1,
  Number(CONFIG.catalogo?.porPagina) || 24
);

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
// ALMACENAMIENTO SEGURO
// ============================================================

function readStorage(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);

    if (value === null) return fallback;

    return JSON.parse(value);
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
  if (typeof url !== "string" || !url.trim()) {
    return "";
  }

  try {
    const parsed = new URL(url.trim(), window.location.href);

    return ["http:", "https:"].includes(parsed.protocol)
      ? parsed.href
      : "";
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
    styles.push(`--anime-card-bg:${colors.background}`);
  }

  if (colors.text) {
    styles.push(`--anime-card-text:${colors.text}`);
  }

  if (colors.accent) {
    styles.push(`--anime-card-accent:${colors.accent}`);
  }

  if (colors.border) {
    styles.push(`--anime-card-border:${colors.border}`);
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
  return anime?.year ||
    anime?.anio ||
    anime?.año ||
    "Sin año";
}

function getTimestamp(value) {
  if (!value) return 0;

  const timestamp = new Date(value).getTime();

  return Number.isFinite(timestamp) ? timestamp : 0;
}

function isFavorite(id) {
  return favorites.some(
    item => String(item) === String(id)
  );
}

function showToast(message, duration = 3000) {
  const container = $("#toast-container");
  if (!container) return;

  const toast = document.createElement("div");

  toast.className = "toast";
  toast.textContent = String(message);

  container.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, duration);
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

    if (image.parentElement?.classList.contains("anime-card-image")) {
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
  const retryButton = $("#retry-loading");

  if (grid) {
    grid.innerHTML = `
      <div class="loading-state">
        Cargando catálogo...
      </div>
    `;
  }

  retryButton?.removeEventListener("click", loadAnimes);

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
          <p>${escapeHTML(
            error?.message || "Comprueba tu conexión e inténtalo nuevamente."
          )}</p>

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
  const searchEnabled =
    CONFIG.catalogo?.busquedaActiva !== false;

  const search = searchEnabled
    ? normalize($("#search-input")?.value || "")
    : "";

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
        (a, b) =>
          (Number(b.valoracion) || 0) -
          (Number(a.valoracion) || 0)
      );
      break;

    case "nombre":
      filteredAnimes.sort(
        (a, b) =>
          String(a.titulo || "").localeCompare(
            String(b.titulo || ""),
            "es"
          )
      );
      break;

    case "antiguos":
      filteredAnimes.sort(
        (a, b) =>
          getTimestamp(a.created_at) -
          getTimestamp(b.created_at)
      );
      break;

    default:
      filteredAnimes.sort(
        (a, b) =>
          getTimestamp(b.created_at) -
          getTimestamp(a.created_at)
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

    "ona": "ona",
    "onas": "ona",

    "special": "especial",
    "especial": "especial",
    "especiales": "especial"
  };

  return equivalences[type] || type;
}

function getAnimeGenres(anime) {
  return Array.isArray(anime?.categorias)
    ? anime.categorias.filter(
        genre => typeof genre === "string"
      )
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

          ${image
            ? `
              <img
                src="${escapeHTML(image)}"
                alt="${escapeHTML(title)}"
                loading="lazy"
                decoding="async"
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

          <h3>${escapeHTML(title)}</h3>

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
          type="button"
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
          type="button"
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

  const featured = animes.filter(
    anime => anime.destacado === true
  );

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
      getTimestamp(b.created_at) -
      getTimestamp(a.created_at)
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
// CONTROL DE MODALES
// ============================================================

function updateModalState() {
  const animeModal = $("#anime-modal");
  const cartModal = $("#cart-modal");

  const animeOpen =
    animeModal && !animeModal.classList.contains("hidden");

  const cartOpen =
    cartModal && !cartModal.classList.contains("hidden");

  document.body.classList.toggle(
    "modal-open",
    Boolean(animeOpen || cartOpen)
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
    colors.background
      ? `--anime-detail-bg:${colors.background}`
      : "",

    colors.text
      ? `--anime-detail-text:${colors.text}`
      : "",

    colors.accent
      ? `--anime-detail-accent:${colors.accent}`
      : ""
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
            alt="${escapeHTML(anime.titulo || "Portada del anime")}"
            decoding="async"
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
                download?.url || download?.link || ""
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
            type="button"
          >
            ＋ Agregar a mis pedidos
          </button>

          <button
            class="secondary-button anime-detail-favorite ${favorite ? "is-favorite" : ""}"
            data-action="toggle-favorite"
            data-id="${escapeHTML(anime.id)}"
            aria-pressed="${favorite}"
            type="button"
          >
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
// FAVORITOS
// ============================================================

function loadFavorites() {
  const saved = readStorage(FAVORITES_STORAGE_KEY, []);

  if (!Array.isArray(saved)) return [];

  return [
    ...new Set(
      saved.filter(item =>
        typeof item === "string" ||
        typeof item === "number"
      )
    )
  ];
}

function saveFavorites() {
  writeStorage(
    FAVORITES_STORAGE_KEY,
    favorites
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

  const modal = $("#anime-modal");

  if (modal && !modal.classList.contains("hidden")) {
    openAnime(id);
  }
}

// ============================================================
// PEDIDOS / CARRITO
// ============================================================

function loadCart() {
  const saved = readStorage(CART_STORAGE_KEY, []);

  if (!Array.isArray(saved)) return [];

  const validItems = saved.filter(item =>
    item &&
    (typeof item.id === "string" ||
      typeof item.id === "number")
  );

  // Evita duplicados en carritos antiguos.
  const uniqueItems = [];

  for (const item of validItems) {
    const alreadyExists = uniqueItems.some(
      existing => String(existing.id) === String(item.id)
    );

    if (alreadyExists) continue;

    uniqueItems.push({
      id: item.id,
      titulo: String(item.titulo || "Anime"),
      portada_url: safeImage(item.portada_url || "")
    });
  }

  return uniqueItems;
}

function saveCart() {
  writeStorage(
    CART_STORAGE_KEY,
    cart
  );

  renderCart();
}

function addToCart(id) {
  const anime = animes.find(
    item => String(item.id) === String(id)
  );

  if (!anime) return;

  const alreadyExists = cart.some(
    item => String(item.id) === String(id)
  );

  if (alreadyExists) {
    showToast("Este anime ya está en tus pedidos.");
    return;
  }

  cart.push({
    id: anime.id,
    titulo: anime.titulo || "Sin título",
    portada_url: getImage(anime)
  });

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
        aria-label="Eliminar ${escapeHTML(item.titulo)}"
        title="Eliminar"
        type="button"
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

  updateModalState();
}

function closeCart() {
  const modal = $("#cart-modal");
  if (!modal) return;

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

  const whatsappWindow = window.open(
    url,
    "_blank",
    "noopener,noreferrer"
  );

  if (!whatsappWindow) {
    showToast("No se pudo abrir WhatsApp. Comprueba el bloqueo de ventanas emergentes.");
  }
}

// ============================================================
// TEMA
// ============================================================

function initializeTheme() {
  const saved = readThemeStorage();

  const shouldUseLightTheme =
    saved === "light" ||
    (
      saved !== "dark" &&
      CONFIG.apariencia?.temaInicial === "claro"
    );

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

  section.classList.add("visible");

  section.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  window.setTimeout(() => {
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
  if (CONFIG.catalogo?.busquedaActiva !== false) {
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

    $("#search-toggle")?.addEventListener(
      "click",
      openSearch
    );
  }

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

    currentType = button.dataset.type || "todos";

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
    const maxPages = Math.ceil(
      filteredAnimes.length / PAGE_SIZE
    );

    if (currentPage >= maxPages) return;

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

  // Cierre de fichas
  $$("[data-close-modal]").forEach(button => {
    button.addEventListener(
      "click",
      closeAnimeModal
    );
  });

  // Cierre del carrito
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

  // Acciones dinámicas de tarjetas, fichas y carrito
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const { action, id } = button.dataset;

    if (!id) return;

    switch (action) {
      case "open-anime":
        openAnime(id);
        break;

      case "add-cart":
        addToCart(id);
        break;

      case "remove-cart":
        removeFromCart(id);
        break;

      case "toggle-favorite":
        toggleFavorite(id);
        break;
    }
  });

  // Teclado
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;

    closeAnimeModal();
    closeCart();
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

  await loadAnimes();
}

initializeApp();
