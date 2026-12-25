
/* ============================================================
   GANIME — CONFIGURACIÓN GENERAL
   ============================================================ */

export const CONFIG = {

  // ----------------------------------------------------------
  // IDENTIDAD DEL CATÁLOGO
  // ----------------------------------------------------------

  nombre: "GaNime",

  descripcion: "Tu universo anime.",

  version: "1.0.0",

  // ----------------------------------------------------------
  // CONEXIÓN CON SUPABASE
  // ----------------------------------------------------------

  supabase: {
    url: "https://wbergmluahrtkxuzziri.supabase.co",

    anonKey: "sb_publishable_bY7r0ohJaRosMi28SKEqaA_YnVe8As1"
  },

  // ----------------------------------------------------------
  // PEDIDOS POR WHATSAPP
  // ----------------------------------------------------------

  whatsapp: {
    numero: "5356502201",

    mensajeInicial: "¡Hola! Quiero realizar un pedido en GaNime."
  },

  // ----------------------------------------------------------
  // CONFIGURACIÓN DEL CATÁLOGO
  // ----------------------------------------------------------

  catalogo: {

    // Cantidad de animes por carga.
    porPagina: 24,

    // Orden inicial.
    ordenInicial: "recientes",

    // Mostrar secciones especiales.
    mostrarDestacados: true,

    mostrarRecientes: true,

    // Activar búsqueda.
    busquedaActiva: true

  },

  // ----------------------------------------------------------
  // CONFIGURACIÓN VISUAL
  // ----------------------------------------------------------

  apariencia: {

    temaInicial: "oscuro",

    colorPrincipal: "#9b5cff",

    colorSecundario: "#ed65c5"

  },

  // ----------------------------------------------------------
  // CONFIGURACIÓN PWA
  // ----------------------------------------------------------

  pwa: {

    nombre: "GaNime",

    nombreCorto: "GaNime",

    tema: "#090811"

  }

};

// Exportación por defecto.
export default CONFIG;
