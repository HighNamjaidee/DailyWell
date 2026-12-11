import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { PrinterAutoConnector } from "@/components/printer-auto-connector";

export const metadata: Metadata = {
  title: "DailyWell Store",
  description: "POS and store management for DailyWell",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#50c878",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <PrinterAutoConnector />
          {children}
        </ThemeProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
