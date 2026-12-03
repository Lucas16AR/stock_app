import { createClient as createAnonClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/config";
import { leerEvento } from "@/lib/eventos";

// Registra una visita o un clic a WhatsApp del showroom (ver
// RegistroVisitas). Lo llama el navegador con sendBeacon, así que la
// respuesta no la lee nadie: siempre 204, aunque el evento se descarte.
const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse/i;

export async function POST(request: Request) {
  const nada = new Response(null, { status: 204 });
  if (BOTS.test(request.headers.get("user-agent") ?? "")) return nada;

  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(await request.text());
  } catch {
    return nada;
  }
  const evento = leerEvento(cuerpo);
  if (!evento) return nada;

  // Las visitas del admin logueado no cuentan.
  const sesion = await createClient();
  const {
    data: { user },
  } = await sesion.auth.getUser();
  if (user) return nada;

  const supabase = createAnonClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const { error } = await supabase.from("eventos").insert(evento);
  if (error) console.error("No se pudo registrar el evento:", error.message);
  return nada;
}
