// Gráfico de barras verticales simple (una sola serie), dibujado con
// divs: sin librerías. Al pasar el mouse (o tocar, en el celu) cada barra
// muestra su valor. Las etiquetas de abajo se muestran cada `cadaEtiqueta`
// barras para que no se pisen.
export type Barra = { clave: string; etiqueta: string; valor: number; detalle: string };

export default function Barras({
  datos,
  cadaEtiqueta = 1,
  alto = "h-40",
  titulo,
}: {
  datos: Barra[];
  cadaEtiqueta?: number;
  alto?: string;
  titulo: string;
}) {
  const max = Math.max(1, ...datos.map((d) => d.valor));

  return (
    <div>
      <div role="img" aria-label={titulo} className={`flex items-end gap-[2px] border-b border-border ${alto}`}>
        {datos.map((d) => (
          <div key={d.clave} tabIndex={0} className="group relative flex h-full flex-1 items-end outline-none">
            <div
              className="w-full rounded-t-[4px] bg-accent/80 transition group-hover:bg-accent group-focus:bg-accent"
              style={{ height: d.valor > 0 ? `max(3px, ${(d.valor / max) * 100}%)` : 0 }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-card px-2.5 py-1.5 text-xs text-foreground shadow-lg ring-1 ring-border group-hover:block group-focus:block">
              <p className="font-semibold">{d.etiqueta}</p>
              <p className="text-muted">{d.detalle}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-muted">
        {datos.map((d, i) => (
          <span key={d.clave} className="flex-1 truncate text-center">
            {i % cadaEtiqueta === 0 || i === datos.length - 1 ? d.etiqueta : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
