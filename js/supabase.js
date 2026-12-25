"use strict";

// =============================================
// GaNime - CONEXIÓN CON SUPABASE
// =============================================

import CONFIG from "./config.js";

// Comprobar que la librería de Supabase esté cargada
if (!window.supabase || typeof window.supabase.createClient !== "function") {
  throw new Error(
    "GaNime: No se pudo cargar la librería de Supabase. " +
    "Comprueba tu conexión a Internet y el script CDN de index.html."
  );
}

// Comprobar configuración
if (!CONFIG?.supabase?.url || !CONFIG?.supabase?.anonKey) {
  throw new Error(
    "GaNime: Faltan la URL o la clave pública de Supabase en config.js."
  );
}

// Crear cliente
const { createClient } = window.supabase;

export const db = createClient(
  CONFIG.supabase.url,
  CONFIG.supabase.anonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    },
    global: {
      headers: {
        "X-Client-Info": "ganime-web"
      }
    }
  }
);

// =============================================
// UTILIDAD PARA INTERPRETAR ERRORES
// =============================================

export function getSupabaseErrorMessage(error) {
  if (!error) {
    return "Ha ocurrido un error desconocido.";
  }

  if (typeof error === "string") {
    return error;
  }

  if (error.message) {
    return error.message;
  }

  if (error.details) {
    return error.details;
  }

  return "No se pudo completar la operación.";
}

// =============================================
// COMPROBAR CONEXIÓN
// =============================================

export async function comprobarConexion() {
  try {
    const { error } = await db.auth.getSession();

    if (error) {
      return {
        correcto: false,
        mensaje: getSupabaseErrorMessage(error)
      };
    }

    return {
      correcto: true,
      mensaje: "Cliente de Supabase inicializado correctamente."
    };

  } catch (error) {
    return {
      correcto: false,
      mensaje: getSupabaseErrorMessage(error)
    };
  }
}

export default db;