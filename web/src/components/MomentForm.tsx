import { useId, useState } from "react";
import { logVisit } from "../lib/visits";
import {
  addAddresses,
  EVERYONE,
  MAX_NOTE,
  MAX_TITLE,
  momentMailto,
  momentTime,
  sharesText,
  splitEmails,
  useMomentActions,
  usePeople,
  type Moment,
  type NewMoment,
} from "../lib/moments";
import { GuideLink } from "./GuideLink";
import { Button } from "./ui";

const input = "w-full rounded border border-line bg-surface px-2 py-1 text-sm text-ink";
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const MAX_SHARES = 20;

/**
 * Saves a new moment (`draft`, read when Save is pressed, so it has the view at that time) or edits a saved one
 * (`moment`): title, note and who else sees it. Once saved it offers Copy link and Email.
 *
 * Before the first save the form follows the cursor: `suggestedTitle` fills the title until the viewer types in it,
 * and `at` (the cursor's time and depth) says what Save will keep. Once saved, the form belongs to that moment:
 * moving the cursor changes nothing, and Save changes edits only the title, note and sharing. `details` is the readout
 * text the email carries when it fits, read at the first save so it describes the moment, not the cursor.
 */
export default function MomentForm({
  moment,
  draft,
  suggestedTitle = "",
  at,
  details,
  onDone,
}: {
  moment?: Moment;
  draft?: () => Omit<NewMoment, "title" | "note">;
  suggestedTitle?: string;
  at?: string;
  details?: () => string;
  onDone: () => void;
}) {
  const actions = useMomentActions();
  const [saved, setSaved] = useState<Moment | null>(moment ?? null);
  // Null while the title is still the suggested one, which then follows the cursor.
  const [typedTitle, setTitle] = useState<string | null>(moment?.title ?? null);
  const title = typedTitle ?? suggestedTitle;
  const [savedDetails, setSavedDetails] = useState<string | undefined>(undefined);
  const [note, setNote] = useState(moment?.note ?? "");
  const start = sharesText(moment?.shares);
  // Addresses as chips; `typed` is the one being typed, which the box suggests sign-ins for.
  const [chips, setChips] = useState<string[]>(splitEmails(start.emails));
  const [typed, setTyped] = useState("");
  const [selfNote, setSelfNote] = useState(false);
  const people = usePeople().data;
  const listId = useId();
  const suggest = (people?.people ?? []).filter((p) => p !== people?.me && !chips.includes(p));
  const take = (text: string, done = false) => {
    const next = addAddresses(chips, text, people?.me, done);
    setChips(next.chips);
    setTyped(next.rest);
    if (next.self) setSelfNote(true);
  };
  const named = [
    ...chips,
    ...splitEmails(typed)
      .map((e) => e.toLowerCase())
      .filter((e) => e !== people?.me),
  ];
  const [everyone, setEveryone] = useState(start.everyone);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = actions.create.isPending || actions.edit.isPending;

  const shares = [...new Set(named)].concat(everyone ? [EVERYONE] : []);
  const sharesChanged = (m: Moment | null) => [...(m?.shares ?? [])].sort().join(",") !== [...shares].map((s) => s.toLowerCase()).sort().join(",");

  const save = async () => {
    setError(null);
    // Checked here as well as by the Worker, so a first save never stores the moment and then fails on its shares.
    const bad = named.filter((e) => !EMAIL.test(e));
    if (bad.length) {
      setError(`Not an email address: ${bad.join(", ")}`);
      return;
    }
    if (named.length > MAX_SHARES) {
      setError(`Share with at most ${MAX_SHARES} people by name`);
      return;
    }
    try {
      let m = saved;
      if (!m) {
        const readout = details?.();
        m = await actions.create.mutateAsync({ ...draft!(), title: title.trim(), note });
        setTitle(m.title); // from here the title is the moment's, not the cursor's
        setSavedDetails(readout);
        logVisit("action", "moment_save");
      } else if (title.trim() !== m.title || note !== m.note) {
        m = await actions.edit.mutateAsync({ id: m.id, edit: { title: title.trim(), note } });
      }
      if (sharesChanged(m)) {
        m = await actions.edit.mutateAsync({ id: m.id, edit: { shares } });
        logVisit("action", "moment_share", { people: shares.filter((s) => s !== EVERYONE).length, everyone: everyone });
      }
      setSaved(m);
      // The Worker stores an alias under its sign-in address and leaves out the owner's own other addresses.
      const kept = splitEmails(sharesText(m.shares).emails);
      const changed = named.some((e) => !kept.includes(e));
      setChips(kept);
      setTyped("");
      setStatus((moment ? "Saved." : "Saved. Find it under Moments.") + (changed ? " Addresses are kept as each person signs in; yours is left out." : ""));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const link = saved ? `${location.origin}${saved.path}` : "";
  return (
    <form
      className="space-y-2 rounded border border-line bg-panel p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="block">
        <span className="text-xs text-muted">Title</span>
        <input className={input} value={title} maxLength={MAX_TITLE} required onChange={(e) => setTitle(e.target.value)} />
      </label>
      {saved ? (
        <p className="font-mono text-xs text-muted">Saved at {momentTime(saved.t)} UTC</p>
      ) : (
        at && (
          <p className="font-mono text-xs text-muted">At {at}</p>
        )
      )}
      <label className="block">
        <span className="text-xs text-muted">Note</span>
        <textarea className={input} rows={3} value={note} maxLength={MAX_NOTE} placeholder="What you see here, and why it matters" onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-64 flex-1">
          <span className="text-xs text-muted">Share with</span>
          <span className="flex w-full flex-wrap items-center gap-1 rounded border border-line bg-surface px-1 py-0.5 focus-within:border-accent">
            {chips.map((c) => (
              <span
                key={c}
                className={`flex items-center gap-1 rounded border px-1.5 text-xs ${EMAIL.test(c) ? "border-line text-ink" : "border-bad text-bad"}`}
                title={EMAIL.test(c) ? c : `Not an email address: ${c}`}
              >
                {c}
                <button type="button" aria-label={`Remove ${c}`} className="text-muted hover:text-white" onClick={() => setChips(chips.filter((x) => x !== c))}>
                  ×
                </button>
              </span>
            ))}
            <input
              className="min-w-40 flex-1 bg-transparent px-1 py-0.5 text-sm text-ink outline-none"
              value={typed}
              list={listId}
              autoComplete="off"
              aria-label="Share with: an email address"
              placeholder={chips.length ? "" : "Private until shared: type a name or address"}
              onChange={(e) => {
                const v = e.target.value;
                // A pick from the suggestions arrives whole, as a plain event (Chrome) or a replacement (Firefox), not as typing.
                const n = e.nativeEvent;
                const picked = (!(n instanceof InputEvent) || n.inputType === "insertReplacementText") && suggest.includes(v.trim().toLowerCase());
                if (picked || /[\s,;]/.test(v)) take(v, picked);
                else setTyped(v);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && typed.trim()) {
                  e.preventDefault();
                  take(typed, true);
                } else if (e.key === "Backspace" && !typed && chips.length) setChips(chips.slice(0, -1));
              }}
              onBlur={() => typed.trim() && take(typed, true)}
            />
          </span>
          <datalist id={listId}>
            {suggest.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          {selfNote && <span className="text-xs text-muted">That is your address: you own this moment, so it is left out.</span>}
        </label>
        <label className="flex items-center gap-1 pb-1 text-muted" title="Everyone who can sign in to this viewer">
          <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
          Everyone with access
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy || !title.trim()}>
          {saved ? "Save changes" : "Save moment"}
        </Button>
        {saved && (
          <>
            <Button
              kind="plain"
              onClick={() => {
                void navigator.clipboard?.writeText(link).then(() => setStatus("Link copied."));
              }}
            >
              Copy link
            </Button>
            <a
              className="rounded border border-line px-3 py-1.5 text-sm text-ink hover:border-accent hover:text-accent"
              href={momentMailto({ ...saved, title, note }, location.origin, savedDetails)}
              onClick={() => logVisit("action", "moment_email")}
            >
              Email
            </a>
          </>
        )}
        <Button kind="plain" onClick={onDone}>
          {saved ? "Done" : "Cancel"}
        </Button>
        <span className="text-xs">
          <GuideLink to="viewer.html#saved-moments" />
        </span>
        {status && !error && <span className="text-xs text-ok">{status}</span>}
        {error && <span className="text-xs text-bad">{error}</span>}
      </div>
    </form>
  );
}
