"use client";

import { useMemo, useState } from "react";
import { registrarVenta } from "@/app/admin/(panel)/actions";
import { coincide, textoBuscable } from "@/lib/busqueda";
import { formatARS } from "@/lib/pricing";
import { plural } from "@/lib/acciones";
import { repartirCobrado } from "@/lib/ventas";
import { TrashIcon } from "@/components/icons";
import FormAccion from "./FormAccion";
import CamposPago from "./CamposPago";
import BotonEnviar from "./BotonEnviar";
import Buscador from "./Buscador";
import MiniaturaProducto from "./MiniaturaProducto";
import { btnBorrarIcono, btnPrimario, btnSecundario } from "./estilos";

// Gorra que se puede vender (stock > 0), ya armada en el servidor.
export type GorraVendible = {
  id: number;
  nombre: string;
  ref_interna: string | null;
  precio_venta: number;
  cantidad: number;
  foto: string | null;
  categorias: string[];
};

const campo =
  "w-full rounded-lg border border-input-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-accent";

type Item = { id: number; cantidad: string; precio: string };

const num = (v: string) => (v === "" ? NaN : Number(v));

// Registrar una venta: se elige lo vendido viéndolo (buscador + grilla con
// fotos) y se pueden sumar más productos a la misma venta. Con varios,
// abajo va lo que se cobró en total y se ve cómo queda repartido el
// descuento (misma cuenta que la base: repartirCobrado).
export default function VentaForm({ gorras, hoy }: { gorras: GorraVendible[]; hoy: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [eligiendo, setEligiendo] = useState(true);
  const [cobrado, setCobrado] = useState<string | null>(null); // null: igual al total de lista
  const [busqueda, setBusqueda] = useState("");
  // Cambia después de cada venta para volver a montar la fecha (hoy).
  const [vuelta, setVuelta] = useState(0);

  const porId = useMemo(() => new Map(gorras.map((g) => [g.id, g])), [gorras]);
  const filas = items.flatMap((it) => {
    const g = porId.get(it.id);
    return g ? [{ it, g }] : [];
  });
  const disponibles = gorras.filter((g) => !items.some((it) => it.id === g.id));

  const validos = filas.every(({ it }) => num(it.cantidad) > 0 && num(it.precio) >= 0);
  const lista = filas.reduce((acc, { it }) => acc + (num(it.cantidad) || 0) * (num(it.precio) || 0), 0);
  const varios = filas.length > 1;
  const cobradoTexto = cobrado ?? String(lista);
  const cobradoNum = num(cobradoTexto);
  const diferencia = Number.isFinite(cobradoNum) ? cobradoNum - lista : 0;
  const reparto =
    varios && validos && Number.isFinite(cobradoNum) && cobradoNum >= 0
      ? repartirCobrado(
          filas.map(({ it }) => ({ cantidad: num(it.cantidad), precio: num(it.precio) })),
          cobradoNum
        )
      : null;

  function agregar(g: GorraVendible) {
    setItems((prev) => [...prev, { id: g.id, cantidad: "1", precio: g.precio_venta > 0 ? String(g.precio_venta) : "" }]);
    setEligiendo(false);
    setBusqueda("");
  }

  function cambiar(id: number, campo: "cantidad" | "precio", valor: string) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, [campo]: valor } : it)));
  }

  function quitar(id: number) {
    const quedan = items.filter((it) => it.id !== id);
    setItems(quedan);
    if (quedan.length < 2) setCobrado(null);
    if (quedan.length === 0) setEligiendo(true);
  }

  function reiniciar() {
    setItems([]);
    setCobrado(null);
    setEligiendo(true);
    setBusqueda("");
    setVuelta((n) => n + 1);
  }

  const payload = JSON.stringify(
    filas.map(({ it }) => ({ producto_id: it.id, cantidad: num(it.cantidad), precio: it.precio }))
  );

  return (
    <FormAccion
      accion={registrarVenta}
      alTerminarBien={reiniciar}
      className="flex flex-col gap-4 rounded-2xl bg-card p-4 ring-1 ring-border"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Registrar una venta</h2>
        {filas.length > 0 && (
          <span className="text-xs text-muted">{plural(filas.length, "producto")}</span>
        )}
      </div>

      {filas.length > 0 && (
        <>
          <input type="hidden" name="items" value={payload} />
          <ul className="flex flex-col gap-3">
            {filas.map(({ it, g }, i) => (
              <li key={g.id} className="flex flex-col gap-3 rounded-xl bg-background p-3 ring-1 ring-border sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <MiniaturaProducto path={g.foto} className="h-16 w-16 sm:h-20 sm:w-20" sizes="80px" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-foreground">{g.nombre}</p>
                    {g.ref_interna && <p className="truncate text-xs text-muted">{g.ref_interna}</p>}
                    <p className="text-xs text-muted">
                      Stock {g.cantidad}
                      {g.precio_venta > 0 && <> · <span className="text-accent">{formatARS(g.precio_venta)}</span></>}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => quitar(g.id)}
                    aria-label={`Sacar «${g.nombre}» de la venta`}
                    className={`${btnBorrarIcono} shrink-0 sm:order-last`}
                  >
                    <TrashIcon className="h-[18px] w-[18px]" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:w-64">
                  <div>
                    <label htmlFor={`venta-cantidad-${g.id}`} className="mb-1 block text-xs text-muted">Cantidad</label>
                    <input
                      id={`venta-cantidad-${g.id}`}
                      type="number"
                      min={1}
                      max={g.cantidad}
                      required
                      value={it.cantidad}
                      onChange={(e) => cambiar(g.id, "cantidad", e.target.value)}
                      className={campo}
                    />
                  </div>
                  <div>
                    <label htmlFor={`venta-precio-${g.id}`} className="mb-1 block text-xs text-muted">
                      Precio (c/u)
                    </label>
                    <input
                      id={`venta-precio-${g.id}`}
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      value={it.precio}
                      onChange={(e) => cambiar(g.id, "precio", e.target.value)}
                      className={campo}
                    />
                  </div>
                  {reparto && diferencia !== 0 && (
                    <p className="col-span-2 text-xs text-muted">
                      Queda en <span className="font-semibold text-foreground">{formatARS(reparto[i])}</span>
                      {num(it.cantidad) > 1 && " c/u"}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {eligiendo ? null : (
            <button
              type="button"
              onClick={() => setEligiendo(true)}
              disabled={disponibles.length === 0}
              className={`${btnSecundario} self-start`}
            >
              + Sumar otro producto
            </button>
          )}
        </>
      )}

      {eligiendo && (
        <div className={filas.length > 0 ? "rounded-xl p-3 ring-1 ring-border" : ""}>
          {filas.length > 0 && (
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">Sumar otro producto</p>
              <button type="button" onClick={() => setEligiendo(false)} className={btnSecundario}>
                Listo
              </button>
            </div>
          )}
          <SelectorGorra gorras={disponibles} busqueda={busqueda} onBuscar={setBusqueda} onElegir={agregar} />
        </div>
      )}

      {filas.length > 0 && (
        <>
          <div key={vuelta} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {varios && (
              <>
                <div>
                  <p className="mb-1 block text-xs text-muted">Total de lista</p>
                  <p className="py-2 text-sm font-semibold text-foreground">{formatARS(lista)}</p>
                </div>
                <div>
                  <label htmlFor="venta-cobrado" className="mb-1 block text-xs text-muted">Cobrado en total</label>
                  <input
                    id="venta-cobrado"
                    type="number"
                    step="1"
                    min={0}
                    name="cobrado"
                    required
                    value={cobradoTexto}
                    onChange={(e) => setCobrado(e.target.value)}
                    className={campo}
                  />
                </div>
              </>
            )}
            <div className="col-span-2">
              <label htmlFor="venta-fecha" className="mb-1 block text-xs text-muted">Fecha de la venta</label>
              <input id="venta-fecha" type="date" name="fecha" required max={hoy} defaultValue={hoy} className={campo} />
            </div>
          </div>

          {varios && diferencia !== 0 && Number.isFinite(cobradoNum) && (
            <p className="-mt-1 text-sm text-muted">
              {diferencia < 0 ? "Descuento" : "Recargo"}:{" "}
              <span className="font-semibold text-accent">{formatARS(Math.abs(diferencia))}</span>
              {lista > 0 && ` (${Math.round((Math.abs(diferencia) / lista) * 100)} %)`}, repartido entre los productos
              según su precio.
            </p>
          )}

          <CamposPago key={`pago-${vuelta}`} total={varios ? (Number.isFinite(cobradoNum) ? cobradoNum : null) : validos ? lista : null} />

          <BotonEnviar textoPendiente="Registrando…" className={`${btnPrimario} sm:self-start`}>
            {varios ? `Registrar venta · ${formatARS(Number.isFinite(cobradoNum) ? cobradoNum : lista)}` : "Registrar venta"}
          </BotonEnviar>
        </>
      )}
    </FormAccion>
  );
}

function SelectorGorra({
  gorras,
  busqueda,
  onBuscar,
  onElegir,
}: {
  gorras: GorraVendible[];
  busqueda: string;
  onBuscar: (v: string) => void;
  onElegir: (g: GorraVendible) => void;
}) {
  const buscables = useMemo(
    () => gorras.map((g) => ({ g, texto: textoBuscable([g.nombre, g.ref_interna, ...g.categorias]) })),
    [gorras]
  );
  const visibles = buscables.filter((b) => coincide(b.texto, busqueda)).map((b) => b.g);

  if (gorras.length === 0) {
    return <p className="py-6 text-center text-sm text-muted">No hay productos con stock para vender.</p>;
  }

  return (
    <div>
      {/* El buscador queda fijo arriba: la que se desplaza es la grilla. */}
      <div className="pb-3">
        <Buscador valor={busqueda} onCambiar={onBuscar} placeholder="Nombre, categoría o referencia…" />
        <p className="mt-2 text-xs text-muted" aria-live="polite">
          {busqueda ? `${visibles.length} de ${gorras.length} productos con stock` : `${gorras.length} productos con stock: tocá el que se vendió`}
        </p>
      </div>

      {visibles.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Ningún producto con stock coincide con la búsqueda.</p>
      ) : (
        <ul className="grid max-h-[65vh] grid-cols-2 gap-3 overflow-y-auto overscroll-contain sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {visibles.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => onElegir(g)}
                className="flex w-full flex-col overflow-hidden rounded-xl bg-background text-left ring-1 ring-border transition hover:ring-accent active:scale-[0.97]"
              >
                <MiniaturaProducto
                  path={g.foto}
                  marco={false}
                  className="aspect-square w-full"
                  sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 200px"
                />
                <span className="flex flex-col gap-0.5 p-2">
                  <span className="truncate text-sm font-semibold text-foreground">{g.nombre}</span>
                  <span className="truncate text-xs text-muted">{g.ref_interna || "\u00a0"}</span>
                  <span className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-accent">{g.precio_venta > 0 ? formatARS(g.precio_venta) : "Sin precio"}</span>
                    <span className="text-muted">Stock {g.cantidad}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
