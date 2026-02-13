"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Switch } from "@/components/ui/switch";

function resolveHidePlacement(searchParams: URLSearchParams): boolean {
  const param = searchParams.get("hidePlacement");
  if (param === null) {
    return true;
  }
  return param === "true";
}

export default function HidePlacementSwitch() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const enabled = resolveHidePlacement(searchParams);

  const handleToggle = useCallback(() => {
    const nextEnabled = !enabled;
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set("hidePlacement", nextEnabled ? "true" : "false");
    const query = nextParams.toString();
    const target = query ? `${pathname}?${query}` : pathname;
    router.replace(target, { scroll: false });
  }, [enabled, pathname, router, searchParams]);

  return (
    <Switch
      checked={enabled}
      onCheckedChange={handleToggle}
      aria-label="Hide placement column"
    />
  );
}
