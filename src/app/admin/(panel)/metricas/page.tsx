import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { costoTotal, formatARS } from "@/lib/pricing";
import { primeraFoto } from "@/lib/fotos";
import { formatFechaCorta } from "@/lib/fechas";
import { nombreOrigen } from "@/lib/eventos";
import {
  calcularMetricas,
  calcularVisitas,
  nombreMes,
  ultimosDias,
  variacion,
  type EventoMetrica,
  type ProductoMetrica,
  type VentaMetrica,
} from "@/lib/metricas";
import Barras from "@/components/admin/Barras";
import MiniaturaProducto from "@/components/admin/MiniaturaProducto";

export const revalidate = 0;

const DIAS_VISITAS = 30;
const PAGINA = 1000; // filas máximas que devuelve Supabase por consulta

type ProductoConsulta = {
  id: number;
  nombre: string;
  cantidad: number;
  precio_compra: number;
  costo_envio_unitario: number;
  costo_extra: number;
  precio_venta: number;
  fecha_creacion: string;
  fotos_producto: { path: string; orden: number }[] | null;
  categorias: { nombre: string }[] | null;
  compras: { fecha: string }[] | null;
};

const num = new Intl.NumberFormat("es-AR");

function Tarjeta({ titulo, children, className = "" }: { titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-card p-4 ring-1 ring-border ${className}`}>
      <h2 className="font-display text-lg text-foreground">{titulo}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Dato({ label, valor, nota }: { label: string; valor: string; nota?: string | null }) {
  return (
    <div className="rounded-2xl bg-card p-4 ring-1 ring-border">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl text-accent">{valor}</p>
      {nota && <p className="mt-0.5 text-xs text-muted">{nota}</p>}
    </div>
  );
}

function contraMesAnterior(actual: number, anterior: number) {
  const v = variacion(actual, anterior);
  if (v === null) return null;
  if (v === 0) return "Igual que el mes pasado";
  return `${v > 0 ? "▲" : "▼"} ${Math.abs(v)} % vs. el mes pasado`;
}

function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

export default async function MetricasPage() {
  const supabase = await createClient();
  const ahora = new Date();
  const dias = ultimosDias(DIAS_VISITAS, ahora);
  const desde = `${dias[0]}T00:00:00-03:00`;

  // Los eventos pueden pasar las 1000 filas que devuelve Supabase por
  // consulta: se piden de a páginas.
  async function traerEventos() {
    const todos: EventoMetrica[] = [];
    for (let desdeFila = 0; desdeFila < 100 * PAGINA; desdeFila += PAGINA) {
      const { data, error } = await supabase
        .from("eventos")
        .select("tipo, producto_id, visitante, origen, fecha")
        .gte("fecha", desde)
        .order("id")
        .range(desdeFila, desdeFila + PAGINA - 1)
        .returns<EventoMetrica[]>();
      if (error) return { eventos: todos, error };
      todos.push(...(data ?? []));
      if ((data ?? []).length < PAGINA) break;
    }
    return { eventos: todos, error: null };
  }

  const [{ data: ventasData, error: errorVentas }, { data: productosData, error: errorProductos }, { eventos, error: errorEventos }] =
    await Promise.all([
      supabase.from("ventas").select("producto_id, cantidad, precio_venta, costo_unitario, fecha").returns<VentaMetrica[]>(),
      supabase
        .from("productos")
        .select(
          "id, nombre, cantidad, precio_compra, costo_envio_unitario, costo_extra, precio_venta, fecha_creacion, fotos_producto(path, orden), categorias(nombre), compras(fecha)",
        )
        .returns<ProductoConsulta[]>(),
      traerEventos(),
    ]);

  if (errorVentas || errorProductos) {
    return (
      <div>
        <h1 className="font-display text-2xl text-foreground">Métricas</h1>
        <p role="alert" className="mt-4 rounded-2xl bg-card px-4 py-6 text-sm text-accent ring-1 ring-border">
          No se pudieron cargar las métricas. Recargá la página en un rato.
        </p>
      </div>
    );
  }

  const productos: ProductoMetrica[] = (productosData ?? []).map((p) => {
    const compras = (p.compras ?? []).map((c) => c.fecha).sort();
    return {
      id: p.id,
      nombre: p.nombre,
      cantidad: p.cantidad,
      costo: costoTotal(p),
      precio_venta: Number(p.precio_venta) || 0,
      foto: primeraFoto(p.fotos_producto)?.path ?? null,
      categorias: (p.categorias ?? []).map((c) => c.nombre),
      ultimaCompra: compras[compras.length - 1] ?? p.fecha_creacion,
    };
  });
  const porId = new Map(productos.map((p) => [p.id, p]));
  const ventas = ventasData ?? [];

  const m = calcularMetricas(ventas, productos, ahora);
  const v = calcularVisitas(eventos, ventas, dias, nombreOrigen);
  const margenMes = m.mesActual.ingresos ? Math.round((m.mesActual.ganancia / m.mesActual.ingresos) * 100) : null;
  const maxCategoria = Math.max(1, ...m.categorias.map((c) => c.unidades));
  const maxOrigen = Math.max(1, ...v.origenes.map((o) => o.n));

  return (
    <div className="space-y-8">
      <h1 className="font-display text-2xl text-foreground">Métricas</h1>

      {/* ---------- Ventas ---------- */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
          Ventas de {nombreMes(m.mesActual.mes, true)}
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Dato
            label="Ingresos"
            valor={formatARS(m.mesActual.ingresos)}
            nota={contraMesAnterior(m.mesActual.ingresos, m.mesAnterior.ingresos)}
          />
          <Dato
            label="Ganancia"
            valor={formatARS(m.mesActual.ganancia)}
            nota={contraMesAnterior(m.mesActual.ganancia, m.mesAnterior.ganancia)}
          />
          <Dato
            label="Productos vendidos"
            valor={num.format(m.mesActual.unidades)}
            nota={contraMesAnterior(m.mesActual.unidades, m.mesAnterior.unidades)}
          />
          <Dato
            label="Margen sobre lo vendido"
            valor={margenMes === null ? "—" : `${margenMes} %`}
            nota={m.mesActual.unidades ? `Ticket promedio ${formatARS(m.mesActual.ingresos / m.mesActual.unidades)}` : null}
          />
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <Tarjeta titulo="Ingresos de los últimos 6 meses">
            <Barras
              titulo="Ingresos por mes"
              datos={m.meses.map((x) => ({
                clave: x.mes,
                etiqueta: nombreMes(x.mes),
                valor: x.ingresos,
                detalle: `${formatARS(x.ingresos)} · ganancia ${formatARS(x.ganancia)} · ${x.unidades} u.`,
              }))}
            />
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-1 font-normal">Mes</th>
                  <th className="pb-1 text-right font-normal">Vendidos</th>
                  <th className="pb-1 text-right font-normal">Ingresos</th>
                  <th className="pb-1 text-right font-normal">Ganancia</th>
                </tr>
              </thead>
              <tbody>
                {[...m.meses].reverse().map((x) => (
                  <tr key={x.mes} className="border-t border-border">
                    <td className="py-1.5 capitalize">{nombreMes(x.mes, true)}</td>
                    <td className="py-1.5 text-right tabular-nums">{x.unidades}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatARS(x.ingresos)}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatARS(x.ganancia)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Tarjeta>

          <Tarjeta titulo="Los más vendidos">
            {m.masVendidas.length === 0 ? (
              <Vacio>Todavía no hay ventas.</Vacio>
            ) : (
              <ol className="space-y-2">
                {m.masVendidas.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-3">
                    <span className="w-4 text-sm text-muted">{i + 1}</span>
                    <MiniaturaProducto path={p.foto} className="h-10 w-10" sizes="40px" />
                    <Link href={`/admin/productos/${p.id}`} className="min-w-0 flex-1 truncate text-sm hover:text-accent">
                      {p.nombre}
                    </Link>
                    <span className="text-right text-sm tabular-nums">
                      {p.unidades} u.
                      <span className="block text-xs text-muted">{formatARS(p.ingresos)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-4 border-t border-border pt-3 text-xs text-muted">
              Desde el principio: {num.format(m.total.unidades)} productos, {formatARS(m.total.ingresos)} de ingresos y{" "}
              {formatARS(m.total.ganancia)} de ganancia.
            </p>
          </Tarjeta>
        </div>

        {m.categorias.length > 0 && (
          <Tarjeta titulo="Ventas por categoría">
            <ul className="space-y-2">
              {m.categorias.map((c) => (
                <li key={c.nombre} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate">{c.nombre}</span>
                  <span className="h-2.5 rounded-full bg-hover">
                    <span
                      className="block h-full rounded-full bg-accent/80"
                      style={{ width: `${(c.unidades / maxCategoria) * 100}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-muted">
                    {c.unidades} u. · {formatARS(c.ingresos)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">Un producto con varias categorías suma en cada una.</p>
          </Tarjeta>
        )}
        {m.sinCosto > 0 && (
          <p className="text-xs text-muted">
            La ganancia usa el costo de cada producto al venderse. {m.sinCosto === 1 ? "Una venta no lo tiene" : `${m.sinCosto} ventas no lo tienen`}{" "}
            guardado: para {m.sinCosto === 1 ? "esa" : "esas"} se usó el costo de hoy.
          </p>
        )}
      </div>

      {/* ---------- Stock ---------- */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Stock</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Dato label="Productos en stock" valor={num.format(m.stock.unidades)} nota={`${m.stock.modelos} modelos`} />
          <Dato label="Plata invertida (al costo)" valor={formatARS(m.stock.costo)} />
          <Dato
            label="Si vendés todo"
            valor={formatARS(m.stock.valorVenta)}
            nota={m.stock.sinPrecio ? `${m.stock.sinPrecio} sin precio no suman` : null}
          />
          <Dato label="Ganancia por vender" valor={formatARS(m.stock.valorVenta - m.stock.costo)} />
        </div>

        <Tarjeta titulo="Sin movimiento hace 30 días o más">
          {m.sinMovimiento.length === 0 ? (
            <Vacio>Todos los productos con stock se vendieron en el último mes. 🎉</Vacio>
          ) : (
            <>
              <p className="-mt-1 mb-3 text-xs text-muted">
                Con stock y sin ventas en el último mes. Los días se cuentan desde la última venta o, si nunca se vendió,
                desde la última compra.
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {m.sinMovimiento.slice(0, 10).map((p) => (
                  <li key={p.id} className="flex items-center gap-3">
                    <MiniaturaProducto path={p.foto} className="h-10 w-10" sizes="40px" />
                    <Link href={`/admin/productos/${p.id}`} className="min-w-0 flex-1 truncate text-sm hover:text-accent">
                      {p.nombre}
                    </Link>
                    <span className="text-right text-xs text-muted">
                      {p.dias === null ? "—" : `${p.dias} días`}
                      <span className="block">{p.ultimaVenta ? "sin vender" : "nunca vendido"}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {m.sinMovimiento.length > 10 && (
                <p className="mt-3 text-xs text-muted">Y {m.sinMovimiento.length - 10} más.</p>
              )}
            </>
          )}
        </Tarjeta>
      </div>

      {/* ---------- Visitas ---------- */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
          Tienda · últimos {DIAS_VISITAS} días
        </h2>
        {errorEventos && (
          <p role="alert" className="rounded-2xl bg-card px-4 py-3 text-sm text-accent ring-1 ring-border">
            No se pudieron cargar las visitas. Recargá la página en un rato.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Dato label="Personas que entraron" valor={num.format(v.personas)} />
          <Dato label="Páginas vistas" valor={num.format(v.vistas)} />
          <Dato label="Clics a WhatsApp" valor={num.format(v.whatsapp)} />
          <Dato
            label="Personas que escribieron"
            valor={v.personas ? `${Math.round((v.escribieron / v.personas) * 100)} %` : "—"}
            nota={v.personas ? `${v.escribieron} de ${v.personas}` : null}
          />
        </div>

        <Tarjeta titulo="Personas por día">
          <Barras
            titulo="Personas por día"
            cadaEtiqueta={7}
            alto="h-32"
            datos={v.dias.map((d) => ({
              clave: d.dia,
              etiqueta: formatFechaCorta(`${d.dia}T12:00:00-03:00`),
              valor: d.personas,
              detalle: `${d.personas} personas · ${d.vistas} páginas · ${d.whatsapp} WhatsApp`,
            }))}
          />
        </Tarjeta>

        <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
          <Tarjeta titulo="Productos que más interesan">
            {v.productos.length === 0 ? (
              <Vacio>Todavía no hay visitas a productos. Se empiezan a contar desde que sale esta versión.</Vacio>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="pb-1 font-normal">Producto</th>
                      <th className="pb-1 text-right font-normal">Personas</th>
                      <th className="pb-1 text-right font-normal">WhatsApp</th>
                      <th className="pb-1 text-right font-normal">Vendidos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.productos.slice(0, 10).map((p) => {
                      const prod = porId.get(p.id);
                      return (
                        <tr key={p.id} className="border-t border-border">
                          <td className="py-1.5">
                            <Link href={`/admin/productos/${p.id}`} className="flex items-center gap-2 hover:text-accent">
                              <MiniaturaProducto path={prod?.foto} className="h-8 w-8" sizes="32px" />
                              <span className="truncate">{prod?.nombre ?? "Producto borrado"}</span>
                            </Link>
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{p.personas}</td>
                          <td className="py-1.5 text-right tabular-nums">{p.whatsapp}</td>
                          <td className="py-1.5 text-right tabular-nums">{p.vendidas}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="De dónde llegan">
            {v.origenes.length === 0 ? (
              <Vacio>Sin datos todavía.</Vacio>
            ) : (
              <ul className="space-y-2">
                {v.origenes.slice(0, 8).map((o) => (
                  <li key={o.nombre} className="text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="truncate">{o.nombre}</span>
                      <span className="tabular-nums text-muted">{o.n}</span>
                    </div>
                    <span className="mt-1 block h-2 rounded-full bg-hover">
                      <span className="block h-full rounded-full bg-accent/80" style={{ width: `${(o.n / maxOrigen) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Tarjeta>
        </div>
        <p className="text-xs text-muted">
          No cuentan tus visitas mientras estés logueado en el admin. Una persona es un navegador: si alguien entra
          del celu y de la compu, cuenta dos veces.
        </p>
      </div>
    </div>
  );
}
