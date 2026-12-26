import { variantOf } from "../lib/variants";
import { BOOK_ICON } from "./GuideLink";

/** A small book beside a run, linked to the methods its variant includes; nothing for a name the docs do not describe. */
export function VariantLink({ runId }: { runId: string }) {
  const v = variantOf(runId);
  if (!v) return null;
  const label = `Methods in ${v.name}: ${v.summary}`;
  return (
    <a
      href={v.href}
      aria-label={label}
      title={label}
      onClick={(e) => e.stopPropagation()}
      className="ml-1.5 inline-grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[3px] border border-line align-middle text-muted hover:border-accent hover:text-accent"
    >
      {BOOK_ICON}
    </a>
  );
}
