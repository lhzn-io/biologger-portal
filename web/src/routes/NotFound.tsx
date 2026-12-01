import { Link, useLocation } from "react-router";

/**
 * What a link that leads nowhere shows: what was asked for and where to go instead. Old track links do not come here
 * (lib/runLinks.ts opens a newer or the reviewed run); only an unknown address, or a deployment that is not there or
 * has no tracks.
 */
export default function NotFound({
  title = "Not found",
  note,
  links = [],
}: {
  title?: string;
  note?: string;
  /** Pages nearer to what was asked for than the overview, first in the list. */
  links?: { to: string; label: string }[];
}) {
  const { pathname } = useLocation();
  const all = [...links, { to: "/", label: "the overview" }, { to: "/deployments", label: "the list of deployments" }];
  return (
    <section className="max-w-2xl rounded-lg border border-line bg-panel p-6" role="alert">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{note ?? `There is no page at ${pathname}.`}</p>
      <p className="mt-3 text-sm">
        Go to{" "}
        {all.map((l, k) => (
          <span key={l.to}>
            {k > 0 && (k === all.length - 1 ? " or " : ", ")}
            <Link to={l.to} className="text-accent hover:underline">
              {l.label}
            </Link>
          </span>
        ))}
        .
      </p>
    </section>
  );
}
