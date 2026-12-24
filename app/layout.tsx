import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ellifoot 98 — O teu clube, a tua história",
  description: "Jogo de gestão de futebol com espírito clássico.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-PT"><body>{children}</body></html>;
}
