// Cuentas de la página Métricas del admin. Funciones puras: la página hace
// los selects y le pasa las filas; acá no se toca Supabase.
import { diaAR, hoyAR, ZONA_AR } from "@/lib/fechas";

export type VentaMetrica = {
  producto_id: number;
  cantidad: number;
  precio_venta: number;
  costo_unitario: number | null;
  fecha: string;
};

export type ProductoMetrica = {
  id: number;
  nombre: string;
  cantidad: number;
  costo: number; // costo total por unidad (compra + envío + extra)
  precio_venta: number;
  foto: string | null;
  categorias: string[];
  ultimaCompra: string | null; // fecha de la última compra (o creación)
};

export type Totales = { unidades: number; ingresos: number; ganancia: number };

const vacio = (): Totales => ({ unidades: 0, ingresos: 0, ganancia: 0 });

// Una venta con el costo que tenía la gorra al venderse; si no lo tiene
// guardado (ventas anteriores a la 006), el costo de hoy.
function sumar(t: Totales, v: VentaMetrica, costoHoy: number) {
  const costo = v.costo_unitario !== null ? Number(v.costo_unitario) : costoHoy;
  t.unidades += v.cantidad;
  t.ingresos += Number(v.precio_venta) * v.cantidad;
  t.ganancia += (Number(v.precio_venta) - costo) * v.cantidad;
}

// "2026-12" del mes de una fecha, en hora argentina.
export function mesAR(fecha: string | Date) {
  return diaAR(fecha).slice(0, 7);
}

// Los últimos `n` meses ("AAAA-MM"), del más viejo al actual.
export function ultimosMeses(n: number, ahora = new Date()) {
  const [a, m] = hoyAR(ahora).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

// "dic 2026" / "diciembre"
export function nombreMes(mes: string, largo = false) {
  const d = new Date(`${mes}-15T12:00:00Z`);
  return d
    .toLocaleDateString("es-AR", {
      timeZone: ZONA_AR,
      month: largo ? "long" : "short",
      ...(largo ? {} : { year: "2-digit" }),
    })
    .replace(".", "");
}

// Días enteros entre una fecha y hoy.
export function diasDesde(fecha: string, ahora = new Date()) {
  return Math.max(0, Math.floor((ahora.getTime() - new Date(fecha).getTime()) / 86_400_000));
}

export function calcularMetricas(
  ventas: VentaMetrica[],
  productos: ProductoMetrica[],
  ahora = new Date(),
  meses = 6,
) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const listaMeses = ultimosMeses(meses, ahora);
  const porMes = new Map(listaMeses.map((m) => [m, vacio()]));
  const total = vacio();
  const porProducto = new Map<number, Totales & { ultimaVenta: string }>();
  const porCategoria = new Map<string, Totales>();
  let sinCosto = 0;

  for (const v of ventas) {
    const p = porId.get(v.producto_id);
    const costoHoy = p?.costo ?? 0;
    if (v.costo_unitario === null) sinCosto++;
    sumar(total, v, costoHoy);

    const mes = porMes.get(mesAR(v.fecha));
    if (mes) sumar(mes, v, costoHoy);

    const prod = porProducto.get(v.producto_id) ?? { ...vacio(), ultimaVenta: v.fecha };
    sumar(prod, v, costoHoy);
    if (v.fecha > prod.ultimaVenta) prod.ultimaVenta = v.fecha;
    porProducto.set(v.producto_id, prod);

    const cats = p?.categorias.length ? p.categorias : ["Sin categoría"];
    for (const c of cats) {
      const t = porCategoria.get(c) ?? vacio();
      sumar(t, v, costoHoy);
      porCategoria.set(c, t);
    }
  }

  const mesActual = listaMeses[listaMeses.length - 1];
  const mesAnterior = listaMeses[listaMeses.length - 2];

  const masVendidas = [...porProducto.entries()]
    .map(([id, t]) => ({ ...t, id, nombre: porId.get(id)?.nombre ?? "Producto borrado", foto: porId.get(id)?.foto ?? null }))
    .sort((a, b) => b.unidades - a.unidades || b.ingresos - a.ingresos)
    .slice(0, 5);

  const categorias = [...porCategoria.entries()]
    .map(([nombre, t]) => ({ nombre, ...t }))
    .sort((a, b) => b.unidades - a.unidades);

  // Plata en stock: lo que costó lo que queda y lo que vale a precio de venta
  // (las gorras sin precio no suman al valor de venta).
  const enStock = productos.filter((p) => p.cantidad > 0);
  const stock = {
    unidades: enStock.reduce((a, p) => a + p.cantidad, 0),
    modelos: enStock.length,
    costo: enStock.reduce((a, p) => a + p.costo * p.cantidad, 0),
    valorVenta: enStock.reduce((a, p) => a + (p.precio_venta || 0) * p.cantidad, 0),
    sinPrecio: enStock.filter((p) => !p.precio_venta).length,
  };

  // Sin movimiento: con stock y sin ventas en los últimos 30 días. Se mide
  // desde la última venta o, si nunca se vendió, desde la última compra.
  const sinMovimiento = enStock
    .map((p) => {
      const ultimaVenta = porProducto.get(p.id)?.ultimaVenta ?? null;
      const desde = ultimaVenta ?? p.ultimaCompra;
      return { ...p, ultimaVenta, dias: desde ? diasDesde(desde, ahora) : null };
    })
    .filter((p) => p.dias === null || p.dias >= 30)
    .sort((a, b) => (b.dias ?? Infinity) - (a.dias ?? Infinity));

  return {
    total,
    sinCosto,
    meses: listaMeses.map((m) => ({ mes: m, ...porMes.get(m)! })),
    mesActual: { mes: mesActual, ...porMes.get(mesActual)! },
    mesAnterior: { mes: mesAnterior, ...porMes.get(mesAnterior)! },
    masVendidas,
    categorias,
    stock,
    sinMovimiento,
  };
}

// "+25 %" / "−10 %" contra el mes anterior; null si no hay con qué comparar.
export function variacion(actual: number, anterior: number) {
  if (!anterior) return null;
  return Math.round(((actual - anterior) / Math.abs(anterior)) * 100);
}

// ---------- Visitas y WhatsApp (tabla `eventos`) ----------

export type EventoMetrica = {
  tipo: "vista" | "whatsapp";
  producto_id: number | null;
  visitante: string | null;
  origen: string | null;
  fecha: string;
};

// Los últimos `n` días ("AAAA-MM-DD", hora argentina), del más viejo a hoy.
export function ultimosDias(n: number, ahora = new Date()) {
  const [a, m, d] = hoyAR(ahora).split("-").map(Number);
  return Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(a, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10),
  );
}

export function calcularVisitas(
  eventos: EventoMetrica[],
  ventas: VentaMetrica[],
  dias: string[],
  nombreOrigen: (host: string | null) => string,
) {
  const desde = dias[0];
  const porDia = new Map(dias.map((d) => [d, { vistas: 0, personas: new Set<string>(), whatsapp: 0 }]));
  const personas = new Set<string>();
  const escribieron = new Set<string>();
  let vistas = 0;
  let whatsapp = 0;
  const porProducto = new Map<number, { vistas: number; personas: Set<string>; whatsapp: number; vendidas: number }>();
  const origenes = new Map<string, number>();

  const prod = (id: number) => {
    let p = porProducto.get(id);
    if (!p) porProducto.set(id, (p = { vistas: 0, personas: new Set(), whatsapp: 0, vendidas: 0 }));
    return p;
  };

  for (const e of eventos) {
    // Sin id de visitante (navegador que no deja guardar), cada evento
    // cuenta como una persona.
    const quien = e.visitante ?? `anon-${e.fecha}`;
    const dia = porDia.get(diaAR(e.fecha));
    if (e.tipo === "vista") {
      vistas++;
      personas.add(quien);
      dia?.personas.add(quien);
      if (dia) dia.vistas++;
      if (e.producto_id) {
        const p = prod(e.producto_id);
        p.vistas++;
        p.personas.add(quien);
      }
      if (e.origen) {
        const o = nombreOrigen(e.origen);
        origenes.set(o, (origenes.get(o) ?? 0) + 1);
      }
    } else {
      whatsapp++;
      escribieron.add(quien);
      if (dia) dia.whatsapp++;
      if (e.producto_id) prod(e.producto_id).whatsapp++;
    }
  }

  for (const v of ventas) {
    if (diaAR(v.fecha) >= desde && porProducto.has(v.producto_id)) prod(v.producto_id).vendidas += v.cantidad;
  }

  // Las visitas que llegaron sin un sitio de origen (escribieron la
  // dirección, un link guardado, o el navegador no lo dice).
  const conOrigen = [...origenes.values()].reduce((a, n) => a + n, 0);
  if (personas.size > conOrigen) origenes.set("Directo / sin dato", personas.size - conOrigen);

  return {
    vistas,
    personas: personas.size,
    whatsapp,
    escribieron: escribieron.size,
    dias: dias.map((d) => {
      const x = porDia.get(d)!;
      return { dia: d, vistas: x.vistas, personas: x.personas.size, whatsapp: x.whatsapp };
    }),
    productos: [...porProducto.entries()]
      .map(([id, p]) => ({ id, vistas: p.vistas, personas: p.personas.size, whatsapp: p.whatsapp, vendidas: p.vendidas }))
      .sort((a, b) => b.whatsapp - a.whatsapp || b.personas - a.personas),
    origenes: [...origenes.entries()].map(([nombre, n]) => ({ nombre, n })).sort((a, b) => b.n - a.n),
  };
}
