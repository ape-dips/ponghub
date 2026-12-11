/** The page's frame while it loads (#310): PageWrapper's gutters, a block where the heading goes and rows below it. */
export default function PageSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8 lg:gap-8 lg:px-8 lg:pt-12 lg:pb-16"
    >
      <p role="status" className="sr-only">
        Loading…
      </p>
      {/* Static blocks, no pulse: a looping animation is decoration (design rubric §1.3). */}
      <div aria-hidden="true" className="h-10 w-56 max-w-full rounded-md bg-muted sm:h-12 lg:h-16 lg:w-80" />
      <ul aria-hidden="true" className="flex flex-col divide-y divide-border">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex h-14 items-center gap-3 sm:h-12">
            <span className="size-6 shrink-0 rounded bg-muted" />
            <span className="h-4 w-2/5 rounded bg-muted" />
            <span className="ml-auto h-4 w-12 rounded bg-muted" />
          </li>
        ))}
      </ul>
    </main>
  );
}
