import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Pilates Club ® | Estudio Boutique en Recoleta",
    template: "%s | Pilates Club ®",
  },
  description:
    "Tu lugar para entrenar, moverte y conectarte. Pilates Reformer, Reformer Flow, Avanzado, Sculpt y Legs & Core en Av. Santa Fe 3138, Recoleta.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#F5F4F0",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR" className={`${cormorant.variable} ${jakarta.variable}`}>
      <body className="min-h-dvh flex flex-col">{children}</body>
    </html>
  );
}