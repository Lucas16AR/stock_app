import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Default 1 MB: no alcanzaba para subir fotos. Vercel corta a 4,5 MB
      // por request, así que no tiene sentido subirlo más. Las fotos se
      // achican en el navegador (FotosInput) para entrar en este tope.
      bodySizeLimit: "4mb",
    },
  },
  images: {
    // Las fotos se sirven tal cual están en Supabase, sin el optimizador de
    // Vercel: el plan gratis incluye 5.000 transformaciones por mes y, al
    // pasarlas, responde 402 y las fotos salen rotas (pasó el 26/12/2026).
    // Las fotos ya se achican en el navegador al subirlas (FotosInput).
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
