import PageSkeleton from "@/components/shell/PageSkeleton";

// Shown at once on a navigation while the page loads, so a tap is never met with nothing (#310).
export default function Loading() {
  return <PageSkeleton />;
}
