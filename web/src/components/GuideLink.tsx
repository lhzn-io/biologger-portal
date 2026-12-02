import type { ReactNode } from "react";

/** The guide's mark: an open book, drawn in the text color (no emoji). */
export const BOOK_ICON = (
  <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
    <path
      d="M8 4.3C6.6 3.3 4.6 3 2.5 3.3v9c2.1-.3 4.1 0 5.5 1 1.4-1 3.4-1.3 5.5-1v-9c-2.1-.3-4.1 0-5.5 1zM8 4.3v9"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinejoin="round"
    />
  </svg>
);

/** "viewer.html#saved-moments" as words for the link's label: "saved moments". */
function topic(to: string): string {
  const [page, anchor] = to.split("#");
  return (anchor || page!.replace(/\.html$/, "")).replace(/-/g, " ");
}

/**
 * A link into the user guide (served at /docs/guide/ by the hub and the viewer). Pages keep their own text to what is
 * needed to read them; the guide holds the full explanation. Shown as a small book in a square, like the charts' chain
 * button; `children`, where given, are shown as text instead.
 */
export function GuideLink({ to, children }: { to: string; children?: ReactNode }) {
  const label = `Guide: ${topic(to)}`;
  if (children != null)
    return (
      <a href={`/docs/guide/${to}`} className="text-accent hover:underline">
        {children}
      </a>
    );
  return (
    <a
      href={`/docs/guide/${to}`}
      aria-label={label}
      title={label}
      className="inline-grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[3px] border border-line align-middle text-muted hover:border-accent hover:text-accent"
    >
      {BOOK_ICON}
    </a>
  );
}
