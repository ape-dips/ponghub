import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import SiteHeader from "./components/SiteHeader";
import IdleScreensaver from "./components/IdleScreensaver";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DHack Table Tennis",
  description: "Hackathon-ready table tennis match tracker",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Toaster position="top-center" richColors duration={2000} />
        <IdleScreensaver />
        <SiteHeader />
        <main className="site-main">{children}</main>
      </body>
    </html>
  );
}
