import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mister 26 — Gestão de Futebol",
  description: "Um jogo independente de gestão de futebol com espírito retro dos anos 90.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-PT"><body>{children}</body></html>;
}
