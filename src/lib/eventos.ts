// Eventos del showroom para las métricas (tabla `eventos`, migración 007).

export type TipoEvento = "vista" | "whatsapp";

export type Evento = {
  tipo: TipoEvento;
  producto_id: number | null;
  visitante: string | null;
  origen: string | null;
};

// Valida lo que manda el navegador. Devuelve null si no sirve.
export function leerEvento(cuerpo: unknown): Evento | null {
  if (!cuerpo || typeof cuerpo !== "object") return null;
  const c = cuerpo as Record<string, unknown>;
  if (c.tipo !== "vista" && c.tipo !== "whatsapp") return null;

  const id = Number(c.productoId);
  const producto_id = Number.isInteger(id) && id > 0 ? id : null;
  const visitante =
    typeof c.visitante === "string" && /^[\w-]{8,64}$/.test(c.visitante) ? c.visitante : null;
  const origen =
    typeof c.origen === "string" && /^[a-z0-9.-]{1,100}$/i.test(c.origen) ? c.origen.toLowerCase() : null;

  return { tipo: c.tipo, producto_id, visitante, origen };
}

// Nombre legible del sitio de donde llegó una visita. Agrupa los
// subdominios de las redes ("l.instagram.com" → "Instagram").
const ORIGENES: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.me$/, "Facebook"],
  [/(^|\.)google\./, "Google"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)whatsapp\.com$|^wa\.me$/, "WhatsApp"],
  [/^t\.co$|(^|\.)twitter\.com$|(^|\.)x\.com$/, "X / Twitter"],
];

export function nombreOrigen(host: string | null) {
  if (!host) return "Directo";
  const h = host.replace(/^www\./, "");
  return ORIGENES.find(([re]) => re.test(h))?.[1] ?? h;
}
