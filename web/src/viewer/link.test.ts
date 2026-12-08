import { describe, expect, it } from "vitest";
import { readPageLink, writePageLink } from "./link";

describe("page link", () => {
  it("round-trips the page state beside the camera parameters", () => {
    const p = new URLSearchParams("cv=1&cam=abc&arrows=0");
    const state = { time: 1753297800.4, exaggeration: 8, basis: "track", follow: true, play: "orbit", pick: "look", color: "depth", speed: 2.5, phys: "north", flow: "lines", anim: false, reach: 2, hover: false, tilt: false, thermo: true, tmid: 15.5, win: [1753290000, 1753311600], pass: 1753300800 } as const;
    writePageLink(p, { ...state, win: [...state.win] });
    expect(p.get("cam")).toBe("abc");
    expect(p.get("t")).toBe("2025-07-23T19:10:00Z");
    expect(p.has("arrows")).toBe(false); // the old parameter gives way to flow
    expect(readPageLink(p.toString())).toEqual({ time: 1753297800, exaggeration: 8, basis: "track", follow: true, play: "orbit", pick: "look", color: "depth", speed: 2.5, phys: "north", flow: "lines", anim: false, reach: 2, hover: false, tilt: false, thermo: true, tmid: 15.5, win: [1753290000, 1753311600], pass: 1753300800 });
    for (const flow of ["arrows", "off"] as const) {
      writePageLink(p, { ...state, win: [...state.win], flow, anim: true });
      expect(readPageLink(p.toString()).flow).toBe(flow);
      expect(p.has("anim")).toBe(false);
    }
  });

  it("leaves defaults out and ignores bad values", () => {
    const p = new URLSearchParams("depth=track&follow=1&play=free&pick=center&color=depth&speed=1&phys=heading");
    writePageLink(p, { time: 0, exaggeration: 5, basis: "species", follow: false, play: "chase", pick: "lock", color: "odba", speed: 60, phys: "heading", flow: null, anim: true, reach: 0, hover: null, tilt: null, thermo: false, tmid: null, win: null, pass: null });
    expect(p.has("depth") || p.has("follow") || p.has("play") || p.has("pick") || p.has("color") || p.has("speed") || p.has("phys") || p.has("flow") || p.has("anim") || p.has("reach") || p.has("arrows") || p.has("hover") || p.has("tilt") || p.has("thermo") || p.has("tmid") || p.has("w") || p.has("pass")).toBe(false);
    expect(readPageLink("t=nonsense&ve=999&depth=other&play=spin&speed=0&phys=sideways")).toEqual({});
    expect(readPageLink("speed=fast").speed).toBeUndefined();
    expect(readPageLink("speed=1").speed).toBe(1);
    expect(readPageLink("play=chase").play).toBe("chase");
    expect(readPageLink("pick=lock&color=odba")).toEqual({ pick: "lock", color: "odba" }); // links from before the defaults changed
    expect(readPageLink("arrows=0").flow).toBe("off"); // links from before the streamlines
    expect(readPageLink("arrows=1").flow).toBeUndefined();
    expect(readPageLink("arrows=0&flow=lines").flow).toBe("lines");
    expect(readPageLink("flow=arrows").flow).toBe("arrows");
    expect(readPageLink("flow=dots").flow).toBeUndefined();
    expect(readPageLink("anim=0").anim).toBe(false);
    expect(readPageLink("anim=1").anim).toBeUndefined();
    expect(readPageLink("reach=1").reach).toBe(1);
    expect(readPageLink("reach=0").reach).toBeUndefined();
    expect(readPageLink("reach=3").reach).toBeUndefined();
    expect(readPageLink("hover=0").hover).toBe(false);
    expect(readPageLink("tilt=0").tilt).toBe(false);
    expect(readPageLink("thermo=0").thermo).toBeUndefined();
    expect(readPageLink("tmid=99").tmid).toBeUndefined();
    expect(readPageLink("tmid=12.5").tmid).toBe(12.5);
    expect(readPageLink("w=2026-08-03T06:00:00Z,2026-08-03T00:00:00Z").win).toBeUndefined();
    expect(readPageLink("w=nonsense").win).toBeUndefined();
  });

  it("keeps the physics inspector on unless the link turns it off", () => {
    expect(readPageLink("phys=off")).toEqual({ phys: "off" });
    const p = new URLSearchParams();
    writePageLink(p, { time: 0, exaggeration: 5, basis: "species", follow: false, play: "chase", pick: "lock", color: "odba", speed: 60, phys: "off", flow: null, anim: true, reach: 0, hover: null, tilt: null, thermo: false, tmid: null, win: null, pass: null });
    expect(p.get("phys")).toBe("off");
  });
});
