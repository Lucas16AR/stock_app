import { anularVenta, anularVentaConjunta } from "@/app/admin/(panel)/actions";
import { UndoIcon } from "@/components/icons";
import { formatFecha, formatFechaCorta } from "@/lib/fechas";
import { formatARS } from "@/lib/pricing";
import { plural } from "@/lib/acciones";
import type { Pago } from "@/lib/ventas";
import BotonPago from "./BotonPago";
import BotonBorrar from "./BotonBorrar";
import MiniaturaProducto from "./MiniaturaProducto";
import { btnBorrarIcono } from "./estilos";

export type FilaVenta = {
  id: number;
  nombre: string;
  ref_interna: string | null;
  foto: string | null;
  visible: boolean;
  cantidad: number;
  precio: number;
  // Solo en ventas de varios productos: el precio antes del descuento.
  precioLista: number | null;
  fecha: string;
  pago: Pago;
};

export type EntradaVenta =
  | { tipo: "suelta"; venta: FilaVenta }
  | {
      tipo: "conjunta";
      id: number;
      fecha: string;
      totalLista: number;
      totalCobrado: number;
      // La suma del pago de los ítems (la forma de pago es de la venta entera).
      pago: Pago;
      items: FilaVenta[];
    };

const GRILLA =
  "md:grid md:grid-cols-[4rem_minmax(0,1fr)_6.5rem_4rem_7rem_7rem_2.5rem] md:items-center md:gap-4";

// Historial de ventas: tarjetas en el celular, grilla tipo tabla en la
// compu. Cada venta se puede anular (vuelve al stock). Una venta de varios
// productos es un bloque que se despliega para ver cada ítem, y se anula
// entera.
export default function HistorialVentas({
  entradas,
  vacio = "Todavía no hay ventas registradas.",
}: {
  entradas: EntradaVenta[];
  vacio?: string;
}) {
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-border">
      <div className={`hidden bg-card px-4 py-2 text-sm text-muted ${GRILLA}`}>
        <span />
        <span>Producto</span>
        <span>Fecha</span>
        <span>Cant.</span>
        <span>Precio</span>
        <span>Total</span>
        <span />
      </div>
      <ul>
        {entradas.map((e) =>
          e.tipo === "suelta" ? <FilaHistorial key={`v${e.venta.id}`} v={e.venta} /> : <BloqueConjunta key={`c${e.id}`} c={e} />
        )}
      </ul>
      {entradas.length === 0 && (
        <p className="bg-card px-4 py-8 text-center text-sm text-muted">{vacio}</p>
      )}
    </div>
  );
}

function FilaHistorial({ v }: { v: FilaVenta }) {
  const quien = `«${v.nombre}»${v.ref_interna ? ` (${v.ref_interna})` : ""}`;
  const vuelve = v.cantidad === 1 ? "El producto vuelve al stock (+1)" : `Vuelven ${v.cantidad} unidades al stock`;
  const tienda = v.visible
    ? " y, como está publicado, vuelve a aparecer disponible en la tienda."
    : ". Está oculto: no aparece en la tienda hasta que lo publiques.";

  return (
    <li
      className={`flex items-center gap-3 border-t border-border bg-card px-3 py-2.5 first:border-t-0 md:px-4 md:first:border-t ${GRILLA}`}
    >
      <MiniaturaProducto path={v.foto} />

      <div className="min-w-0 flex-1 md:contents">
        <div className="min-w-0">
          <span className="block truncate text-sm font-semibold text-foreground">{v.nombre}</span>
          {v.ref_interna && <span className="block truncate text-xs text-muted">{v.ref_interna}</span>}
          <span className="mt-1 block">
            <BotonPago ventaId={v.id} total={v.precio * v.cantidad} pago={v.pago} />
          </span>
        </div>
        {/* En el celular: fecha y "2 × $ 12.000" en una línea, debajo del nombre. */}
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted md:contents md:text-sm">
          <span>{formatFecha(v.fecha)}</span>
          <span className="md:text-foreground">
            {v.cantidad}
            <span className="md:hidden"> ×</span>
          </span>
          <span className="md:text-foreground">{formatARS(v.precio)}</span>
        </div>
        <span className="hidden text-sm font-semibold text-accent md:block">{formatARS(v.precio * v.cantidad)}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2 md:contents">
        <span className="text-sm font-semibold text-accent md:hidden">{formatARS(v.precio * v.cantidad)}</span>
        <BotonBorrar
          accion={anularVenta.bind(null, v.id)}
          etiqueta={`Anular la venta de ${quien}`}
          titulo={`¿Anular la venta de ${quien} del ${formatFechaCorta(v.fecha)}?`}
          detalle={`${vuelve}${tienda}`}
          textoConfirmar="Anular venta"
          textoPendiente="Anulando…"
          className={btnBorrarIcono}
        >
          <UndoIcon className="h-[18px] w-[18px]" />
        </BotonBorrar>
      </div>
    </li>
  );
}

function BloqueConjunta({ c }: { c: Extract<EntradaVenta, { tipo: "conjunta" }> }) {
  const unidades = c.items.reduce((acc, v) => acc + v.cantidad, 0);
  const diferencia = c.totalCobrado - c.totalLista;
  const nombres = c.items.map((v) => v.nombre).join(" · ");

  return (
    <li className="border-t border-border bg-card first:border-t-0 md:first:border-t">
      <details className="group">
        <summary
          className={`flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 md:px-4 [&::-webkit-details-marker]:hidden ${GRILLA}`}
        >
          {/* Fotos apiladas de los primeros tres. */}
          <div className="relative h-12 w-12 shrink-0 md:h-12 md:w-16">
            {c.items.slice(0, 3).map((v, i) => (
              <div
                key={v.id}
                className="absolute rounded-lg ring-2 ring-card"
                style={{ left: `${i * 8}px`, top: `${i * 3}px`, zIndex: 3 - i }}
              >
                <MiniaturaProducto path={v.foto} className="h-10 w-10" sizes="40px" />
              </div>
            ))}
          </div>

          <div className="min-w-0 flex-1 md:contents">
            <div className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">
                {plural(unidades, "producto")}{" "}
                <span className="inline-block font-normal text-muted transition group-open:rotate-180">▾</span>
              </span>
              <span className="block truncate text-xs text-muted">{nombres}</span>
              <span className="mt-1 block">
                <BotonPago ventaId={c.items[0].id} total={c.totalCobrado} pago={c.pago} />
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted md:contents md:text-sm">
              <span>{formatFecha(c.fecha)}</span>
              <span className="hidden md:block md:text-foreground">{unidades}</span>
              <span className="md:text-foreground">
                {diferencia !== 0 ? (
                  <>
                    <span className="line-through">{formatARS(c.totalLista)}</span>{" "}
                    <span className="text-accent">
                      {diferencia < 0 ? "−" : "+"}
                      {formatARS(Math.abs(diferencia))}
                    </span>
                  </>
                ) : (
                  <span className="md:invisible">Sin descuento</span>
                )}
              </span>
            </div>
            <span className="hidden text-sm font-semibold text-accent md:block">{formatARS(c.totalCobrado)}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2 md:contents">
            <span className="text-sm font-semibold text-accent md:hidden">{formatARS(c.totalCobrado)}</span>
            <BotonBorrar
              accion={anularVentaConjunta.bind(null, c.id)}
              etiqueta={`Anular la venta de ${plural(unidades, "producto")} del ${formatFechaCorta(c.fecha)}`}
              titulo={`¿Anular la venta de ${plural(unidades, "producto")} del ${formatFechaCorta(c.fecha)}?`}
              detalle={`Se anula entera (${formatARS(c.totalCobrado)}) y vuelven al stock: ${nombres}. Los que estén publicados vuelven a aparecer disponibles en la tienda.`}
              textoConfirmar="Anular venta"
              textoPendiente="Anulando…"
              className={btnBorrarIcono}
            >
              <UndoIcon className="h-[18px] w-[18px]" />
            </BotonBorrar>
          </div>
        </summary>

        <ul className="border-t border-dashed border-border bg-background/60 px-3 py-1 md:px-4">
          {c.items.map((v) => (
            <li key={v.id} className="flex items-center gap-3 py-2 md:pl-20">
              <MiniaturaProducto path={v.foto} className="h-9 w-9" sizes="36px" />
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">{v.nombre}</span>
                {v.ref_interna && <span className="block truncate text-xs text-muted">{v.ref_interna}</span>}
              </div>
              <span className="shrink-0 text-right text-xs text-muted md:text-sm">
                {v.cantidad > 1 && `${v.cantidad} × `}
                {v.precioLista != null && v.precioLista !== v.precio && (
                  <span className="mr-1 line-through">{formatARS(v.precioLista)}</span>
                )}
                <span className="font-semibold text-foreground">{formatARS(v.precio)}</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
