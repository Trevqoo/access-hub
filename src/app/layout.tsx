import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { ClientShellProvider } from "@/components/shell/client-shell-provider";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Access Hub — SaaS Access Governance & Lifecycle Platform",
  description:
    "Multi-tenant employee software access management, Joiner/Mover/Leaver lifecycle automation, approvals, and compliance reviews.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased">
        <ClientShellProvider>{children}</ClientShellProvider>
        <Toaster position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}

