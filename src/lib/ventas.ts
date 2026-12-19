import { mensajeError } from "./acciones";
import { diaAR } from "./fechas";

// Traduce los errores de las funciones registrar_venta / anular_venta
// (migración 005) a castellano para el aviso.
export function mensajeErrorVenta(
  error: { code?: string; message?: string } | null | undefined,
  queHacia: string
): string {
  const msg = error?.message ?? "";
  const stock = msg.match(/stock_insuficiente:(\d+)(?::(.+))?/);
  if (stock) {
    const n = Number(stock[1]);
    const cual = stock[2] ? `de «${stock[2]}»` : "";
    return n === 0
      ? `No hay stock${cual ? ` ${cual}` : ""}: ya está vendida.`
      : `No hay stock suficiente${cual ? ` ${cual}` : ""}: ${n === 1 ? "queda 1" : `quedan ${n}`}.`;
  }
  if (msg.includes("venta_en_conjunta")) return "Esa venta es parte de una venta de varios productos: anulá la venta entera.";
  if (msg.includes("producto_repetido")) return "Hay un producto repetido en la venta: sumale cantidad en vez de cargarlo dos veces.";
  if (msg.includes("sin_items")) return "Agregá al menos un producto a la venta.";
  if (msg.includes("total_invalido")) return "Cargá cuánto cobraste en total.";
  if (msg.includes("fecha_futura")) return "La fecha de la venta no puede ser posterior a hoy.";
  if (msg.includes("cantidad_invalida")) return "La cantidad tiene que ser 1 o más.";
  if (msg.includes("precio_invalido")) return "El precio no puede ser negativo.";
  if (msg.includes("producto_no_encontrado")) return "Ese producto ya no existe. Recargá la página.";
  if (msg.includes("venta_no_encontrada")) return "Esa venta ya no existe (¿ya estaba anulada?). Recargá la página.";
  // La función no existe: falta aplicar la migración 005.
  if ((error?.code === "PGRST202" || error?.code === "42883") && msg.includes("conjunta")) {
    return `No se pudo ${queHacia}: la base todavía no tiene las ventas de varios productos (falta aplicar la migración 009).`;
  }
  if (error?.code === "PGRST202" || error?.code === "42883") {
    return `No se pudo ${queHacia}: la base todavía no tiene las funciones de ventas (falta aplicar la migración 005).`;
  }
  return mensajeError(error, queHacia);
}

// Ítem de una venta de varios productos: precio de lista por unidad.
export type ItemVenta = { cantidad: number; precio: number };

// Reparte lo cobrado entre los ítems, proporcional a su precio de lista
// (por unidades si todo es $ 0). Hace la misma cuenta que
// registrar_venta_conjunta (migración 009), solo para mostrarla antes de
// registrar: devuelve el precio por unidad que queda en cada ítem. El
// redondeo lo absorbe el ítem de 1 unidad más caro (o el más caro).
export function repartirCobrado(items: ItemVenta[], cobrado: number): number[] {
  if (items.length === 0) return [];
  const lista = items.reduce((acc, it) => acc + it.precio * it.cantidad, 0);
  const peso = (it: ItemVenta) => (lista > 0 ? it.precio * it.cantidad : it.cantidad);
  const pesoTotal = items.reduce((acc, it) => acc + peso(it), 0);

  let ajuste = 0;
  items.forEach((it, i) => {
    const a = items[ajuste];
    const mejor =
      Number(it.cantidad === 1) - Number(a.cantidad === 1) ||
      it.precio * it.cantidad - a.precio * a.cantidad;
    if (mejor > 0) ajuste = i;
  });

  // Múltiplo de la cantidad, así el precio por unidad queda entero.
  const lineas = items.map((it, i) =>
    i === ajuste ? 0 : Math.round((cobrado * peso(it)) / pesoTotal / it.cantidad) * it.cantidad
  );
  lineas[ajuste] = cobrado - lineas.reduce((acc, l) => acc + l, 0);
  return lineas.map((l, i) => Math.round((l / items[i].cantidad) * 100) / 100);
}

export type TotalDia = { unidades: number; total: number };

// Suma las ventas por día ("AAAA-MM-DD" en hora argentina), para marcar en
// el calendario del historial qué días hubo ventas.
export function totalesPorDia(ventas: { fecha: string; cantidad: number; precio_venta: number | string }[]) {
  const dias: Record<string, TotalDia> = {};
  for (const v of ventas) {
    const dia = diaAR(v.fecha);
    const d = (dias[dia] ??= { unidades: 0, total: 0 });
    d.unidades += v.cantidad;
    d.total += Number(v.precio_venta) * v.cantidad;
  }
  return dias;
}
