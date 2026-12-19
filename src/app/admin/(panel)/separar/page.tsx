import { createClient } from "@/lib/supabase/server";
import { hoyAR, inicioMesAR, nombreMesAR } from "@/lib/fechas";
import CalculadoraSeparar, { type Atajo } from "@/components/admin/CalculadoraSeparar";

export const revalidate = 0;

type VentaSuma = { cantidad: number; precio_venta: number; fecha: string };

// Calculadora para separar la plata de las ventas (recompra, facultad,
// reinversión y personal). Los atajos suman lo vendido hoy y en el mes.
export default async function SepararPage() {
  const supabase = await createClient();
  const inicioHoy = `${hoyAR()}T00:00:00-03:00`;
  const { data } = await supabase
    .from("ventas")
    .select("cantidad, precio_venta, fecha")
    .gte("fecha", inicioMesAR())
    .returns<VentaSuma[]>();

  const ventas = data ?? [];
  const suma = (vs: VentaSuma[]) => vs.reduce((s, v) => s + v.cantidad * Number(v.precio_venta), 0);
  const delMes = suma(ventas);
  const deHoy = suma(ventas.filter((v) => new Date(v.fecha) >= new Date(inicioHoy)));

  const atajos: Atajo[] = [];
  if (deHoy > 0) atajos.push({ label: "Vendido hoy", monto: deHoy, nota: "Suma de las ventas registradas hoy" });
  if (delMes > 0)
    atajos.push({ label: `Vendido en ${nombreMesAR()}`, monto: delMes, nota: "Suma de las ventas registradas este mes" });

  return (
    <div>
      <h1 className="font-display text-3xl text-foreground">Separar plata</h1>
      <p className="mb-5 mt-1 text-sm text-muted">
        Escribí lo que cobraste y te digo cuánto va a cada lado.
      </p>
      <CalculadoraSeparar atajos={atajos} />
    </div>
  );
}
