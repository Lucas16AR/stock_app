import { mensajeError } from "./acciones";
import { diaAR } from "./fechas";
import { formatARS } from "./pricing";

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
  const efectivo = msg.match(/efectivo_invalido:([\d.]+)/);
  if (efectivo) return `El efectivo tiene que ser entre $ 0 y el total de la venta (${formatARS(Number(efectivo[1]))}).`;
  if (msg.includes("pago_invalido")) return "Elegí cómo te pagaron.";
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
  if ((error?.code === "PGRST202" || error?.code === "42883") && msg.includes("pago")) {
    return `No se pudo ${queHacia}: la base todavía no tiene la forma de pago (falta aplicar la migración 010).`;
  }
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

export type TotalDia = {
  unidades: number;
  total: number;
  // Cómo se cobró (migración 010). Lo que no tiene dato no suma en ninguno.
  efectivo: number;
  transferencia: number;
  fiado: number;
};

type VentaParaTotales = {
  fecha: string;
  cantidad: number;
  precio_venta: number | string;
  pago_efectivo?: number | string | null;
  pago_transferencia?: number | string | null;
  fiado?: boolean | null;
};

export const totalVacio = (): TotalDia => ({ unidades: 0, total: 0, efectivo: 0, transferencia: 0, fiado: 0 });

// Suma las ventas por día ("AAAA-MM-DD" en hora argentina), para marcar en
// el calendario del historial qué días hubo ventas.
export function totalesPorDia(ventas: VentaParaTotales[]) {
  const dias: Record<string, TotalDia> = {};
  for (const v of ventas) {
    const dia = diaAR(v.fecha);
    const d = (dias[dia] ??= totalVacio());
    const linea = Number(v.precio_venta) * v.cantidad;
    d.unidades += v.cantidad;
    d.total += linea;
    d.efectivo += Number(v.pago_efectivo ?? 0);
    d.transferencia += Number(v.pago_transferencia ?? 0);
    if (v.fiado) d.fiado += linea;
  }
  return dias;
}

// Suma varios días (ej. el mes).
export function sumarTotales(totales: TotalDia[]): TotalDia {
  return totales.reduce(
    (acc, t) => ({
      unidades: acc.unidades + t.unidades,
      total: acc.total + t.total,
      efectivo: acc.efectivo + t.efectivo,
      transferencia: acc.transferencia + t.transferencia,
      fiado: acc.fiado + t.fiado,
    }),
    totalVacio()
  );
}

// ---------- Forma de pago (migración 010) ----------
// Cada venta se cobra en efectivo, por transferencia, una parte de cada una
// ("mixto") o queda fiada (todavía sin cobrar). Las ventas de antes de la
// 010 no tienen el dato.

export type FormaPago = "efectivo" | "transferencia" | "mixto" | "fiado";

export const FORMAS_PAGO: { clave: FormaPago; nombre: string }[] = [
  { clave: "efectivo", nombre: "Efectivo" },
  { clave: "transferencia", nombre: "Transferencia" },
  { clave: "mixto", nombre: "Efectivo + transf." },
  { clave: "fiado", nombre: "Fiado" },
];

export function nombreFormaPago(forma: FormaPago | null) {
  return FORMAS_PAGO.find((f) => f.clave === forma)?.nombre ?? "Sin dato";
}

// Cómo se pagó, con los montos guardados en la venta (o la suma de los
// ítems, en una venta de varios productos).
export type Pago = { forma: FormaPago | null; efectivo: number; transferencia: number };

export function pagoDeVenta(v: {
  pago_efectivo: number | string | null;
  pago_transferencia: number | string | null;
  fiado: boolean | null;
}): Pago {
  if (v.fiado) return { forma: "fiado", efectivo: 0, transferencia: 0 };
  if (v.pago_efectivo == null && v.pago_transferencia == null) return { forma: null, efectivo: 0, transferencia: 0 };
  return armarPago(Number(v.pago_efectivo ?? 0), Number(v.pago_transferencia ?? 0));
}

function armarPago(efectivo: number, transferencia: number): Pago {
  const forma: FormaPago = efectivo > 0 && transferencia > 0 ? "mixto" : transferencia > 0 ? "transferencia" : "efectivo";
  return { forma, efectivo, transferencia };
}

// Junta el pago de los ítems de una venta de varios productos.
export function sumarPagos(pagos: Pago[]): Pago {
  if (pagos.length === 0) return { forma: null, efectivo: 0, transferencia: 0 };
  if (pagos.some((p) => p.forma === "fiado")) return { forma: "fiado", efectivo: 0, transferencia: 0 };
  if (pagos.some((p) => p.forma === null)) return { forma: null, efectivo: 0, transferencia: 0 };
  const redondo = (n: number) => Math.round(n * 100) / 100;
  return armarPago(
    redondo(pagos.reduce((s, p) => s + p.efectivo, 0)),
    redondo(pagos.reduce((s, p) => s + p.transferencia, 0))
  );
}

// Lee los campos `pago_forma` y `pago_efectivo` (CamposPago). Con "mixto",
// el efectivo tiene que estar entre 0 y el total; el resto es transferencia
// (lo calcula la base con el total que quedó guardado).
export function leerPago(
  formData: FormData,
  total: number | null
): { ok: true; forma: FormaPago; efectivo: number | null } | { ok: false; error: string } {
  const forma = String(formData.get("pago_forma") || "");
  if (!FORMAS_PAGO.some((f) => f.clave === forma)) return { ok: false, error: "Elegí cómo te pagaron." };
  if (forma !== "mixto") return { ok: true, forma: forma as FormaPago, efectivo: null };
  const crudo = String(formData.get("pago_efectivo") ?? "");
  const efectivo = Number(crudo);
  if (crudo === "" || !Number.isFinite(efectivo) || efectivo < 0) {
    return { ok: false, error: "Cargá cuánto te pagaron en efectivo." };
  }
  if (total != null && efectivo > total) {
    return { ok: false, error: "El efectivo no puede ser más que el total de la venta." };
  }
  return { ok: true, forma: "mixto", efectivo };
}
