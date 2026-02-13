'use client';

import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import HideInactiveSwitch from './HideInactiveSwitch';
import HidePlacementSwitch from './HidePlacementSwitch';

interface LeaderboardSettingsProps {
  placementRulesActive: boolean;
}

export default function LeaderboardSettings({
  placementRulesActive,
}: LeaderboardSettingsProps) {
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

        <div className="flex items-center justify-between px-2 py-1.5">
          <span className="text-sm font-medium">Hide inactive players</span>
          <HideInactiveSwitch />
        </div>

        {placementRulesActive && (
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-sm font-medium">Hide placement</span>
            <HidePlacementSwitch />
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
