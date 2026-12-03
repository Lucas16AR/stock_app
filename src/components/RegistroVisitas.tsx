"use client";

import { useEffect } from "react";

// Cuenta las visitas del showroom y los clics a WhatsApp para la página
// Métricas del admin. Va una vez por página (home y detalle de gorra) y no
// dibuja nada. Manda el evento con sendBeacon a /api/evento, que lo guarda
// en `eventos` (y descarta bots y al admin logueado).

const CLAVE_VISITANTE = "indy-visitante";
const CLAVE_ORIGEN = "indy-origen-enviado";

// Un id al azar por navegador, para contar personas distintas. Si el
// navegador no deja guardar (modo privado estricto), va sin id.
function visitante() {
  try {
    let id = localStorage.getItem(CLAVE_VISITANTE);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(CLAVE_VISITANTE, id);
    }
    return id;
  } catch {
    return null;
  }
}

// El sitio de donde llegó, solo en el primer evento de la visita (al
// navegar dentro de la tienda, document.referrer sigue siendo el de afuera).
function origen() {
  try {
    if (sessionStorage.getItem(CLAVE_ORIGEN)) return null;
    sessionStorage.setItem(CLAVE_ORIGEN, "1");
    if (!document.referrer) return null;
    const host = new URL(document.referrer).hostname;
    return host === location.hostname ? null : host;
  } catch {
    return null;
  }
}

function enviar(tipo: "vista" | "whatsapp", productoId?: number) {
  const cuerpo = JSON.stringify({ tipo, productoId, visitante: visitante(), origen: origen() });
  try {
    if (navigator.sendBeacon?.("/api/evento", cuerpo)) return;
  } catch {
    // sigue con fetch
  }
  fetch("/api/evento", { method: "POST", body: cuerpo, keepalive: true }).catch(() => {});
}

export default function RegistroVisitas({ productoId }: { productoId?: number }) {
  useEffect(() => {
    enviar("vista", productoId);

    // Cualquier link a WhatsApp de la página (botón de la gorra, el
    // flotante, el del pie).
    function alClic(e: MouseEvent) {
      const link = (e.target as Element | null)?.closest?.('a[href^="https://wa.me/"]');
      if (link) enviar("whatsapp", productoId);
    }
    document.addEventListener("click", alClic, true);
    return () => document.removeEventListener("click", alClic, true);
  }, [productoId]);

  return null;
}
