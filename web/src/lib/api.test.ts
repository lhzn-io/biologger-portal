import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getJson, isMissing, isNotFound } from "./api";

const reply = (status: number, type: string, body = "{}") => new Response(body, { status, headers: { "content-type": type } });

describe("isMissing", () => {
  it("is a 404, or a page of HTML where a data file was asked for", () => {
    expect(isMissing(reply(404, "application/json"))).toBe(true);
    expect(isMissing(reply(200, "text/html; charset=utf-8", "<!doctype html>"))).toBe(true);
    expect(isMissing(reply(200, "application/json"))).toBe(false);
    expect(isMissing(reply(500, "text/html"))).toBe(false);
  });
});

describe("getJson", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reports the published site's HTML fallback as not found", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, "text/html", "<!doctype html>")));
    const error = await getJson("/api/deployments/NOPE").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(isNotFound(error)).toBe(true);
  });
  it("reads JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, "application/json", '{"a":1}')));
    expect(await getJson<{ a: number }>("/api/x")).toEqual({ a: 1 });
  });
});
