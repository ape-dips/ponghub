import type { ReactNode } from "react";
import { pageGroup } from "@/lib/server/pageGroup";

// The league pages of one group (#266): /group/<slug>/... Each page here re-exports
// the legacy league's page, which reads the group from `params` (lib/server/pageGroup.ts).
// 404 for every page while the accounts toggle is off, and for an unknown slug.
export default async function GroupLayout({ children, params }: { children: ReactNode; params: Promise<{ group: string }> }) {
  await pageGroup(params);
  return children;
}
