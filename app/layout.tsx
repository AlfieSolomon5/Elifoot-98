import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mister 26 — Manager de Futebol",
  description: "Um jogo independente de gestão de futebol com interface clássica inspirada nos managers dos anos 90.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-PT"><body>{children}</body></html>;
}
