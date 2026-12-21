'use client';

import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLeaderboardFilters } from '@/components/leaderboard/useLeaderboardFilters';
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

/** The Leaderboard's own filters. The site-wide theme picker is in the footer. */
export default function LeaderboardSettings({
  placementRulesActive,
}: LeaderboardSettingsProps) {
  const { filters, setFilter } = useLeaderboardFilters();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 lg:size-10"
          aria-label="Display settings"
          title="Display settings"
        >
          <Settings className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>Display settings</DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuCheckboxItem
          checked={filters.hideInactive}
          onCheckedChange={(checked) => setFilter('hideInactive', checked)}
        >
          Hide inactive players
        </DropdownMenuCheckboxItem>

        {placementRulesActive && (
          <DropdownMenuCheckboxItem
            checked={filters.hidePlacement}
            onCheckedChange={(checked) => setFilter('hidePlacement', checked)}
          >
            Hide players in placement
          </DropdownMenuCheckboxItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
