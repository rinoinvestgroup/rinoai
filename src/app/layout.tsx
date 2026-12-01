import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";

// Rino Invest Group brand fonts (same as rinoinvest.com). Both are SIL OFL Google Fonts.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], weight: ["600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: "TICK · Rino Invest Group",
  description: "Leads, AI receptionist, sales pipeline, marketing and finance in one screen.",
};

export const viewport: Viewport = { themeColor: "#0B1D3A", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <body>{children}</body>
    </html>
  );
}
