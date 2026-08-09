import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "poi-logo.png"],
      // Los iconos se generan desde `public/poi-logo.png`, que mide 72×60. Estuvo
      // declarado directamente como 192×192, 512×512 y maskable: Chrome exige un
      // icono de 192 px real para ofrecer la instalación, así que el PWA no era
      // instalable. Los tres de abajo sí tienen las dimensiones que declaran, y el
      // maskable deja el 20 % de margen que Android recorta según la forma del
      // lanzador.
      manifest: {
        name: "POI Lector - Control de Acceso",
        short_name: "POI Lector",
        description: "Lector QR para control de acceso - Peru On Ice",
        theme_color: "#DC2626",
        background_color: "#ffffff",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/erp\.peruonice\.com\/api\/lector\/.*/i,
            handler: "NetworkFirst",
            options: {
              cacheName: "api-cache",
              expiration: { maxEntries: 100, maxAgeSeconds: 86400 },
              networkTimeoutSeconds: 5,
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { "@": "/src" },
  },
});
