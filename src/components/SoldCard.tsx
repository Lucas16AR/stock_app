import Link from "next/link";
import Image from "next/image";
import { ProductoPublico } from "@/lib/types";
import { fotoUrl } from "@/lib/pricing";
import { SUPABASE_URL } from "@/lib/config";

// Tarjeta de la sección "Ya vendidas" del showroom: más chica que la de
// una gorra disponible, en blanco y negro (recupera el color al pasar el
// mouse) y sin precio. Sirve de muestrario de lo que ya se trajo.
export default function SoldCard({ producto }: { producto: ProductoPublico }) {
  const foto = (producto.fotos_producto ?? []).slice().sort((a, b) => a.orden - b.orden)[0];

  return (
    <Link
      href={`/producto/${producto.id}`}
      className="group flex flex-col gap-1.5"
      aria-label={`${producto.nombre} (vendida)`}
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-hover ring-1 ring-border transition group-hover:ring-accent">
        {foto ? (
          <Image
            src={fotoUrl(SUPABASE_URL, foto.path)}
            alt=""
            fill
            sizes="(max-width: 640px) 33vw, (max-width: 1024px) 25vw, 16vw"
            className="object-cover grayscale transition duration-500 group-hover:scale-105 group-hover:grayscale-0"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted">Sin foto</div>
        )}
        <span className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-paper backdrop-blur-sm">
          Vendida
        </span>
      </div>
      <h3 className="truncate px-0.5 font-display text-base leading-none text-muted transition group-hover:text-foreground">
        {producto.nombre}
      </h3>
    </Link>
  );
}
