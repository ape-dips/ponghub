"use client";

import { Palette } from "lucide-react";
import ThemeSwatchItems from "@/components/ThemeSwatchItems";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The site-wide theme, in the footer on every page. */
export default function ThemePicker({ className }: { className: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Theme" title="Theme" className={className}>
        <Palette className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top" className="w-56">
        <ThemeSwatchItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
