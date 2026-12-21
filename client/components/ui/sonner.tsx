"use client"

import type { CSSProperties } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

/**
 * Sonner themed with the site tokens instead of `richColors`, whose info
 * colours fail contrast (#185). Every toast is a popover surface; the type
 * shows in the icon colour. Text pairs are in tests/unit/themeContrast.test.ts.
 *
 * Toasts sit at the bottom centre (#441): the top is the header's, with the
 * nav and the account button, which a toast there covered and intercepted taps
 * for. Below lg `--toast-bottom` (globals.css) lifts them above the tab bar.
 * Sonner's own `mobileOffset` applies under 600px only, so one variable
 * serves both ranges.
 */
export function Toaster({ colorScheme, ...props }: ToasterProps & { colorScheme: "light" | "dark" }) {
  return (
    <Sonner
      theme={colorScheme}
      position="bottom-center"
      offset={{ bottom: "var(--toast-bottom)" }}
      mobileOffset={{ bottom: "var(--toast-bottom)" }}
      duration={2000}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "font-sans shadow-lg",
          title: "font-semibold",
          description: "text-muted-foreground!",
          success: "[&_[data-icon]]:text-win",
          error: "[&_[data-icon]]:text-loss",
          warning: "[&_[data-icon]]:text-warning",
          info: "[&_[data-icon]]:text-highlight",
        },
      }}
      {...props}
    />
  )
}
