import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono, Bebas_Neue, DM_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import AppShell from "@/components/AppShell";
import { resolveThemeName, THEME_COOKIE, themes, themeToCss } from "@/lib/themes";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const bebasNeue = Bebas_Neue({
  variable: "--font-bebas-neue",
  subsets: ["latin"],
  weight: "400",
});

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Ponghub",
  description: "Table tennis match tracker",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const themeName = resolveThemeName((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html lang="en" data-theme={themeName} suppressHydrationWarning>
      <head>
        <style id="theme-tokens" dangerouslySetInnerHTML={{ __html: themeToCss(themes[themeName]) }} />
        {/*
          Dark themes are already dark, so tell Dark Reader to stand down.
          Without this it detects the dark color-scheme, skips its own theme,
          but leaves link colors and SVG overrides behind. ThemeSwatchItems
          adds it when switching to a dark theme without a reload.
        */}
        {themes[themeName].colorScheme === "dark" ? <meta name="darkreader-lock" /> : null}
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${bebasNeue.variable} ${dmMono.variable} antialiased`}
      >
        <Toaster position="top-center" richColors duration={2000} />
        <AppShell>{children}</AppShell>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
