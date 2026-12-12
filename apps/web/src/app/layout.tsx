import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap", axes: ["wdth"] });

export const metadata: Metadata = {
  title: "DUOVERSE",
  description: "Des jeux pour jouer à deux, ensemble ou à distance.",
  applicationName: "DUOVERSE",
  authors: [{ name: "MIET" }],
  creator: "MIET",
  publisher: "MIET",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "DUOVERSE" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#eef0f5", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${archivo.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
