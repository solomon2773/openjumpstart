import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/montserrat";
// The other fonts a site can pick on its Design page. Each line only adds a
// short description of the font. A visitor's browser downloads a font file
// only when the page really uses it.
import "@fontsource-variable/source-sans-3";
import "@fontsource-variable/nunito";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/lora";
import "@fontsource-variable/playfair-display";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "openjumpstart",
    template: "%s · openjumpstart",
  },
  description:
    "An open source website platform for nonprofits, managed from an admin screen or by chat.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
