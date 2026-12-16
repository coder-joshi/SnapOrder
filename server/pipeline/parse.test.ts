import { describe, expect, it } from "vitest";
import { parseLine } from "./parse.ts";

describe("parseLine", () => {
  it("parses leading qty + product + size ('2 Oat Milk 1L')", () => {
    const res = parseLine("2 Oat Milk 1L");
    expect(res.productPhrase).toBe("Oat Milk");
    expect(res.sizePhrase).toBe("1l");
    expect(res.qty).toBe(2);
    expect(res.unitPhrase).toBeNull();
  });

  it("parses product + qty + count unit ('Parle G 2 box')", () => {
    const res = parseLine("Parle G 2 box", {
      lineId: "l1",
      extractionConfidence: 0.95,
    });
    expect(res).toEqual({
      lineId: "l1",
      rawText: "Parle G 2 box",
      productPhrase: "Parle G",
      sizePhrase: null,
      qty: 2,
      unitPhrase: "box",
      extractionConfidence: 0.95,
    });
  });

  it("parses product + size + trailing qty ('Surf 1kg 6')", () => {
    const res = parseLine("Surf 1kg 6");
    expect(res.productPhrase).toBe("Surf");
    expect(res.sizePhrase).toBe("1kg");
    expect(res.qty).toBe(6);
    expect(res.unitPhrase).toBeNull();
  });

  it("parses multiplier qty ('2x maggi')", () => {
    const res = parseLine("2x maggi");
    expect(res.productPhrase).toBe("maggi");
    expect(res.qty).toBe(2);
    expect(res.sizePhrase).toBeNull();
  });

  it("parses size without qty ('atta 5kg')", () => {
    const res = parseLine("atta 5kg");
    expect(res.productPhrase).toBe("atta");
    expect(res.sizePhrase).toBe("5kg");
    expect(res.qty).toBeNull();
  });

  it("marks bare trailing number as ambiguous without size ('sugar 1')", () => {
    const res = parseLine("sugar 1");
    expect(res.productPhrase).toBe("sugar");
    expect(res.qty).toBeNull();
    expect(res.sizePhrase).toBeNull();
  });

  it("normalizes units (kg/kgs/KG, g/gm/gms, ltr/l, pkt/packet, dz/dozen)", () => {
    expect(parseLine("atta 5KGS").sizePhrase).toBe("5kg");
    expect(parseLine("haldi 200gms").sizePhrase).toBe("200g");
    expect(parseLine("oil 1 ltr").sizePhrase).toBe("1l");
    expect(parseLine("biscuit 3 packet").unitPhrase).toBe("pkt");
    expect(parseLine("1 dz eggs")).toMatchObject({
      productPhrase: "eggs",
      qty: 1,
      unitPhrase: "dozen",
    });
  });

  it("handles blank lines and number-only lines", () => {
    expect(parseLine("   ")).toMatchObject({
      productPhrase: "",
      sizePhrase: null,
      qty: null,
      unitPhrase: null,
    });
    expect(parseLine("42")).toMatchObject({
      productPhrase: "",
      sizePhrase: null,
      qty: null,
      unitPhrase: null,
    });
  });
});
