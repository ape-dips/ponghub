import type { Metadata } from "next";
import Link from "next/link";
import PageWrapper from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Page Not Found | PongHub",
};

/**
 * An unknown URL, and every notFound() (an unknown league, a tournament that
 * doesn't exist, account pages with the toggle off): inside the shell like the
 * error page (app/error.tsx), with one way back (#421). Without this file
 * Next.js shows its own 404 page, which ignores the theme.
 */
export default function NotFound() {
  return (
    <PageWrapper title="Could not find this page" className="items-start">
      <Button asChild>
        <Link href="/">Go to the Leaderboard</Link>
      </Button>
    </PageWrapper>
  );
}
