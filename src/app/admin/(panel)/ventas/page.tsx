import { createClient } from "@/lib/supabase/server";
import { formatARS } from "@/lib/pricing";
import { primeraFoto } from "@/lib/fotos";
import { plural } from "@/lib/acciones";
import { esDiaValido, formatDiaLargo, hoyAR, nombreMesAR, rangoDiaAR } from "@/lib/fechas";
import { pagoDeVenta, sumarPagos, sumarTotales, totalVacio, totalesPorDia, type TotalDia } from "@/lib/ventas";
import VentaForm, { type GorraVendible } from "@/components/admin/VentaForm";
import CalendarioVentas from "@/components/admin/CalendarioVentas";
import HistorialVentas, { type EntradaVenta, type FilaVenta } from "@/components/admin/HistorialVentas";

export const revalidate = 0;

type Foto = { path: string; orden: number };

type GorraConsulta = {
  id: number;
  nombre: string;
  ref_interna: string | null;
  precio_venta: number;
  cantidad: number;
  fotos_producto: Foto[] | null;
  categorias: { nombre: string }[] | null;
};

type VentaConsulta = {
  id: number;
  cantidad: number;
  precio_venta: number;
  fecha: string;
  conjunta_id: number | null;
  precio_lista: number | null;
  pago_efectivo: number | null;
  pago_transferencia: number | null;
  fiado: boolean;
  ventas_conjuntas: { total_lista: number; total_cobrado: number } | null;
  productos: {
    nombre: string;
    ref_interna: string | null;
    visible_publico: boolean;
    fotos_producto: Foto[] | null;
  } | null;
};

const SELECT_VENTA =
  "id, cantidad, precio_venta, fecha, conjunta_id, precio_lista, pago_efectivo, pago_transferencia, fiado, ventas_conjuntas(total_lista, total_cobrado), productos(nombre, ref_interna, visible_publico, fotos_producto(path, orden))";

export default async function VentasPage(props: PageProps<"/admin/ventas">) {
  const { dia: diaParam } = await props.searchParams;
  const hoy = hoyAR();
  // ?dia=AAAA-MM-DD: el historial de ese día (sin tope de 50).
  const dia = typeof diaParam === "string" && esDiaValido(diaParam) && diaParam <= hoy ? diaParam : null;
  const supabase = await createClient();

  let consultaVentas = supabase.from("ventas").select(SELECT_VENTA);
  if (dia) {
    const { desde, hasta } = rangoDiaAR(dia);
    consultaVentas = consultaVentas.gte("fecha", desde).lt("fecha", hasta);
  }

  const [gorrasRes, ventasRes, mesRes] = await Promise.all([
    supabase
      .from("productos")
      .select("id, nombre, ref_interna, precio_venta, cantidad, fotos_producto(path, orden), categorias(nombre)")
      .gt("cantidad", 0)
      .order("nombre")
      .returns<GorraConsulta[]>(),
    consultaVentas
      .order("fecha", { ascending: false })
      .order("id", { ascending: false })
      .limit(dia ? 1000 : 50)
      .returns<VentaConsulta[]>(),
    // Todas las ventas (solo fecha y plata) para marcar en el calendario
    // qué días hubo ventas y sumar el mes.
    supabase
      .from("ventas")
      .select("fecha, cantidad, precio_venta, pago_efectivo, pago_transferencia, fiado")
      .order("fecha", { ascending: false })
      .limit(10000)
      .returns<
        {
          fecha: string;
          cantidad: number;
          precio_venta: number;
          pago_efectivo: number | null;
          pago_transferencia: number | null;
          fiado: boolean;
        }[]
      >(),
  ]);

  const gorras: GorraVendible[] = (gorrasRes.data ?? []).map((g) => ({
    id: g.id,
    nombre: g.nombre,
    ref_interna: g.ref_interna,
    precio_venta: Number(g.precio_venta),
    cantidad: g.cantidad,
    foto: primeraFoto(g.fotos_producto)?.path ?? null,
    categorias: (g.categorias ?? []).map((c) => c.nombre),
  }));

  // Las ventas de varios productos se juntan en una sola entrada, en el
  // lugar de su primer ítem (todas tienen la misma fecha).
  const entradas: EntradaVenta[] = [];
  const conjuntas = new Map<number, Extract<EntradaVenta, { tipo: "conjunta" }>>();
  for (const v of ventasRes.data ?? []) {
    const fila: FilaVenta = {
      id: v.id,
      nombre: v.productos?.nombre ?? "Producto borrado",
      ref_interna: v.productos?.ref_interna ?? null,
      foto: primeraFoto(v.productos?.fotos_producto)?.path ?? null,
      visible: v.productos?.visible_publico ?? false,
      cantidad: v.cantidad,
      precio: Number(v.precio_venta),
      precioLista: v.precio_lista == null ? null : Number(v.precio_lista),
      fecha: v.fecha,
      pago: pagoDeVenta(v),
    };
    if (v.conjunta_id == null) {
      entradas.push({ tipo: "suelta", venta: fila });
      continue;
    }
    let grupo = conjuntas.get(v.conjunta_id);
    if (!grupo) {
      grupo = {
        tipo: "conjunta",
        id: v.conjunta_id,
        fecha: v.fecha,
        totalLista: Number(v.ventas_conjuntas?.total_lista ?? 0),
        totalCobrado: Number(v.ventas_conjuntas?.total_cobrado ?? 0),
        pago: fila.pago,
        items: [],
      };
      conjuntas.set(v.conjunta_id, grupo);
      entradas.push(grupo);
    }
    grupo.items.push(fila);
  }
  for (const g of conjuntas.values()) g.pago = sumarPagos(g.items.map((v) => v.pago));
  const cantidadFilas = ventasRes.data?.length ?? 0;

  const dias = totalesPorDia(mesRes.data ?? []);
  const mes = sumarTotales(Object.entries(dias).filter(([d]) => d.startsWith(hoy.slice(0, 7))).map(([, t]) => t));
  const unidadesMes = mes.unidades;
  const totalMes = mes.total;
  const delDia = dia ? (dias[dia] ?? totalVacio()) : null;
  const error = gorrasRes.error || ventasRes.error || mesRes.error;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-2xl text-foreground">Ventas</h1>

      {error && (
        <p role="alert" className="rounded-2xl bg-card px-4 py-4 text-sm text-accent ring-1 ring-border">
          No se pudieron cargar todos los datos de ventas. Recargá la página en un rato.
        </p>
      )}

      <VentaForm gorras={gorras} hoy={hoy} />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl text-foreground">Historial</h2>
          <p className="text-sm text-muted">
            {delDia ? (
              <>
                {dia === hoy ? "Hoy" : `El ${formatDiaLargo(dia!, hoy)}`}:{" "}
                <span className="font-semibold text-foreground">{plural(delDia.unidades, "producto")}</span>
                {" · "}
                <span className="font-semibold text-accent">{formatARS(delDia.total)}</span>
              </>
            ) : (
              <>
            En {nombreMesAR()}: <span className="font-semibold text-foreground">{plural(unidadesMes, "producto")}</span>
            {" · "}
            <span className="font-semibold text-accent">{formatARS(totalMes)}</span>
              </>
            )}
          </p>
        </div>
        <ComoTePagaron t={delDia ?? mes} />
        <CalendarioVentas key={dia ?? ""} dia={dia} hoy={hoy} dias={dias} />
        <HistorialVentas
          entradas={entradas}
          vacio={dia ? (dia === hoy ? "Todavía no vendiste nada hoy." : "Ese día no hubo ventas.") : undefined}
        />
        {!dia && cantidadFilas === 50 && <p className="text-xs text-muted">Se muestran las últimas 50 ventas. Para ver las de antes, elegí un día en el calendario.</p>}
      </section>
    </div>
  );
}

// Cuánto entró en efectivo y cuánto por transferencia (y cuánto quedó
// fiado) en el día elegido o en el mes.
function ComoTePagaron({ t }: { t: TotalDia }) {
  if (t.total === 0) return null;
  const sinDato = t.total - t.efectivo - t.transferencia - t.fiado;
  const partes = [
    { nombre: "Efectivo", monto: t.efectivo, clase: "text-exito" },
    { nombre: "Transferencia", monto: t.transferencia, clase: "text-foreground" },
    { nombre: "Fiado", monto: t.fiado, clase: "text-accent" },
    { nombre: "Sin dato", monto: sinDato >= 1 ? sinDato : 0, clase: "text-muted" },
  ].filter((p) => p.monto > 0);
  return (
    <p className="-mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      {partes.map((p) => (
        <span key={p.nombre}>
          {p.nombre}: <span className={`font-semibold ${p.clase}`}>{formatARS(p.monto)}</span>
        </span>
      ))}
    </p>
  );
}
