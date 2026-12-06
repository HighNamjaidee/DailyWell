import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DailyWell Customer",
  description: "DailyWell LINE customer portal",
};

export const viewport: Viewport = {
  themeColor: "#50c878",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
