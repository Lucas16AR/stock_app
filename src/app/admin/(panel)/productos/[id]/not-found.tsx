import NoExiste from "@/components/admin/NoExiste";

export default function GorraNoExiste() {
  return (
    <NoExiste
      titulo="Este producto ya no existe"
      detalle="Puede haberse borrado. Fijate en el listado de productos."
      volverA="/admin/productos"
      textoVolver="Volver a productos"
    />
  );
}
