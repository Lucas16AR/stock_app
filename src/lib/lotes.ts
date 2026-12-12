import { esDiaValido, fechaParaGuardar, hoyAR } from "./fechas";

// Envío por gorra de un lote: costo de envío / unidades compradas,
// redondeado a pesos. Es la misma cuenta que hace la base
// (repartir_envio_lote, migración 006); acá solo se usa para mostrarla.
export function envioPorGorra(costoEnvio: number, gorras: number) {
  if (gorras <= 0) return 0;
  return Math.round(costoEnvio / gorras);
}

// Cómo reparte un lote su envío entre las compras (lotes.reparto_envio,
// migración 008): parejo por unidad o proporcional al precio de compra.
export type RepartoEnvio = "unidad" | "precio";

export function leerReparto(formData: FormData): RepartoEnvio {
  return formData.get("reparto_envio") === "precio" ? "precio" : "unidad";
}

// Envío por unidad de una compra de `precio` en un lote que en total tiene
// `unidades` y `valor` (Σ unidades × precio). Misma cuenta que
// repartir_envio_lote (migración 008); acá solo se usa para mostrarla.
export function envioDeCompra(
  costoEnvio: number,
  reparto: RepartoEnvio,
  unidades: number,
  valor: number,
  precio: number
) {
  if (reparto === "precio" && valor > 0) return Math.round((costoEnvio * precio) / valor);
  return envioPorGorra(costoEnvio, unidades);
}

// Fecha del lote elegida en el formulario ("AAAA-MM-DD", hora argentina).
// Devuelve el valor a guardar (null = hoy: que la base ponga now()),
// `undefined` si no hay que tocarla (al editar, el día no cambió), o un
// error.
export function leerFechaLote(
  formData: FormData,
  hoy = hoyAR()
): { fecha?: string | null; error?: string } {
  const dia = String(formData.get("fecha") || "");
  if (!esDiaValido(dia)) return { error: "Elegí la fecha del lote." };
  if (dia > hoy) return { error: "La fecha del lote no puede ser posterior a hoy." };
  if (dia === String(formData.get("fecha_original") || "")) return {};
  return { fecha: fechaParaGuardar(dia, hoy) };
}
