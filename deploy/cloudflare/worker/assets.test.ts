import { describe, expect, it } from "vitest";
import { guardAsset } from "./assets";

const page = () => new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" } });
const script = () => new Response("export {}", { status: 200, headers: { "content-type": "text/javascript", "cache-control": "public, max-age=31536000, immutable" } });

describe("asset guard", () => {
  it("turns the start page served for a missing asset into an uncached 404", () => {
    const r = guardAsset("/assets/TrackPage-zoQi8X6Z.js", page());
    expect(r.status).toBe(404);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("passes real assets and a 404 stays uncached", () => {
    const ok = script();
    expect(guardAsset("/assets/index-BUU4Rcuf.js", ok)).toBe(ok);
    const missing = guardAsset("/assets/x.css", new Response(null, { status: 404, headers: { "cache-control": "public, max-age=31536000, immutable" } }));
    expect(missing.headers.get("cache-control")).toBe("no-store");
  });

  it("leaves other paths alone, including the start page for client-side routes", () => {
    const p = page();
    expect(guardAsset("/deployments/X/track/pin", p)).toBe(p);
  });
});
