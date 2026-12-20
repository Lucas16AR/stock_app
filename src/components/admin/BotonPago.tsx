"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { cambiarPago } from "@/app/admin/(panel)/actions";
import { formatARS } from "@/lib/pricing";
import { nombreFormaPago, type Pago } from "@/lib/ventas";
import FormAccion from "./FormAccion";
import BotonEnviar from "./BotonEnviar";
import CamposPago from "./CamposPago";
import { btnPrimario } from "./estilos";

const COLOR: Record<string, string> = {
  efectivo: "border-exito/40 text-exito",
  transferencia: "border-input-border text-foreground",
  mixto: "border-input-border text-foreground",
  fiado: "border-accent bg-accent/10 text-accent font-semibold",
  sin: "border-dashed border-input-border text-muted",
};

// Chip con la forma de pago de una venta en el historial. Al tocarlo se
// abre un diálogo para cargarla o corregirla (ej. cobrar una fiada). El
// diálogo va en un portal: en una venta de varios productos el chip está
// dentro de un <summary>, y un clic adentro del diálogo lo plegaría.
export default function BotonPago({ ventaId, total, pago }: { ventaId: number; total: number; pago: Pago }) {
  const [abierto, setAbierto] = useState(false);
  const [dialogo, setDialogo] = useState<HTMLDialogElement | null>(null);
  const detalle =
    pago.forma === "mixto"
      ? `${formatARS(pago.efectivo)} efectivo + ${formatARS(pago.transferencia)} transferencia`
      : null;

  // Se monta al abrir (así arranca con lo guardado) y se desmonta al cerrar.
  const cerrar = () => dialogo?.close();
  const montar = (el: HTMLDialogElement | null) => {
    setDialogo(el);
    if (el && !el.open) el.showModal();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        title={detalle ?? (pago.forma ? `Pagado: ${nombreFormaPago(pago.forma)}` : "Cargar cómo te pagaron")}
        className={`inline-flex max-w-full items-center truncate rounded-full border px-2 py-0.5 text-xs transition hover:bg-hover active:scale-95 ${COLOR[pago.forma ?? "sin"]}`}
      >
        {pago.forma ? nombreFormaPago(pago.forma) : "¿Cómo te pagaron?"}
      </button>

      {abierto &&
        createPortal(
          <dialog
            ref={montar}
            onClose={() => setAbierto(false)}
            className="confirmacion aviso-entrada m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card p-0 text-left text-foreground shadow-xl ring-1 ring-border"
            onClick={(e) => {
              if (e.target === e.currentTarget) cerrar();
            }}
          >
            <FormAccion
              accion={cambiarPago.bind(null, ventaId)}
              alTerminarBien={cerrar}
              className="flex flex-col gap-4 p-5"
            >
              <div>
                <h2 className="text-base font-semibold text-foreground">Forma de pago</h2>
                <p className="mt-1 text-sm text-muted">
                  Venta de {formatARS(total)}
                  {detalle && ` · ${detalle}`}
                </p>
              </div>
              <CamposPago
                total={total}
                inicial={pago.forma}
                efectivoInicial={pago.forma === "mixto" ? String(pago.efectivo) : ""}
                idBase={`pago-${ventaId}`}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={cerrar}
                  className="rounded-lg border border-input-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-hover active:scale-95"
                >
                  Cancelar
                </button>
                <BotonEnviar textoPendiente="Guardando…" className={`${btnPrimario} text-sm`}>
                  Guardar
                </BotonEnviar>
              </div>
            </FormAccion>
          </dialog>,
          document.body,
        )}
    </>
  );
}
