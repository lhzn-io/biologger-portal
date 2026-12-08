import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_UNITS,
  fromLength,
  fromTemp,
  getUnits,
  gradientText,
  lengthText,
  longText,
  niceTicks,
  setUnits,
  speedText,
  tempText,
  toSpeed,
  unitLabels,
  verticalSigned,
  verticalText,
} from "./units";

const KTS = { speed: "kts", temp: "F" } as const;
const MPH = { speed: "mph", temp: "C" } as const;

describe("units", () => {
  afterEach(() => setUnits(DEFAULT_UNITS));

  it("keeps SI by default", () => {
    expect(speedText(0.29)).toBe("0.29 m/s");
    expect(lengthText(42.4)).toBe("42 m");
    expect(longText(2400)).toBe("2.4 km");
    expect(verticalText(-0.0005)).toBe("0.05 cm/s");
    expect(tempText(21.7)).toBe("21.7 °C");
    expect(gradientText(0.21)).toBe("0.21 °C/m");
  });

  it("converts to knots, feet, nautical miles, ft/h and degrees F", () => {
    expect(toSpeed(1852 / 3600, KTS)).toBeCloseTo(1, 12);
    expect(speedText(0.29, 2, KTS)).toBe("0.56 kn");
    expect(lengthText(100, 0, KTS)).toBe("328 ft");
    expect(longText(1852, 1, KTS)).toBe("1.0 nmi");
    expect(verticalText(0.0005, KTS)).toBe("5.9 ft/h");
    expect(verticalSigned(-0.0005, KTS)).toBe("-5.9 ft/h");
    expect(tempText(20, 1, KTS)).toBe("68.0 °F");
    expect(gradientText(0.2, 3, KTS)).toBe("0.110 °F/ft");
    expect(unitLabels(KTS)).toEqual({ speed: "kn", length: "ft", long: "nmi", vertical: "ft/h", temp: "°F" });
  });

  it("converts to miles per hour and miles, and back", () => {
    expect(speedText(1, 2, MPH)).toBe("2.24 mph");
    expect(longText(1609.344, 2, MPH)).toBe("1.00 mi");
    expect(fromLength(1, MPH)).toBeCloseTo(0.3048, 12);
    expect(fromTemp(68, KTS)).toBeCloseTo(20, 12);
  });

  it("remembers the choice and tells the views", () => {
    setUnits({ speed: "kts" });
    expect(getUnits()).toEqual({ speed: "kts", temp: "C" });
    expect(speedText(1)).toBe("1.94 kn");
  });

  it("picks round ticks", () => {
    expect(niceTicks(3000)).toEqual([0, 1000, 2000, 3000]);
    expect(niceTicks(9843)).toEqual([0, 2000, 4000, 6000, 8000]);
    expect(niceTicks(0.6)).toEqual([0, 0.2, 0.4, 0.6]);
  });
});
