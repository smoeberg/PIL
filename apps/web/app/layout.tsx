import type { Metadata } from "next";
import "./globals.css";
import "./design-system/tokens.css";
import "./design-system/portal-shell.css";
import "./design-system/admin.css";

export const metadata: Metadata = {
  title: "Pil – Piano Learning",
  description: "Klaverundervisning og øvning samlet ét sted.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="da"><body>{children}</body></html>;
}
