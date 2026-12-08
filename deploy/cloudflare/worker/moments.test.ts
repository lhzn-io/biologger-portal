import { describe, expect, it } from "vitest";
import { canSee, MAX_NOTE, MAX_SHARES, MAX_TITLE, momentId, parseCreate, parseEdit, parseShares, peopleList, resolveShares } from "./moments";

const NOW = new Date("2026-12-01T15:04:05.678Z");
const ID = "2b0c7c1e-3f1a-4a5e-9d2c-0e6b3a1f4c55";
const good = {
  deployment_id: "WHOI.001_20250827",
  run_id: "20261130-062839_pin",
  t: 1756372800,
  path: "/deployments/WHOI.001_20250827/track/pin?t=2025-08-28T09%3A20%3A00Z&cv=1",
  title: "  Morning descent  ",
  note: "Steps at 300 m.",
};

describe("saving a moment", () => {
  it("keeps the body's fields with the owner and the time, title trimmed", () => {
    expect(parseCreate(good, "larry@whoi.edu", NOW, ID)).toEqual({
      id: ID,
      owner: "larry@whoi.edu",
      deployment_id: "WHOI.001_20250827",
      run_id: "20261130-062839_pin",
      t: 1756372800,
      path: good.path,
      title: "Morning descent",
      note: "Steps at 300 m.",
      created_utc: "2026-12-01T15:04:05Z",
      updated_utc: "2026-12-01T15:04:05Z",
    });
  });

  it("allows an empty note", () => {
    const { note: _note, ...rest } = good;
    expect(parseCreate(rest, "a@b.org", NOW, ID)).toMatchObject({ note: "" });
  });

  it.each([
    ["no title", { ...good, title: "   " }],
    ["a long title", { ...good, title: "x".repeat(MAX_TITLE + 1) }],
    ["a long note", { ...good, note: "x".repeat(MAX_NOTE + 1) }],
    ["another deployment's path", { ...good, path: "/deployments/RED001_20220812/track/pin" }],
    ["a path off the site", { ...good, path: "https://elsewhere/deployments/WHOI.001_20250827/track/pin" }],
    ["a long path", { ...good, path: good.path + "x".repeat(1100) }],
    ["a bad deployment id", { ...good, deployment_id: "../etc" }],
    ["a time that is not a number", { ...good, t: "1756372800" }],
    ["an array", [good]],
  ])("refuses %s", (_what, body) => {
    expect(parseCreate(body, "a@b.org", NOW, ID)).toBe("bad");
  });
});

describe("editing a moment", () => {
  it("changes only what it names", () => {
    expect(parseEdit({ note: "Revised." }, "a@b.org")).toEqual({ note: "Revised." });
    expect(parseEdit({ title: " T ", shares: [] }, "a@b.org")).toEqual({ title: "T", shares: [] });
  });

  it("refuses an empty edit, unknown fields and an empty title", () => {
    expect(parseEdit({}, "a@b.org")).toBe("bad");
    expect(parseEdit({ owner: "me@x.org" }, "a@b.org")).toBe("bad");
    expect(parseEdit({ title: "" }, "a@b.org")).toBe("bad");
  });
});

describe("sharing", () => {
  it("stores emails in lower case, once, without the owner, and accepts everyone", () => {
    expect(parseShares(["Cam@WHOI.edu", "cam@whoi.edu", " larry@whoi.edu ", "*", "a@b.org"], "a@b.org")).toEqual([
      "cam@whoi.edu",
      "larry@whoi.edu",
      "*",
    ]);
  });

  it("refuses anything that is not an email", () => {
    expect(parseShares(["larry"], "a@b.org")).toBeNull();
    expect(parseShares(["a@b.org, c@d.org"], "x@y.org")).toBeNull();
    expect(parseShares("larry@whoi.edu", "a@b.org")).toBeNull();
    expect(parseShares(Array.from({ length: MAX_SHARES + 2 }, (_, i) => `p${i}@x.org`), "a@b.org")).toBeNull();
  });

  it("lets the owner, the people named and, when shared with everyone, anyone see it", () => {
    const row = { owner: "a@b.org" };
    expect(canSee(row, [], "a@b.org")).toBe(true);
    expect(canSee(row, ["c@d.org"], "c@d.org")).toBe(true);
    expect(canSee(row, ["c@d.org"], "e@f.org")).toBe(false);
    expect(canSee(row, ["*"], "e@f.org")).toBe(true);
  });
});

it("reads a moment id from its path", () => {
  expect(momentId(`/api/moments/${ID}`)).toBe(ID);
  expect(momentId("/api/moments/1; DROP TABLE moments")).toBeNull();
  expect(momentId(`/api/moments/${ID}/x`)).toBeNull();
});

describe("aliases and the people list", () => {
  const aliases = new Map([
    ["old@example.org", "new@example.com"],
    ["larry@home.net", "larry@whoi.edu"],
  ]);

  it("stores a share with an alias under the sign-in address, once", () => {
    expect(resolveShares(["old@example.org", "new@example.com", "cam@whoi.edu", "*"], aliases, "larry@whoi.edu")).toEqual([
      "new@example.com",
      "cam@whoi.edu",
      "*",
    ]);
  });

  it("drops the owner's own other addresses", () => {
    expect(resolveShares(["larry@home.net", "cam@whoi.edu"], aliases, "larry@whoi.edu")).toEqual(["cam@whoi.edu"]);
  });

  it("lists sign-ins sorted, aliases folded in, without everyone or junk", () => {
    expect(peopleList(["larry@whoi.edu", "old@example.org", "Cam@WHOI.edu", "*", "", "not-an-email", "larry@home.net"], aliases)).toEqual([
      "cam@whoi.edu",
      "larry@whoi.edu",
      "new@example.com",
    ]);
  });
});
