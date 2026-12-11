import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist-next" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono-next" });

export const metadata: Metadata = {
  title: "FleetGuard — unofficial demo for Boat sandboxes",
  description: "Customer-side quota admission, runaway kill switch, lifecycle tracking, and audit receipts for agent VM fleet demos.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geist.className} ${geist.variable} ${mono.variable}`}>{children}</body>
    </html>
  );
}
