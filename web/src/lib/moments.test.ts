import { describe, expect, it } from "vitest";
import { addAddresses, defaultTitle, momentMailto, sharesText, splitEmails } from "./moments";

const m = {
  title: "Morning descent",
  note: "Steps at 300 m; warm layer above?",
  path: "/deployments/WHOI.001_20250827/track/pin?t=2025-08-28T09%3A20%3A00Z",
  shares: ["larry@whoi.edu", "cam@whoi.edu", "*"],
  t: 1756372800,
  deployment_id: "WHOI.001_20250827",
};
const ORIGIN = "https://whoi-mpg.lhzn.io";

const parse = (href: string) => {
  const [to, query] = href.slice("mailto:".length).split("?") as [string, string];
  const q = new URLSearchParams(query);
  return { to, subject: q.get("subject"), body: q.get("body") ?? "" };
};

describe("moment email", () => {
  it("goes to the people it is shared with, titled, with the note and the link", () => {
    const e = parse(momentMailto(m, ORIGIN));
    expect(e.to).toBe("larry@whoi.edu,cam@whoi.edu");
    expect(e.subject).toBe("Morning descent");
    expect(e.body.startsWith("Steps at 300 m; warm layer above?\n\nWHOI.001_20250827, 2025-08-28 09:20:00 UTC\n")).toBe(true);
    expect(e.body).toContain(`${ORIGIN}${m.path}`);
  });

  it("has no recipients when shared with no one by name", () => {
    expect(parse(momentMailto({ ...m, shares: ["*"] }, ORIGIN)).to).toBe("");
    expect(parse(momentMailto({ ...m, shares: undefined }, ORIGIN)).to).toBe("");
  });

  it("starts with the time when there is no note", () => {
    expect(parse(momentMailto({ ...m, note: "" }, ORIGIN)).body.startsWith("WHOI.001_20250827, 2025-08-28")).toBe(true);
  });

  it("adds the readout numbers when they fit, and leaves them out when they do not", () => {
    expect(parse(momentMailto(m, ORIGIN, "depth_m: 312")).body).toContain("depth_m: 312");
    const long = momentMailto(m, ORIGIN, "x: 1\n".repeat(400));
    expect(long.length).toBeLessThan(1900);
    expect(parse(long).body).toContain(m.path);
  });
});

it("names a moment by deployment, minute and depth", () => {
  expect(defaultTitle("WHOI.001_20250827", 1756372800, 312.4)).toBe("WHOI.001_20250827, 2025-08-28 09:20 UTC, 312 m");
  expect(defaultTitle("RED001_20220812", 1756372800, null)).toBe("RED001_20220812, 2025-08-28 09:20 UTC");
});

it("reads the share box", () => {
  expect(splitEmails(" larry@whoi.edu, cam@whoi.edu;x@y.org \n")).toEqual(["larry@whoi.edu", "cam@whoi.edu", "x@y.org"]);
  expect(sharesText(["a@b.org", "*", "c@d.org"])).toEqual({ emails: "a@b.org, c@d.org", everyone: true });
  expect(sharesText(undefined)).toEqual({ emails: "", everyone: false });
});

describe("the share box", () => {
  it("turns finished addresses into chips, once and lower case, and keeps the one being typed", () => {
    expect(addAddresses(["cam@whoi.edu"], "Larry@Whoi.edu, cam@whoi.edu la", "me@x.org")).toEqual({
      chips: ["cam@whoi.edu", "larry@whoi.edu"],
      rest: "la",
      self: false,
    });
  });

  it("takes the last address when done", () => {
    expect(addAddresses([], "cam@whoi.edu", undefined, true)).toEqual({ chips: ["cam@whoi.edu"], rest: "", self: false });
  });

  it("leaves out the visitor's own address and says so", () => {
    expect(addAddresses([], "ME@x.org,", "me@x.org")).toEqual({ chips: [], rest: "", self: true });
  });
});
