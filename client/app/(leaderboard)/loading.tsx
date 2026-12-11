import PageSkeleton from "@/components/shell/PageSkeleton";

// Shown at once on a navigation while the page loads, so a tap is never met with nothing (#310).
// Not in app/: a loading boundary there would wrap every page, and a page that streams can't
// answer 404 any more (the group layout's unknown slug, a tournament that doesn't exist). The
// Leaderboard sits in this route group so its boundary wraps it alone.
export default function Loading() {
  return <PageSkeleton />;
}
