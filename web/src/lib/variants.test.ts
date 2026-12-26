import { describe, expect, it } from "vitest";
import { variantLabel, variantOf, variantsIn } from "./variants";

const STAMP = "20261226-153423_";

describe("track variants", () => {
  it("finds each variant's docs section from the run id", () => {
    const at = (name: string) => variantOf(STAMP + name)?.href.split("#")[1];
    expect(at("dr")).toBe("variant-dr");
    expect(at("dr_cur_doppio")).toBe("variant-dr-cur");
    expect(at("pin")).toBe("variant-pin");
    expect(at("pin_cur")).toBe("variant-pin-cur");
    expect(at("pin_cur_necofs")).toBe("variant-pin-cur");
    expect(at("pin_pitch_depth")).toBe("variant-pin-pitch-depth");
    expect(at("pin_pitch_3d")).toBe("variant-pin-pitch-3d");
    expect(at("pin_odba")).toBe("variant-odba");
    expect(at("Swordfish-WHOI.003_20220810-postfacto")).toBe("variant-postfacto");
  });

  it("links nothing for a name the docs do not describe", () => {
    expect(variantOf(`${STAMP}pin_trial`)).toBeNull();
    expect(variantLabel(`${STAMP}pin_trial`)).toBe("pin_trial");
  });

  it("keeps the model in the label, and shortens the first exports' names", () => {
    expect(variantLabel(`${STAMP}pin_cur_necofs`)).toBe("pin_cur_necofs");
    expect(variantLabel(`${STAMP}Swordfish-WHOI.003_20220810-postfacto`)).toBe("fix line");
  });

  it("lists the variants present once each, in the docs' order", () => {
    const runs = ["pin_pitch_3d", "pin_cur_doppio", "pin_cur_necofs", "dr", "pin_trial"].map((n) => ({ run_id: STAMP + n }));
    expect(variantsIn(runs).map((v) => v.key)).toEqual(["dr", "pin-cur", "pin-pitch-3d"]);
  });
});
