import type { MetadataRoute } from "next";
import { SITE_NAME } from "@/lib/site";

// Hace que el sitio se pueda instalar en el celular como app (PWA):
// Chrome en Android ofrece "Instalar app" y queda con ícono propio, sin
// barra del navegador. Abre directo en el panel: si no hay sesión, el
// proxy manda al login. El scope es todo el sitio, así el showroom
// también se ve dentro de la app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: "Stock, ventas y catálogo de Indy Caps.",
    lang: "es-AR",
    start_url: "/admin",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // Mismo crema que el fondo del logo, para que la pantalla de carga
    // y el ícono se vean como una sola pieza.
    background_color: "#f9f6f1",
    theme_color: "#f5f2ec",
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/pwa/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Panel", url: "/admin" },
      { name: "Ver la tienda", url: "/" },
    ],
  };
}
