"use client";

import { useState } from "react";
import { formatARS } from "@/lib/pricing";
import { FORMAS_PAGO, type FormaPago } from "@/lib/ventas";

const campo =
  "w-full rounded-lg border border-input-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-accent";

// Cómo se cobró una venta: efectivo, transferencia, una parte de cada una
// o fiado. Manda `pago_forma` y, con "Efectivo + transf.", `pago_efectivo`
// (el resto es transferencia). Lo leen las acciones con leerPago().
export default function CamposPago({
  total,
  inicial = null,
  efectivoInicial = "",
  idBase = "pago",
}: {
  // Lo que se cobra en total, para mostrar cuánto queda en transferencia.
  total: number | null;
  inicial?: FormaPago | null;
  efectivoInicial?: string;
  idBase?: string;
}) {
  const [forma, setForma] = useState<FormaPago | null>(inicial);
  const [efectivo, setEfectivo] = useState(efectivoInicial);
  const efectivoNum = efectivo === "" ? NaN : Number(efectivo);
  const transferencia = total != null && Number.isFinite(efectivoNum) ? total - efectivoNum : null;

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs text-muted">¿Cómo te pagaron?</legend>
      <input type="hidden" name="pago_forma" value={forma ?? ""} />
      <div className="flex flex-wrap gap-2">
        {FORMAS_PAGO.map((f) => {
          const activo = forma === f.clave;
          return (
            <button
              key={f.clave}
              type="button"
              aria-pressed={activo}
              onClick={() => setForma(f.clave)}
              className={`rounded-full border px-3 py-1.5 text-sm transition active:scale-95 ${
                activo
                  ? "border-accent bg-accent text-white"
                  : "border-input-border text-muted hover:bg-hover hover:text-foreground"
              }`}
            >
              {f.nombre}
            </button>
          );
        })}
      </div>

      {forma === "mixto" && (
        <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
          <div>
            <label htmlFor={`${idBase}-efectivo`} className="mb-1 block text-xs text-muted">
              En efectivo
            </label>
            <input
              id={`${idBase}-efectivo`}
              type="number"
              step="1"
              min={0}
              max={total ?? undefined}
              required
              name="pago_efectivo"
              value={efectivo}
              onChange={(e) => setEfectivo(e.target.value)}
              className={campo}
            />
          </div>
          <div>
            <p className="mb-1 block text-xs text-muted">Por transferencia</p>
            <p
              className={`py-2 text-sm font-semibold ${
                transferencia != null && transferencia < 0 ? "text-accent" : "text-foreground"
              }`}
            >
              {transferencia == null ? "—" : formatARS(transferencia)}
            </p>
          </div>
          {transferencia != null && transferencia < 0 && (
            <p className="col-span-2 -mt-2 text-xs text-accent">El efectivo es más que el total de la venta.</p>
          )}
        </div>
      )}
      {forma === "fiado" && (
        <p className="text-xs text-muted">
          Queda como fiado: cuando te paguen, tocá «Fiado» en el historial y cargá cómo te pagaron.
        </p>
      )}
    </fieldset>
  );
}
