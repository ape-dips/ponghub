"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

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

  const toggle = useCallback(() => {
    const nextEnabled = !enabled;
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set("hidePlacement", nextEnabled ? "true" : "false");
    const query = nextParams.toString();
    const target = query ? `${pathname}?${query}` : pathname;
    router.replace(target, { scroll: false });
  }, [enabled, pathname, router, searchParams]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={toggle}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 ${
        enabled ? "bg-zinc-900" : "bg-zinc-300"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-150 ${
          enabled ? "translate-x-4" : "translate-x-1"
        }`}
        aria-hidden="true"
      />
    </button>
  );
}
