import type { Metadata } from "next";
import type { ReactNode } from "react";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import MotionStyles from "@/src/components/erp/MotionStyles";
import { LanguageProvider } from "@/src/components/erp/Language";

export const metadata: Metadata = {
  title: "FMIC Workforce",
  description: "Employee operations and account access for FMIC.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className="h-full antialiased">
    <body className="min-h-full"><MotionStyles /><LanguageProvider>{children}</LanguageProvider></body>
  </html>;
}
