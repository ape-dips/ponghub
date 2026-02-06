"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Switch } from "@/components/ui/switch";

function resolveHideInactive(searchParams: URLSearchParams): boolean {
  const param = searchParams.get("hideInactive");
  if (param === null) {
    return true;
  }
  return param === "true";
}

export default function HideInactiveSwitch() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const enabled = resolveHideInactive(searchParams);

  const handleToggle = useCallback(() => {
    const nextEnabled = !enabled;
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set("hideInactive", nextEnabled ? "true" : "false");
    const query = nextParams.toString();
    const target = query ? `${pathname}?${query}` : pathname;
    router.replace(target, { scroll: false });
  }, [enabled, pathname, router, searchParams]);

  return (
    <Switch
      checked={enabled}
      onCheckedChange={handleToggle}
      aria-label="Hide inactive players"
    />
  );
}
