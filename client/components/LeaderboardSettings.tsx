'use client';

import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
  if (param === null) return true;
  return param === 'true';
}

function resolveHidePlacement(searchParams: URLSearchParams): boolean {
  const param = searchParams.get('hidePlacement');
  if (param === null) return true;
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

  const handleHideInactiveToggle = useCallback(
    (checked: boolean) => {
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
          className="h-9 w-9"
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
