// Cómo se separa la plata de cada venta (regla acordada en dic 2026).
// Por cada $10.000 cobrados: 57% recompra (lo que costó la gorra, según el
// costo promedio de las ventas), 21% facultad, 15% reinversión, 7% personal.
// Las ventas fiadas se separan recién cuando se cobran.

export type Parte = {
  clave: "recompra" | "facultad" | "reinversion" | "personal";
  nombre: string;
  porcentaje: number;
  detalle: string;
};

export const REPARTO: Parte[] = [
  { clave: "recompra", nombre: "Recompra", porcentaje: 57, detalle: "Lo que costó el producto: para volver a comprarlo." },
  { clave: "facultad", nombre: "Facultad", porcentaje: 21, detalle: "Para la cuota de la facultad." },
  { clave: "reinversion", nombre: "Reinversión", porcentaje: 15, detalle: "Extra para comprar más mercadería." },
  { clave: "personal", nombre: "Para vos", porcentaje: 7, detalle: "Tu parte, para gastar en lo que quieras." },
];

// Reparte un monto en pesos enteros. Lo que sobra por redondear va a la
// recompra, así las partes siempre suman exactamente el monto.
export function separarPlata(monto: number): (Parte & { monto: number })[] {
  const total = Math.max(0, Math.round(Number.isFinite(monto) ? monto : 0));
  const partes = REPARTO.map((p) => ({ ...p, monto: Math.floor((total * p.porcentaje) / 100) }));
  const resto = total - partes.reduce((s, p) => s + p.monto, 0);
  partes[0].monto += resto;
  return partes;
}

// --- Separar según el costo real de lo vendido ---
// El 57% de recompra es un promedio: hay productos que cuestan más (ej. las
// lonas, ~70% de lo que se cobran) y otros menos. Acá la recompra es lo que
// costó de verdad cada producto vendido (ventas.costo_unitario) y lo que
// queda, la ganancia, se reparte entre las otras tres partes manteniendo
// la misma proporción entre ellas (21 : 15 : 7).

export type VentaParaSeparar = {
  id: number;
  nombre: string;
  dia: string; // "AAAA-MM-DD" en hora argentina
  cantidad: number;
  cobrado: number; // precio_venta × cantidad
  costo: number; // costo_unitario × cantidad (o el costo de hoy si no lo tiene)
  costoEstimado: boolean; // true si la venta no tenía el costo guardado
  // Cómo se cobró (migración 010): pesos en efectivo y por transferencia.
  // Una fiada todavía no se cobró y no se separa; sin dato: venta vieja.
  forma: "efectivo" | "transferencia" | "mixto" | "fiado" | null;
  efectivo: number;
  transferencia: number;
};

export type ParteMonto = Parte & { monto: number; porcentajeReal: number };

const RECOMPRA_FIJA = REPARTO[0].porcentaje;

// Qué parte de lo cobrado es costo (0 a 100+). Para marcar los productos
// que se comen más que el 57%.
export function porcentajeCosto(cobrado: number, costo: number) {
  return cobrado > 0 ? (costo / cobrado) * 100 : 0;
}

export function costoMayorAlFijo(cobrado: number, costo: number) {
  return porcentajeCosto(cobrado, costo) > RECOMPRA_FIJA;
}

// Reparte lo cobrado con la recompra igual al costo real. Si se vendió por
// debajo del costo, todo va a recompra y el resto queda en 0. Pesos enteros;
// lo que sobra al redondear la ganancia va a reinversión.
export function separarSegunCosto(cobrado: number, costo: number): ParteMonto[] {
  const total = Math.max(0, Math.round(Number.isFinite(cobrado) ? cobrado : 0));
  const recompra = Math.min(total, Math.max(0, Math.round(Number.isFinite(costo) ? costo : 0)));
  const ganancia = total - recompra;
  const resto = REPARTO.slice(1);
  const pesoResto = resto.reduce((s, p) => s + p.porcentaje, 0);
  const montos = [recompra, ...resto.map((p) => Math.floor((ganancia * p.porcentaje) / pesoResto))];
  const sobra = total - montos.reduce((s, m) => s + m, 0);
  montos[REPARTO.findIndex((p) => p.clave === "reinversion")] += sobra;
  return REPARTO.map((p, i) => ({
    ...p,
    monto: montos[i],
    porcentajeReal: total > 0 ? (montos[i] / total) * 100 : 0,
  }));
}
