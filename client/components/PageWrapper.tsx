import type { ReactNode } from "react";

type PageWrapperProps = {
  /** Page title - will be rendered as h1 */
  title: string;
  /** Optional subtitle/description text */
  description?: string;
  /** Main content */
  children: ReactNode;
  /** Optional className for main wrapper */
  className?: string;
  /** Optional className for the header section */
  headerClassName?: string;
};

/**
 * Semantic page wrapper component providing consistent structure:
 * - <main> as page container
 * - <article> as self-contained content
 * - <header> with h1 title
 * - Proper heading hierarchy
 */
export default function PageWrapper({
  title,
  description,
  children,
  className = "",
  headerClassName = "",
}: PageWrapperProps) {
  const titleId = `page-title-${title.toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className={`mx-auto flex w-full flex-1 flex-col gap-4 sm:gap-6 md:gap-10 px-4 sm:px-6 md:px-8 py-8 sm:py-12 md:py-16 ${className}`}>
        <article aria-labelledby={titleId}>
          <header className={`space-y-1 sm:space-y-2 ${headerClassName}`}>
            <h1 id={titleId} className="text-2xl sm:text-3xl md:text-4xl font-bold text-zinc-900">
              {title}
            </h1>
            {description && <p className="text-sm sm:text-base text-zinc-600">{description}</p>}
          </header>
        </article>

        {children}
      </main>
    </div>
  );
}
