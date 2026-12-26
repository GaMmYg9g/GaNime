
"use strict";

/* ============================================================
   GANIME — INSTALACIÓN PWA
   Android: instalación nativa con un toque.
   iPhone/iPad: instrucciones para añadir a pantalla de inicio.
   Detecta si ya está instalada y oculta el botón.
   Diseño oscuro / violeta neón.
   ============================================================ */

(() => {
  const INSTALL_ID = "ganime-install-button";
  const MODAL_ID = "ganime-install-modal";

  let deferredPrompt = null;
  let isInstalled = false;

  const ua = navigator.userAgent || "";

  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1);

  const isAndroid = /Android/i.test(ua);

  const standaloneMedia = window.matchMedia(
    "(display-mode: standalone)"
  );

  const fullscreenMedia = window.matchMedia(
    "(display-mode: fullscreen)"
  );

  /* ============================================================
     DETECTAR INSTALACIÓN
     ============================================================ */

  function isStandalone() {
    return (
      standaloneMedia.matches ||
      fullscreenMedia.matches ||
      window.navigator.standalone === true
    );
  }

  function checkInstalled() {
    if (isStandalone()) {
      isInstalled = true;
      hideButton();
      closeModal();
      return true;
    }

    return false;
  }

  /* ============================================================
     ESTILOS
     ============================================================ */

  function addStyles() {
    if (document.getElementById("ganime-install-styles")) return;

    const style = document.createElement("style");
    style.id = "ganime-install-styles";

    style.textContent = `
      #${INSTALL_ID} {
        position: fixed;
        right: 18px;
        bottom: calc(20px + env(safe-area-inset-bottom));
        z-index: 9998;
        display: none;
        align-items: center;
        justify-content: center;
        gap: 9px;
        padding: 12px 19px;
        border: 1px solid rgba(174, 108, 255, .8);
        border-radius: 999px;
        background: linear-gradient(135deg, #24133d, #100d1c);
        color: #fff;
        font-family: inherit;
        font-size: 13px;
        font-weight: 800;
        letter-spacing: .3px;
        box-shadow:
          0 0 12px rgba(155, 92, 255, .28),
          0 0 28px rgba(155, 92, 255, .12);
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: transform .2s, box-shadow .2s;
      }

      #${INSTALL_ID}:active {
        transform: scale(.96);
      }

      #${INSTALL_ID} svg {
        width: 19px;
        height: 19px;
        flex-shrink: 0;
      }

      #${MODAL_ID} {
        position: fixed;
        inset: 0;
        z-index: 10000;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 18px;
        background: rgba(0, 0, 0, .82);
        backdrop-filter: blur(9px);
        -webkit-backdrop-filter: blur(9px);
        font-family: inherit;
      }

      #${MODAL_ID}.active {
        display: flex;
      }

      #${MODAL_ID} .install-dialog {
        position: relative;
        width: 100%;
        max-width: 410px;
        max-height: 88vh;
        overflow-y: auto;
        padding: 27px 22px 23px;
        border: 1px solid rgba(155, 92, 255, .42);
        border-radius: 22px;
        background:
          radial-gradient(
            circle at top,
            rgba(119, 54, 190, .18),
            transparent 48%
          ),
          #12101c;
        color: #fff;
        box-shadow: 0 0 40px rgba(117, 55, 190, .2);
        animation: ganimeInstallIn .25s ease;
      }

      @keyframes ganimeInstallIn {
        from {
          opacity: 0;
          transform: translateY(15px) scale(.97);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }

      #${MODAL_ID} .install-close {
        position: absolute;
        top: 13px;
        right: 15px;
        width: 34px;
        height: 34px;
        border: 1px solid rgba(255,255,255,.1);
        border-radius: 50%;
        background: rgba(255,255,255,.06);
        color: #fff;
        font-size: 21px;
        cursor: pointer;
      }

      #${MODAL_ID} .install-logo {
        width: 76px;
        height: 76px;
        display: block;
        object-fit: contain;
        margin: 0 auto 15px;
        border-radius: 19px;
        filter: drop-shadow(0 0 15px rgba(155,92,255,.3));
      }

      #${MODAL_ID} .install-title {
        margin: 0 0 8px;
        color: #fff;
        text-align: center;
        font-size: 21px;
        font-weight: 900;
      }

      #${MODAL_ID} .install-subtitle {
        margin: 0 0 22px;
        color: #aaa3b9;
        text-align: center;
        font-size: 13px;
        line-height: 1.6;
      }

      #${MODAL_ID} .install-step {
        display: flex;
        align-items: flex-start;
        gap: 13px;
        margin: 12px 0;
        padding: 13px;
        border: 1px solid rgba(155,92,255,.17);
        border-radius: 13px;
        background: rgba(255,255,255,.035);
      }

      #${MODAL_ID} .install-number {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 29px;
        height: 29px;
        flex-shrink: 0;
        border-radius: 9px;
        background: rgba(155,92,255,.17);
        color: #c49aff;
        font-size: 13px;
        font-weight: 900;
      }

      #${MODAL_ID} .install-step-content {
        color: #ddd7e8;
        font-size: 13px;
        line-height: 1.55;
      }

      #${MODAL_ID} .install-step-content strong {
        display: block;
        margin-bottom: 3px;
        color: #fff;
        font-size: 14px;
      }

      #${MODAL_ID} .install-highlight {
        color: #c49aff;
        font-weight: 800;
      }

      #${MODAL_ID} .install-done {
        width: 100%;
        margin-top: 18px;
        padding: 13px;
        border: 0;
        border-radius: 12px;
        background: linear-gradient(135deg, #a45cff, #7136c5);
        color: #fff;
        font-family: inherit;
        font-size: 14px;
        font-weight: 900;
        cursor: pointer;
      }

      #${MODAL_ID} .install-note {
        margin: 13px 0 0;
        color: #81798f;
        text-align: center;
        font-size: 11px;
        line-height: 1.5;
      }

      @media (max-width: 480px) {
        #${INSTALL_ID} {
          right: 13px;
          bottom: calc(15px + env(safe-area-inset-bottom));
        }

        #${MODAL_ID} .install-dialog {
          padding: 25px 17px 19px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* ============================================================
     BOTÓN
     ============================================================ */

  function createButton() {
    if (document.getElementById(INSTALL_ID)) return;

    const button = document.createElement("button");

    button.id = INSTALL_ID;
    button.type = "button";
    button.setAttribute("aria-label", "Instalar GaNime");

    button.innerHTML = `
      <svg viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true">
        <path d="M12 3v12"></path>
        <path d="m7 10 5 5 5-5"></path>
        <path d="M5 17v3h14v-3"></path>
      </svg>
      <span>INSTALAR GANIME</span>
    `;

    button.addEventListener("click", handleInstall);

    document.body.appendChild(button);
  }

  function showButton() {
    if (checkInstalled()) return;

    const button = document.getElementById(INSTALL_ID);

    if (!button || isInstalled) return;

    button.style.display = "flex";
  }

  function hideButton() {
    const button = document.getElementById(INSTALL_ID);

    if (button) {
      button.style.display = "none";
    }
  }

  /* ============================================================
     MODAL
     ============================================================ */

  function createModal() {
    if (document.getElementById(MODAL_ID)) return;

    const modal = document.createElement("div");

    modal.id = MODAL_ID;

    modal.innerHTML = `
      <div class="install-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ganime-install-title">

        <button class="install-close"
          type="button"
          aria-label="Cerrar">&times;</button>

        <img class="install-logo"
          src="./icons/logo.png"
          alt="GaNime">

        <h2 class="install-title"
          id="ganime-install-title">
          Instala GaNime
        </h2>

        <p class="install-subtitle">
          Añade GaNime a tu pantalla de inicio
          para acceder como una aplicación.
        </p>

        <div class="install-step">
          <div class="install-number">1</div>
          <div class="install-step-content">
            <strong>Toca Compartir</strong>
            Pulsa el botón de compartir de Safari,
            situado en la barra del navegador.
            <span class="install-highlight">
              (cuadrado con una flecha hacia arriba).
            </span>
          </div>
        </div>

        <div class="install-step">
          <div class="install-number">2</div>
          <div class="install-step-content">
            <strong>Busca esta opción</strong>
            Desplázate por el menú y selecciona
            <span class="install-highlight">
              Añadir a pantalla de inicio
            </span>.
          </div>
        </div>

        <div class="install-step">
          <div class="install-number">3</div>
          <div class="install-step-content">
            <strong>Confirma la instalación</strong>
            Pulsa <span class="install-highlight">Añadir</span>
            en la esquina superior derecha.
          </div>
        </div>

        <button class="install-done" type="button">
          ENTENDIDO
        </button>

        <p class="install-note">
          Esta opción está disponible en Safari.
          Si estás usando otro navegador, abre esta página en Safari.
        </p>
      </div>
    `;

    modal.addEventListener("click", (event) => {
      if (
        event.target === modal ||
        event.target.closest(".install-close") ||
        event.target.closest(".install-done")
      ) {
        closeModal();
      }
    });

    document.body.appendChild(modal);
  }

  function openModal() {
    if (checkInstalled()) return;

    const modal = document.getElementById(MODAL_ID);

    if (modal) {
      modal.classList.add("active");
    }
  }

  function closeModal() {
    const modal = document.getElementById(MODAL_ID);

    if (modal) {
      modal.classList.remove("active");
    }
  }

  /* ============================================================
     INSTALACIÓN NATIVA
     ============================================================ */

  async function handleInstall() {
    if (checkInstalled()) return;

    // iPhone y iPad.
    if (isIOS) {
      openModal();
      return;
    }

    // Android y navegadores compatibles.
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;

      deferredPrompt = null;

      try {
        await promptEvent.prompt();

        const choice = await promptEvent.userChoice;

        if (choice.outcome === "accepted") {
          hideButton();
        }
      } catch (error) {
        console.warn(
          "[GaNime] No se pudo completar la instalación.",
          error
        );
      }

      return;
    }

    // El navegador todavía no ofrece instalación nativa.
    openAndroidFallback();
  }

  /* ============================================================
     ALTERNATIVA ANDROID
     ============================================================ */

  function openAndroidFallback() {
    if (checkInstalled()) return;

    const modal = document.getElementById(MODAL_ID);

    if (!modal) return;

    const dialog = modal.querySelector(".install-dialog");

    dialog.innerHTML = `
      <button class="install-close"
        type="button"
        aria-label="Cerrar">&times;</button>

      <img class="install-logo"
        src="./icons/logo.png"
        alt="GaNime">

      <h2 class="install-title">Instala GaNime</h2>

      <p class="install-subtitle">
        Chrome todavía no ha habilitado la instalación automática.
      </p>

      <div class="install-step">
        <div class="install-number">1</div>
        <div class="install-step-content">
          <strong>Abre el menú de Chrome</strong>
          Pulsa los tres puntos de la esquina superior.
        </div>
      </div>

      <div class="install-step">
        <div class="install-number">2</div>
        <div class="install-step-content">
          <strong>Selecciona instalar</strong>
          Pulsa <span class="install-highlight">
          Instalar aplicación</span> o
          <span class="install-highlight">
          Añadir a pantalla de inicio</span>.
        </div>
      </div>

      <button class="install-done" type="button">
        ENTENDIDO
      </button>
    `;

    openModal();
  }

  /* ============================================================
     EVENTOS DEL NAVEGADOR
     ============================================================ */

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();

    if (checkInstalled()) return;

    deferredPrompt = event;

    showButton();
  });

  window.addEventListener("appinstalled", () => {
    isInstalled = true;
    deferredPrompt = null;

    hideButton();
    closeModal();
  });

  // Detectar cambios en el modo de visualización.
  function onDisplayModeChange() {
    if (checkInstalled()) return;
  }

  standaloneMedia.addEventListener?.(
    "change",
    onDisplayModeChange
  );

  fullscreenMedia.addEventListener?.(
    "change",
    onDisplayModeChange
  );

  // Comprobar al volver a la página.
  window.addEventListener("pageshow", checkInstalled);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      checkInstalled();
    }
  });

  /* ============================================================
     INICIO
     ============================================================ */

  function init() {
    // No crear absolutamente nada si ya está instalada.
    if (checkInstalled()) return;

    addStyles();
    createButton();
    createModal();

    if (isIOS) {
      showButton();
      return;
    }

    // En Android esperamos el evento de instalación nativo.
    if (deferredPrompt) {
      showButton();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
