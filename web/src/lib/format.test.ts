import { describe, expect, it } from "vitest";
import { duration } from "./format";

describe("duration", () => {
  it("gives hours and minutes under a day", () => {
    expect(duration(0, 9 * 3600 + 21 * 60)).toBe("9h 21m");
    expect(duration(0, 23 * 3600 + 59 * 60)).toBe("23h 59m");
  });
  it("adds days from a day on", () => {
    expect(duration(0, 24 * 3600)).toBe("1d 0h 00m");
    expect(duration(0, 43 * 3600 + 51 * 60)).toBe("1d 19h 51m");
    expect(duration(0, 192 * 3600 + 35 * 60)).toBe("8d 0h 35m");
  });
  it("is blank without both ends or with them reversed", () => {
    expect(duration(null, 60)).toBe("--");
    expect(duration(120, 60)).toBe("--");
  });
});
