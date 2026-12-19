"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatDiaLargo, sumarDias } from "@/lib/fechas";
import { formatARS } from "@/lib/pricing";
import { plural } from "@/lib/acciones";
import type { TotalDia } from "@/lib/ventas";
import { btnIcono, btnSecundario } from "./estilos";

const SEMANA = ["L", "M", "M", "J", "V", "S", "D"];

// "AAAA-MM" ± n meses.
function sumarMeses(mes: string, n: number) {
  const d = new Date(`${mes}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

// Días del mes en una grilla que arranca el lunes (null = hueco).
function grillaMes(mes: string) {
  const primero = new Date(`${mes}-01T12:00:00Z`);
  const huecos = (primero.getUTCDay() + 6) % 7;
  const cantidad = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0)).getUTCDate();
  const celdas: (string | null)[] = Array(huecos).fill(null);
  for (let i = 1; i <= cantidad; i++) celdas.push(`${mes}-${String(i).padStart(2, "0")}`);
  return celdas;
}

function nombreMes(mes: string) {
  return new Date(`${mes}-01T12:00:00Z`).toLocaleDateString("es-AR", { timeZone: "UTC", month: "long", year: "numeric" });
}

// Elegir un día para ver su historial de ventas: un botón que despliega un
// calendario con los días que tuvieron ventas marcados, y flechas para
// pasar al día anterior o siguiente. El día va en la URL (?dia=AAAA-MM-DD).
export default function CalendarioVentas({
  dia,
  hoy,
  dias,
}: {
  dia: string | null;
  hoy: string;
  dias: Record<string, TotalDia>;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [mes, setMes] = useState((dia ?? hoy).slice(0, 7));
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", cerrar);
    document.addEventListener("keydown", cerrar);
    return () => {
      document.removeEventListener("mousedown", cerrar);
      document.removeEventListener("keydown", cerrar);
    };
  }, [abierto]);

  const elegir = (d: string) => {
    setAbierto(false);
    router.push(`/admin/ventas?dia=${d}`, { scroll: false });
  };

  const totalMes = Object.entries(dias)
    .filter(([d]) => d.startsWith(mes))
    .reduce((acc, [, t]) => ({ unidades: acc.unidades + t.unidades, total: acc.total + t.total }), { unidades: 0, total: 0 });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div ref={caja} className="relative">
        <button
          type="button"
          onClick={() => {
            setMes((dia ?? hoy).slice(0, 7));
            setAbierto((a) => !a);
          }}
          aria-expanded={abierto}
          className={btnSecundario}
        >
          <CalendarioIcon />
          {dia ? "Cambiar día" : "Ver un día"}
        </button>

        {abierto && (
          <div className="absolute left-0 top-full z-20 mt-2 w-72 rounded-2xl bg-card p-3 shadow-xl ring-1 ring-border">
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => setMes(sumarMeses(mes, -1))} className={btnIcono} aria-label="Mes anterior">
                ‹
              </button>
              <span className="text-sm font-semibold text-foreground first-letter:uppercase">{nombreMes(mes)}</span>
              <button
                type="button"
                onClick={() => setMes(sumarMeses(mes, 1))}
                disabled={mes >= hoy.slice(0, 7)}
                className={`${btnIcono} disabled:invisible`}
                aria-label="Mes siguiente"
              >
                ›
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {SEMANA.map((s, i) => (
                <span key={i} className="py-1 text-xs text-muted">
                  {s}
                </span>
              ))}
              {grillaMes(mes).map((d, i) => {
                if (!d) return <span key={`h${i}`} />;
                const t = dias[d];
                const futuro = d > hoy;
                const elegido = d === dia;
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={futuro}
                    onClick={() => elegir(d)}
                    title={t ? `${plural(t.unidades, "producto")} · ${formatARS(t.total)}` : "Sin ventas"}
                    className={`relative flex h-9 items-center justify-center rounded-lg text-sm transition active:scale-90 disabled:opacity-30 ${
                      elegido
                        ? "bg-accent font-semibold text-white"
                        : t
                          ? "bg-accent/10 font-semibold text-foreground hover:bg-accent/20"
                          : "text-muted hover:bg-hover"
                    } ${d === hoy && !elegido ? "ring-1 ring-accent" : ""}`}
                  >
                    {Number(d.slice(8))}
                    {t && !elegido && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-accent" />}
                  </button>
                );
              })}
            </div>

            <p className="mt-3 border-t border-border pt-2 text-center text-xs text-muted">
              {totalMes.unidades > 0 ? (
                <>
                  En el mes: {plural(totalMes.unidades, "producto")} ·{" "}
                  <span className="font-semibold text-accent">{formatARS(totalMes.total)}</span>
                </>
              ) : (
                "Sin ventas este mes"
              )}
            </p>
          </div>
        )}
      </div>

      {dia && (
        <>
          <Link href="/admin/ventas" scroll={false} className={btnSecundario}>
            Ver todas
          </Link>
          <div className="flex items-center gap-1 whitespace-nowrap">
            <Link href={`/admin/ventas?dia=${sumarDias(dia, -1)}`} scroll={false} className={btnIcono} aria-label="Día anterior">
              ‹
            </Link>
            <span className="text-sm font-semibold text-foreground first-letter:uppercase">
              {dia === hoy ? "Hoy" : formatDiaLargo(dia, hoy)}
            </span>
            {dia < hoy ? (
              <Link href={`/admin/ventas?dia=${sumarDias(dia, 1)}`} scroll={false} className={btnIcono} aria-label="Día siguiente">
                ›
              </Link>
            ) : (
              <span className="h-9 w-9" />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function CalendarioIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}
