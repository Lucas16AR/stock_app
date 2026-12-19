"use client";

import { useState } from "react";
import { formatARS } from "@/lib/pricing";
import { separarPlata } from "@/lib/separar";

export type Atajo = { label: string; monto: number; nota: string };

const COLORES: Record<string, string> = {
  recompra: "bg-foreground/60",
  facultad: "bg-accent",
  reinversion: "bg-exito",
  personal: "bg-muted",
};

// Calculadora para separar lo cobrado según la regla de REPARTO. Se
// escribe el monto a mano o se toca un atajo (lo vendido hoy / este mes).
export default function CalculadoraSeparar({ atajos }: { atajos: Atajo[] }) {
  const [texto, setTexto] = useState("");
  const monto = Number(texto.replace(/\./g, "").replace(",", "."));
  const valido = texto.trim() !== "" && Number.isFinite(monto) && monto >= 0;
  const partes = separarPlata(valido ? monto : 0);

  return (
    <div className="flex flex-col gap-4">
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
        {atajos.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {atajos.map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={() => setTexto(String(Math.round(a.monto)))}
                className="rounded-full border border-input-border px-3 py-1 text-sm text-muted transition hover:bg-hover hover:text-foreground active:scale-95"
                title={a.nota}
              >
                {a.label}: <span className="font-semibold text-foreground">{formatARS(a.monto)}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Barra con la proporción de cada parte */}
      <div className="flex h-3 overflow-hidden rounded-full ring-1 ring-border" aria-hidden>
        {partes.map((p) => (
          <div key={p.clave} className={COLORES[p.clave]} style={{ width: `${p.porcentaje}%` }} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {partes.map((p) => (
          <section key={p.clave} className="rounded-2xl bg-card p-4 ring-1 ring-border">
            <div className="flex items-center gap-2">
              <span className={`h-3 w-3 rounded-full ${COLORES[p.clave]}`} aria-hidden />
              <h2 className="font-display text-lg text-foreground">{p.nombre}</h2>
              <span className="ml-auto text-sm text-muted">{p.porcentaje}%</span>
            </div>
            <p className="mt-2 font-display text-3xl text-accent">{formatARS(p.monto)}</p>
            <p className="mt-1 text-xs text-muted">{p.detalle}</p>
          </section>
        ))}
      </div>

      <p className="text-sm text-muted">
        Las ventas <strong className="text-foreground">fiadas</strong> no se separan hasta que te las pagan: si en lo
        vendido hay algo fiado, restalo antes o escribí solo lo que cobraste.
      </p>
    </div>
  );
}
