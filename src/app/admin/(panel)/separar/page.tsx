import { createClient } from "@/lib/supabase/server";
import { diaAR, hoyAR, inicioMesAR, nombreMesAR, sumarDias } from "@/lib/fechas";
import type { VentaParaSeparar } from "@/lib/separar";
import { pagoDeVenta } from "@/lib/ventas";
import CalculadoraSeparar, { type Periodo } from "@/components/admin/CalculadoraSeparar";

export const revalidate = 0;

type VentaFila = {
  id: number;
  cantidad: number;
  precio_venta: number;
  costo_unitario: number | null;
  fecha: string;
  pago_efectivo: number | null;
  pago_transferencia: number | null;
  fiado: boolean;
  productos: {
    nombre: string;
    precio_compra: number | null;
    costo_envio_unitario: number | null;
    costo_extra: number | null;
  } | null;
};

// Calculadora para separar la plata de las ventas (recompra, facultad,
// reinversión y personal). Puede separar un monto escrito a mano (con el
// 57% fijo) o las ventas registradas, con el costo real de cada producto.
// Trae las ventas de este mes y del anterior.
export default async function SepararPage() {
  const supabase = await createClient();
  const hoy = hoyAR();
  const mesActual = hoy.slice(0, 7);
  const mesPasado = sumarDias(`${mesActual}-01`, -1).slice(0, 7);
  const { data } = await supabase
    .from("ventas")
    .select(
      "id, cantidad, precio_venta, costo_unitario, fecha, pago_efectivo, pago_transferencia, fiado, productos(nombre, precio_compra, costo_envio_unitario, costo_extra)"
    )
    .gte("fecha", inicioMesAR(new Date(`${mesPasado}-15T12:00:00Z`)))
    .order("fecha", { ascending: false })
    .returns<VentaFila[]>();

  const ventas: VentaParaSeparar[] = (data ?? []).map((v) => {
    const p = v.productos;
    const costoHoy = Number(p?.precio_compra ?? 0) + Number(p?.costo_envio_unitario ?? 0) + Number(p?.costo_extra ?? 0);
    const unitario = v.costo_unitario !== null ? Number(v.costo_unitario) : costoHoy;
    const pago = pagoDeVenta(v);
    return {
      id: v.id,
      nombre: p?.nombre ?? "Producto borrado",
      dia: diaAR(v.fecha),
      cantidad: v.cantidad,
      cobrado: Number(v.precio_venta) * v.cantidad,
      costo: unitario * v.cantidad,
      costoEstimado: v.costo_unitario === null,
      forma: pago.forma,
      efectivo: pago.efectivo,
      transferencia: pago.transferencia,
    };
  });

  const ayer = sumarDias(hoy, -1);
  const periodos: Periodo[] = [
    { clave: "hoy", label: "Hoy", desde: hoy, hasta: hoy },
    { clave: "ayer", label: "Ayer", desde: ayer, hasta: ayer },
    { clave: "mes", label: `En ${nombreMesAR()}`, desde: `${mesActual}-01`, hasta: hoy },
    {
      clave: "mes-pasado",
      label: `En ${nombreMesAR(new Date(`${mesPasado}-15T12:00:00Z`))}`,
      desde: `${mesPasado}-01`,
      hasta: sumarDias(`${mesActual}-01`, -1),
    },
  ];

  return (
    <div>
      <h1 className="font-display text-3xl text-foreground">Separar plata</h1>
      <p className="mb-5 mt-1 text-sm text-muted">
        Elegí las ventas (o escribí lo que cobraste) y te digo cuánto va a cada lado.
      </p>
      <CalculadoraSeparar ventas={ventas} periodos={periodos} />
    </div>
  );
}
