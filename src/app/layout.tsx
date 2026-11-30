import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TICK · Rino Invest Group",
  description: "Leads, AI receptionist, sales pipeline, marketing and finance in one screen.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
