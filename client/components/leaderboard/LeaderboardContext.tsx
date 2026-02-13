'use client';

import { createContext, useContext, ReactNode } from 'react';

type LeaderboardContextType = {
  placementRulesActive: boolean;
};

const LeaderboardContext = createContext<LeaderboardContextType | undefined>(undefined);

export function LeaderboardProvider({
  children,
  placementRulesActive,
}: {
  children: ReactNode;
  placementRulesActive: boolean;
}) {
  return (
    <LeaderboardContext.Provider value={{ placementRulesActive }}>
      {children}
    </LeaderboardContext.Provider>
  );
}

export function useLeaderboardContext() {
  const context = useContext(LeaderboardContext);
  if (!context) {
    return { placementRulesActive: false };
  }
  return context;
}
