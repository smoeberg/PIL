import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pil – Piano Learning",
  description: "Klaverundervisning og øvning samlet ét sted.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="da"><body>{children}</body></html>;
}
