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
