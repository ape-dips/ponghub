'use client';

import { useCallback, useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ThemeSwatchItems from '@/components/ThemeSwatchItems';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface LeaderboardSettingsProps {
  placementRulesActive: boolean;
}

function resolveHideInactive(searchParams: URLSearchParams): boolean {
  const param = searchParams.get('hideInactive');
  if (param === null) return false;
  return param === 'true';
}

function resolveHidePlacement(searchParams: URLSearchParams): boolean {
  const param = searchParams.get('hidePlacement');
  if (param === null) return false;
  return param === 'true';
}

export default function LeaderboardSettings({
  placementRulesActive,
}: LeaderboardSettingsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const hideInactive = resolveHideInactive(searchParams);
  const hidePlacement = resolveHidePlacement(searchParams);

  // On mount, sync any saved cookie preferences into the URL if not already set.
  // This keeps the toggle display in sync with what the server rendered via cookies.
  useEffect(() => {
    const urlHideInactive = searchParams.get('hideInactive');
    const urlHidePlacement = searchParams.get('hidePlacement');
    if (urlHideInactive !== null && urlHidePlacement !== null) return;

    const cookieMap: Record<string, string> = {};
    document.cookie.split('; ').filter(Boolean).forEach((c) => {
      const [k, ...rest] = c.split('=');
      if (k) cookieMap[k] = rest.join('=');
    });

    const nextParams = new URLSearchParams(searchParams.toString());
    let changed = false;
    if (urlHideInactive === null && cookieMap.hideInactive !== undefined) {
      nextParams.set('hideInactive', cookieMap.hideInactive);
      changed = true;
    }
    if (urlHidePlacement === null && cookieMap.hidePlacement !== undefined) {
      nextParams.set('hidePlacement', cookieMap.hidePlacement);
      changed = true;
    }
    if (changed) {
      router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleHideInactiveToggle = useCallback(
    (checked: boolean) => {
      document.cookie = `hideInactive=${checked}; path=/; max-age=31536000`;
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.set('hideInactive', checked ? 'true' : 'false');
      const query = nextParams.toString();
      const target = query ? `${pathname}?${query}` : pathname;
      router.replace(target, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const handleHidePlacementToggle = useCallback(
    (checked: boolean) => {
      document.cookie = `hidePlacement=${checked}; path=/; max-age=31536000`;
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.set('hidePlacement', checked ? 'true' : 'false');
      const query = nextParams.toString();
      const target = query ? `${pathname}?${query}` : pathname;
      router.replace(target, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 lg:size-10"
          aria-label="Leaderboard settings"
        >
          <Settings className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Display settings</DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuCheckboxItem
          checked={hideInactive}
          onCheckedChange={handleHideInactiveToggle}
        >
          Hide inactive players
        </DropdownMenuCheckboxItem>

        {placementRulesActive && (
          <DropdownMenuCheckboxItem
            checked={hidePlacement}
            onCheckedChange={handleHidePlacementToggle}
          >
            Hide placement
          </DropdownMenuCheckboxItem>
        )}

        <DropdownMenuSeparator />
        <ThemeSwatchItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
