"use client";

import { useMemo, useState } from "react";
import { formatARS } from "@/lib/pricing";
import { formatFechaCorta } from "@/lib/fechas";
import {
  REPARTO,
  costoMayorAlFijo,
  porcentajeCosto,
  separarPlata,
  separarSegunCosto,
  type ParteMonto,
  type VentaParaSeparar,
} from "@/lib/separar";

// Un rango de días ("AAAA-MM-DD", ambos incluidos) para elegir ventas.
export type Periodo = { clave: string; label: string; desde: string; hasta: string };

const COLORES: Record<string, string> = {
  recompra: "bg-foreground/60",
  facultad: "bg-accent",
  reinversion: "bg-exito",
  personal: "bg-muted",
};

const RECOMPRA_FIJA = REPARTO[0].porcentaje;

const chip = (activo: boolean) =>
  `rounded-full border px-3 py-1 text-sm transition active:scale-95 ${
    activo
      ? "border-accent bg-accent text-white"
      : "border-input-border text-muted hover:bg-hover hover:text-foreground"
  }`;

// Calculadora para separar lo cobrado. Dos modos:
// - "Según lo vendido": se eligen ventas registradas; la recompra es lo que
//   costó de verdad cada producto y la ganancia se reparte 21 : 15 : 7.
// - "Monto a mano": se escribe lo cobrado y se separa con los % fijos.
export default function CalculadoraSeparar({
  ventas,
  periodos,
}: {
  ventas: VentaParaSeparar[];
  periodos: Periodo[];
}) {
  const [modo, setModo] = useState<"ventas" | "manual">(ventas.length > 0 ? "ventas" : "manual");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={modo === "ventas"} onClick={() => setModo("ventas")} className={chip(modo === "ventas")}>
          Según lo vendido
        </button>
        <button type="button" role="tab" aria-selected={modo === "manual"} onClick={() => setModo("manual")} className={chip(modo === "manual")}>
          Monto a mano
        </button>
      </div>
      {modo === "ventas" ? <SegunVentas ventas={ventas} periodos={periodos} /> : <MontoAMano />}
    </div>
  );
}

function SegunVentas({ ventas, periodos }: { ventas: VentaParaSeparar[]; periodos: Periodo[] }) {
  const inicial = periodos.find((p) => ventas.some((v) => v.dia >= p.desde && v.dia <= p.hasta)) ?? periodos[0];
  const [periodo, setPeriodo] = useState(inicial.clave);
  const [sacadas, setSacadas] = useState<Set<number>>(new Set());

  const elegido = periodos.find((p) => p.clave === periodo) ?? periodos[0];
  const delPeriodo = useMemo(
    () => ventas.filter((v) => v.dia >= elegido.desde && v.dia <= elegido.hasta),
    [ventas, elegido]
  );
  // Las fiadas no se separan hasta cobrarlas (se cobran desde Ventas).
  const incluidas = delPeriodo.filter((v) => v.forma !== "fiado" && !sacadas.has(v.id));
  const fiadas = delPeriodo.filter((v) => v.forma === "fiado");
  const enEfectivo = incluidas.reduce((s, v) => s + v.efectivo, 0);
  const enTransferencia = incluidas.reduce((s, v) => s + v.transferencia, 0);
  const sinDato = incluidas.filter((v) => v.forma === null).reduce((s, v) => s + v.cobrado, 0);
  const cobrado = incluidas.reduce((s, v) => s + v.cobrado, 0);
  const costo = incluidas.reduce((s, v) => s + v.costo, 0);
  const partes = separarSegunCosto(cobrado, costo);
  const recompraFija = separarPlata(cobrado)[0].monto;
  const diferencia = partes[0].monto - recompraFija;
  const hayEstimados = incluidas.some((v) => v.costoEstimado);

  const alternar = (id: number) =>
    setSacadas((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(id)) nuevo.delete(id);
      else nuevo.add(id);
      return nuevo;
    });

  return (
    <>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
        <p className="mb-2 text-sm text-muted">¿Qué ventas querés separar?</p>
        <div className="flex flex-wrap gap-2">
          {periodos.map((p) => (
            <button key={p.clave} type="button" onClick={() => setPeriodo(p.clave)} className={chip(p.clave === periodo)}>
              {p.label}
            </button>
          ))}
        </div>

        {delPeriodo.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No hay ventas registradas en ese período.</p>
        ) : (
          <>
            <p className="mt-4 text-xs text-muted">
              Destildá las que ya separaste. Las fiadas no se cuentan hasta que las cobres: cuando te paguen, tocá
              «Fiado» en el historial de Ventas y cargá cómo te pagaron.
            </p>
            <ul className="mt-2 divide-y divide-border">
              {delPeriodo.map((v) => {
                const pct = porcentajeCosto(v.cobrado, v.costo);
                const caro = costoMayorAlFijo(v.cobrado, v.costo);
                const fiada = v.forma === "fiado";
                const incluida = !fiada && !sacadas.has(v.id);
                return (
                  <li key={v.id}>
                    <label
                      className={`flex items-center gap-3 py-2 ${fiada ? "" : "cursor-pointer"} ${incluida ? "" : "opacity-50"}`}
                    >
                      <input
                        type="checkbox"
                        checked={incluida}
                        disabled={fiada}
                        onChange={() => alternar(v.id)}
                        className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-foreground">
                          {v.cantidad > 1 && `${v.cantidad} × `}
                          {v.nombre}
                        </span>
                        <span className="block text-xs text-muted">
                          {formatFechaCorta(`${v.dia}T12:00:00-03:00`)} · costó {formatARS(v.costo)}
                          {v.costoEstimado && " (estimado)"}
                        </span>
                        <span className={`block text-xs ${fiada ? "font-semibold text-accent" : "text-muted"}`}>
                          {textoPago(v)}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block text-sm font-semibold text-foreground">{formatARS(v.cobrado)}</span>
                        <span
                          className={`block text-xs ${caro ? "font-semibold text-accent" : "text-muted"}`}
                          title={`El costo es el ${Math.round(pct)}% de lo que cobraste`}
                        >
                          costo {Math.round(pct)}%
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 flex items-baseline justify-between border-t border-border pt-2">
              <span className="text-sm text-muted">
                {incluidas.length} de {delPeriodo.length} ventas
              </span>
              <span className="font-display text-2xl text-foreground">{formatARS(cobrado)}</span>
            </div>
            {cobrado > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-background p-2 ring-1 ring-border">
                  <span className="block text-xs text-muted">En efectivo</span>
                  <span className="font-semibold text-exito">{formatARS(enEfectivo)}</span>
                </div>
                <div className="rounded-xl bg-background p-2 ring-1 ring-border">
                  <span className="block text-xs text-muted">Por transferencia</span>
                  <span className="font-semibold text-foreground">{formatARS(enTransferencia)}</span>
                </div>
              </div>
            )}
            {sinDato > 0 && (
              <p className="mt-2 text-xs text-muted">
                {formatARS(sinDato)} son de ventas sin forma de pago cargada: podés cargarla tocando «¿Cómo te
                pagaron?» en el historial de Ventas.
              </p>
            )}
            {fiadas.length > 0 && (
              <p className="mt-2 text-xs text-muted">
                Fiado sin cobrar en este período:{" "}
                <strong className="text-accent">{formatARS(fiadas.reduce((s, v) => s + v.cobrado, 0))}</strong> (
                {fiadas.length === 1 ? "1 venta" : `${fiadas.length} ventas`}).
              </p>
            )}
          </>
        )}
      </section>

      {cobrado > 0 && (
        <>
          <Partes partes={partes} usarReal />
          {diferencia !== 0 && (
            <p className="rounded-2xl bg-card p-3 text-sm text-muted ring-1 ring-border">
              Con el {RECOMPRA_FIJA}% fijo hubieras separado {formatARS(recompraFija)} para recompra.{" "}
              {diferencia > 0 ? (
                <>
                  Te faltarían <strong className="text-accent">{formatARS(diferencia)}</strong> para volver a comprar lo
                  que vendiste: estos productos cuestan más que el promedio.
                </>
              ) : (
                <>
                  Te sobrarían <strong className="text-foreground">{formatARS(-diferencia)}</strong>: estos productos
                  dejaron más ganancia que el promedio, y esa diferencia ahora va a las otras partes.
                </>
              )}
            </p>
          )}
          {hayEstimados && (
            <p className="text-xs text-muted">
              Las ventas marcadas como “estimado” no tenían guardado el costo al venderse: se usa el costo de hoy.
            </p>
          )}
        </>
      )}
    </>
  );
}

function textoPago(v: VentaParaSeparar) {
  switch (v.forma) {
    case "efectivo":
      return "Efectivo";
    case "transferencia":
      return "Transferencia";
    case "mixto":
      return `${formatARS(v.efectivo)} efectivo + ${formatARS(v.transferencia)} transf.`;
    case "fiado":
      return "Fiada: todavía no la cobraste";
    default:
      return "Sin forma de pago";
  }
}

function MontoAMano() {
  const [texto, setTexto] = useState("");
  const monto = Number(texto.replace(/\./g, "").replace(",", "."));
  const valido = texto.trim() !== "" && Number.isFinite(monto) && monto >= 0;
  const partes = separarPlata(valido ? monto : 0).map((p) => ({ ...p, porcentajeReal: p.porcentaje }));

  return (
    <>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
        <label htmlFor="separar-monto" className="mb-1 block text-sm text-muted">
          ¿Cuánto cobraste?
        </label>
        <div className="flex items-center gap-2">
          <span className="font-display text-3xl text-muted">$</span>
          <input
            id="separar-monto"
            type="text"
            inputMode="decimal"
            autoFocus
            placeholder="10.000"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="w-full rounded-lg border border-input-border bg-background px-3 py-2 font-display text-3xl text-foreground outline-none focus:border-accent"
          />
        </div>
        {texto.trim() !== "" && !valido && <p className="mt-1 text-xs text-accent">Escribí solo números.</p>}
      </section>

      <Partes partes={partes} />

      <p className="text-sm text-muted">
        Con un monto a mano la recompra es siempre el {RECOMPRA_FIJA}% (el costo promedio). Si son ventas registradas,
        usá <strong className="text-foreground">Según lo vendido</strong>: toma lo que costó cada producto. Las ventas{" "}
        <strong className="text-foreground">fiadas</strong> no se separan hasta que te las pagan.
      </p>
    </>
  );
}

function Partes({ partes, usarReal = false }: { partes: ParteMonto[]; usarReal?: boolean }) {
  const pct = (p: ParteMonto) => (usarReal ? p.porcentajeReal : p.porcentaje);
  return (
    <>
      {/* Barra con la proporción de cada parte */}
      <div className="flex h-3 overflow-hidden rounded-full ring-1 ring-border" aria-hidden>
        {partes.map((p) => (
          <div key={p.clave} className={COLORES[p.clave]} style={{ width: `${pct(p)}%` }} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {partes.map((p) => (
          <section key={p.clave} className="rounded-2xl bg-card p-4 ring-1 ring-border">
            <div className="flex items-center gap-2">
              <span className={`h-3 w-3 rounded-full ${COLORES[p.clave]}`} aria-hidden />
              <h2 className="font-display text-lg text-foreground">{p.nombre}</h2>
              <span className="ml-auto text-sm text-muted">{Math.round(pct(p))}%</span>
            </div>
            <p className="mt-2 font-display text-3xl text-accent">{formatARS(p.monto)}</p>
            <p className="mt-1 text-xs text-muted">
              {usarReal && p.clave === "recompra" ? "Lo que costaron los productos vendidos." : p.detalle}
            </p>
          </section>
        ))}
      </div>
    </>
  );
}
